// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeShare, encodeShare } from "./share";
import { createShortLink, isStoredLink } from "./account/short-links";
import { openSealedLink, PasswordNeeded, seal, sealIntoLink, unseal } from "./share-seal";

const bytes = new TextEncoder().encode("the contents, the contents, the contents");
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const open = { expires: null, password: "" };

describe("locked share links", () => {
  it("opens with the key in the link, name and contents intact", async () => {
    const r = await openSealedLink(await sealIntoLink("naïve.txt", bytes, open));
    expect([r.name, text(r.bytes), r.expires]).toEqual(["naïve.txt", text(bytes), null]);
  });

  it("needs the password as well as the link, and says when it is wrong", async () => {
    const link = await sealIntoLink("a.txt", bytes, { expires: null, password: "correct horse" });
    expect(link).not.toContain("correct");
    await expect(openSealedLink(link)).rejects.toMatchObject({ wrong: false });
    await expect(openSealedLink(link, "wrong")).rejects.toBeInstanceOf(PasswordNeeded);
    await expect(openSealedLink(link, "wrong")).rejects.toMatchObject({ wrong: true });
    expect(text((await openSealedLink(link, "correct horse")).bytes)).toBe(text(bytes));
  });

  it("stops opening after its end date, which can't be edited", async () => {
    const at = 1_800_000_000_000;
    const { key, body } = await seal("a.txt", bytes, { expires: at, password: "" });
    expect((await unseal(key, body, "", at - 1)).expires).toBe(at);
    await expect(unseal(key, body, "", at + 1)).rejects.toThrow(/expired/);
    const later = body.slice();
    new DataView(later.buffer).setBigUint64(2, BigInt(at * 2));
    await expect(unseal(key, later, "", at + 1)).rejects.toThrow(/doesn't match/);
  });

  it("reports cut or foreign links plainly", async () => {
    const link = await sealIntoLink("a.txt", bytes, open);
    await expect(openSealedLink(link.slice(0, 40))).rejects.toThrow(/incomplete/);
    await expect(openSealedLink(link.slice(0, -8))).rejects.toThrow();
    await expect(openSealedLink("v2.")).rejects.toThrow(/incomplete/);
  });

  it("leaves links made before this readable", () => {
    expect(text(decodeShare(encodeShare("old.txt", bytes)).bytes)).toBe(text(bytes));
  });

  it("stores only bytes that need the link's key", async () => {
    let stored = new Uint8Array();
    const sb = { storage: { from: () => ({ upload: async (_id: string, b: ArrayBuffer) => ((stored = new Uint8Array(b)), { error: null }) }) } };
    const { fragment, id } = await createShortLink(sb as never, "a.txt", bytes, { expires: null, password: "pass word" });
    expect(isStoredLink(fragment)).toBe(true);
    expect(text(stored)).not.toContain("contents");
    const key = fragment.slice(`s2.${id}.`.length);
    expect(text((await unseal(key, stored, "pass word")).bytes)).toBe(text(bytes));
    await expect(unseal(key, stored)).rejects.toBeInstanceOf(PasswordNeeded);
  });
});
