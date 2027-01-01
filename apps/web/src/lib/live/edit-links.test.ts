import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { isEditLink } from "@/lib/share";
import { PasswordNeeded } from "@/lib/share-seal";

vi.mock("@/lib/account/config", () => ({ accountConfig: { url: "https://accounts.test", key: "public" }, accountsEnabled: true }));

const { createEditLink, openEditLink, parseEditLink } = await import("./edit-links");
const { LiveProvider } = await import("./provider");
const { arrived } = await import("./files");
const { sha256 } = await import("./keys");

/** The account service's rules for Edit links, in a few lines (the real ones are tested in supabase/accounts.test.ts). */
class Kept {
  hash = "";
  meta = "";
  n = 0;
  changes: [number, string][] = [];
  online = true;
  gone = false;

  async rpc(fn: string, a: Record<string, unknown>): Promise<unknown> {
    if (fn === "start_edit_link") {
      Object.assign(this, { hash: a.p_hash, meta: a.p_meta, n: 1, changes: [[1, a.p_data]] });
      return null;
    }
    if (this.gone) return null;
    const after = a.p_after as number;
    const others = this.changes.filter(([n]) => after >= 0 && n > after);
    if (fn === "read_edit_link") return { meta: after <= 0 ? this.meta : null, n: this.n, changes: others };
    if ((await sha256(a.p_code as string)) !== this.hash) throw new Error("denied");
    if (fn === "add_edits") {
      for (const d of a.p_data as string[]) this.changes.push([++this.n, d]);
      return { n: this.n, changes: others };
    }
    return false;
  }
  fetch = async (url: string, init: { body: string }) => {
    if (!this.online) throw new TypeError("Failed to fetch");
    try {
      return new Response(JSON.stringify(await this.rpc(url.split("/").at(-1)!, JSON.parse(init.body) as Record<string, unknown>)));
    } catch (e) {
      return new Response(JSON.stringify({ message: (e as Error).message }), { status: 400 });
    }
  };
  client = { rpc: async (fn: string, a: Record<string, unknown>) => (await this.rpc(fn, a), { error: null }) } as unknown as SupabaseClient;
}

let kept: Kept;
beforeEach(() => {
  kept = new Kept();
  vi.stubGlobal("fetch", kept.fetch);
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
});
afterEach(() => vi.unstubAllGlobals());

const file = (text: string) => {
  const doc = new Y.Doc();
  doc.getText("text").insert(0, text);
  return doc;
};
const make = (password = "") => createEditLink(kept.client, { name: "Plan.txt", kind: "txt" }, file("hello"), { expires: Date.now() + 86_400_000, password });
const why = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);

describe("Edit links", () => {
  it("reads its own links, and says when one is cut short", async () => {
    const { fragment } = await make();
    expect(isEditLink(fragment)).toBe(true);
    expect(parseEditLink(fragment).locked).toBe(false);
    expect(() => parseEditLink(fragment.slice(0, -3))).toThrow("incomplete");
    expect(parseEditLink((await make("mango")).fragment).locked).toBe(true);
  });

  it("stores nothing that can be read, the key and edit code included", async () => {
    const { fragment } = await make();
    const { key, code } = parseEditLink(fragment);
    const stored = JSON.stringify([kept.hash, kept.meta, kept.changes]);
    for (const secret of ["hello", "Plan", key, code]) expect(stored).not.toContain(secret);
  });

  it("asks for the password, knows a wrong one, and says a link has ended before asking", async () => {
    const link = parseEditLink((await make("mango")).fragment);
    const none = await why(openEditLink(link));
    const wrong = await why(openEditLink(link, "apple"));
    expect(none).toBeInstanceOf(PasswordNeeded);
    expect((none as PasswordNeeded).wrong).toBe(false);
    expect((wrong as PasswordNeeded).wrong).toBe(true);
    expect((await openEditLink(link, "mango")).meta).toEqual({ name: "Plan.txt", kind: "txt" });
    kept.gone = true;
    expect(String(await why(openEditLink(link)))).toContain("has ended");
  });

  it("brings what one person writes to the next, who opens it later", async () => {
    const { fragment } = await make();
    const open = async () => {
      const p = new LiveProvider((await openEditLink(parseEditLink(fragment))).invite, { persist: false });
      await p.start();
      await arrived(p);
      return p;
    };
    const one = await open();
    one.doc.getText("text").insert(5, " there");
    expect(one.saving).toBe(true);
    await vi.waitFor(() => expect(one.saving).toBe(false), 4000);
    one.destroy();
    const two = await open();
    expect(two.doc.getText("text").toString()).toBe("hello there");
    two.destroy();
  });
});
