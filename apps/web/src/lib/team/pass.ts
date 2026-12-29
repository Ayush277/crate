/**
 * Hands a team file from one device to another. The one who needs it opens a room of its own for it and
 * says so in the folder; whoever has that exact version puts it there, in pieces; the room is closed as
 * soon as it has arrived. Nothing stays on the relay, and what comes is checked against its fingerprint.
 */
import { sha256Hex } from "@crate/file-core";
import { z } from "zod";
import { newRoom, type Invite } from "@/lib/live/keys";
import { LiveProvider } from "@/lib/live/provider";
import { roomSchema } from "./keys";

const PIECE = 2 * 1024 * 1024;
export const wantSchema = z.object({ sha: z.string(), room: roomSchema });
export type Want = z.infer<typeof wantSchema>;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, ms: number, step = 120) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) return false;
    await wait(step);
  }
  return true;
};

/** Asks for one version of a file. Null when nobody here has it. */
export async function getFile(relay: string, sha: string, say: (w: Want | null) => void, onPart: (part: number) => void, answerIn = 7000): Promise<Blob | null> {
  const { invite, verify, ownerHash, ownerToken } = await newRoom(relay);
  const p = new LiveProvider(invite, { create: { verify, ownerHash, meta: { name: "File", kind: "txt" } } });
  try {
    await p.start();
    if (!(await until(() => p.status === "live", 20_000))) return null;
    say({ sha, room: invite as Required<Invite> });
    const info = p.doc.getMap<unknown>("info");
    const parts = p.doc.getMap<Uint8Array>("parts");
    if (!(await until(() => typeof info.get("n") === "number", answerIn))) return null;
    const n = Number(info.get("n"));
    if (!(n >= 0 && n <= 64)) return null;
    let last = -1;
    let moved = Date.now();
    // As long as pieces keep coming it goes on; a minute of nothing and it's given up.
    const all = await until(() => {
      if (parts.size !== last) {
        last = parts.size;
        moved = Date.now();
        onPart(n ? parts.size / n : 1);
      }
      return parts.size >= n || Date.now() - moved > 60_000;
    }, 20 * 60_000);
    if (!all || parts.size < n) return null;
    const list = Array.from({ length: n }, (_, i) => new Uint8Array(parts.get(String(i)) ?? []));
    const blob = new Blob(list);
    return (await sha256Hex(new Uint8Array(await blob.arrayBuffer()))) === sha ? blob : null;
  } finally {
    say(null);
    p.closeRoom(ownerToken);
    p.destroy();
  }
}

/** Answers someone else's wish with the file. `me` settles it when two people answer at once. */
export async function giveFile(w: Want, me: string, bytes: () => Promise<Blob | null>): Promise<boolean> {
  await wait(Math.random() * 400);
  const p = new LiveProvider(w.room);
  try {
    await p.start();
    if (!(await until(() => p.status === "live" || p.status === "gone" || p.status === "denied", 15_000)) || p.status !== "live") return false;
    const info = p.doc.getMap<unknown>("info");
    if (info.get("by")) return false;
    info.set("by", me);
    await wait(300);
    if (info.get("by") !== me) return false;
    const blob = await bytes();
    if (!blob) {
      info.delete("by");
      await wait(100);
      return false;
    }
    const parts = p.doc.getMap<Uint8Array>("parts");
    const n = Math.ceil(blob.size / PIECE);
    info.set("n", n);
    for (let i = 0; i < n; i++) {
      // Each piece travels as a message of its own.
      await wait(70);
      if ((p.status as string) !== "live") return false;
      parts.set(String(i), new Uint8Array(await blob.slice(i * PIECE, (i + 1) * PIECE).arrayBuffer()));
    }
    // The room is closed from the other side once it's there.
    await until(() => (p.status as string) !== "live", 10 * 60_000, 500);
    return true;
  } finally {
    p.destroy();
  }
}
