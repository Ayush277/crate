// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { newRoom, RoomCrypto, signedBytes, toB64, type Invite } from "@/lib/live/keys";
import { LiveProvider } from "@/lib/live/provider";
import { startRelay } from "./server";

let relay: Awaited<ReturnType<typeof startRelay>>;
let url: string;
const open: LiveProvider[] = [];

beforeAll(async () => {
  relay = await startRelay({ port: 0, host: "127.0.0.1" });
  url = `ws://127.0.0.1:${relay.port}`;
});
afterAll(async () => {
  for (const p of open) p.destroy();
  await relay.close();
});

async function until(ok: () => boolean, what: string, ms = 4000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function join(invite: Invite, opts: ConstructorParameters<typeof LiveProvider>[1] = {}, doc?: Y.Doc) {
  const p = new LiveProvider(invite, opts, doc);
  open.push(p);
  await p.start();
  await until(() => p.synced || p.status === "gone" || p.status === "denied", "join");
  return p;
}
const text = (p: LiveProvider) => p.doc.getText("t").toString();
const view = ({ sign: _sign, ...rest }: Invite): Invite => rest;

describe("live relay", () => {
  it("shares edits, enforces view-only links, shows presence, tidies history and closes", async () => {
    const r = await newRoom(url);
    const seed = new Y.Doc();
    seed.getText("t").insert(0, "hello");
    const owner = await join(r.invite, { create: { verify: r.verify, ownerHash: r.ownerHash, meta: { name: "Notes.md", kind: "md" } } }, seed);
    expect(owner.status).toBe("live");

    const editor = await join(r.invite);
    expect(editor.meta).toEqual({ name: "Notes.md", kind: "md" });
    await until(() => text(editor) === "hello", "seed to reach the editor");
    editor.doc.getText("t").insert(5, " world");
    await until(() => text(owner) === "hello world", "edit to reach the owner");

    // A view link has no signing key, and the relay refuses anything not signed with the room's key.
    const viewer = await join(view(r.invite));
    expect(viewer.canEdit).toBe(false);
    expect(text(viewer)).toBe("hello world");
    const forger = await RoomCrypto.from({ ...r.invite, sign: (await newRoom(url)).invite.sign! });
    const ws = new WebSocket(url);
    const replies: { t: string; code?: string }[] = [];
    ws.onmessage = (e) => replies.push(JSON.parse(String(e.data)));
    await new Promise((res) => (ws.onopen = res));
    ws.send(JSON.stringify({ t: "join", room: r.invite.room }));
    const evil = new Y.Doc();
    evil.getText("t").insert(0, "HACKED ");
    const data = await forger.encrypt(new Uint8Array(Y.encodeStateAsUpdate(evil)));
    ws.send(JSON.stringify({ t: "update", data: toB64(data), sig: await forger.sign(signedBytes("update", data)) }));
    await until(() => replies.some((m) => m.code === "denied"), "forged edit to be refused");
    ws.close();
    expect(text(owner)).toBe("hello world");

    // Presence travels encrypted too.
    owner.setUser("Asha", "#d94f30");
    await until(() => editor.people().some((p) => p.name === "Asha"), "presence");
    expect(owner.peers).toBe(3);

    // Many small edits get folded into one snapshot, and a newcomer still gets everything.
    for (let i = 0; i < 230; i++) editor.doc.getText("t").insert(text(editor).length, ".");
    await until(() => text(owner).endsWith(".".repeat(230)), "many edits");
    await new Promise((res) => setTimeout(res, 200));
    const late = await join(view(r.invite));
    expect(text(late)).toBe("hello world" + ".".repeat(230));

    // Only the owner's token ends the room.
    editor.closeRoom("not-the-token");
    owner.closeRoom(r.ownerToken);
    await until(() => editor.status === "closed" && viewer.status === "closed", "room to close");
    const after = await join(r.invite);
    expect(after.status).toBe("gone");
  });

  it("refuses a link whose key doesn't match", async () => {
    const r = await newRoom(url);
    await join(r.invite, { create: { verify: r.verify, ownerHash: r.ownerHash, meta: { name: "A.cratedoc", kind: "doc" } } });
    const wrong = await join({ ...r.invite, key: (await newRoom(url)).invite.key });
    expect(wrong.status).toBe("denied");
  });

  it("keeps rooms across a restart when given a data folder", async () => {
    const dir = await mkdtemp(joinPath(tmpdir(), "crate-relay-"));
    try {
      const first = await startRelay({ port: 0, host: "127.0.0.1", dataDir: dir });
      const r = await newRoom(`ws://127.0.0.1:${first.port}`);
      const seed = new Y.Doc();
      seed.getText("t").insert(0, "kept");
      const a = await join(r.invite, { create: { verify: r.verify, ownerHash: r.ownerHash, meta: { name: "K.txt", kind: "txt" } } }, seed);
      await new Promise((res) => setTimeout(res, 1300)); // the relay writes a second after the last change
      a.destroy();
      await first.close();
      const second = await startRelay({ port: 0, host: "127.0.0.1", dataDir: dir });
      const b = await join({ ...r.invite, relay: `ws://127.0.0.1:${second.port}` });
      expect(text(b)).toBe("kept");
      b.destroy();
      await second.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
