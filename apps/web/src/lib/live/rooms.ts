/**
 * Which files in this library are live, kept in this browser's local storage (decision 0069),
 * and one shared connection per live file while something on screen uses it.
 */
"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import * as Y from "yjs";
import { inviteLink, LIVE_KINDS, sha256, verifyKey, type Invite, type Meta, type Role } from "./keys";
import { forgetLocalCopy, LiveProvider, localCopy, type CreateRoom } from "./provider";

const KEY = "crate.live";

const recordSchema = z.object({
  fileId: z.string(),
  relay: z.string(),
  room: z.string(),
  key: z.string(),
  sign: z.string().optional(),
  role: z.enum(["owner", "editor", "viewer"]),
  ownerToken: z.string().optional(),
  name: z.string(),
  kind: z.enum(LIVE_KINDS),
  since: z.number(),
  /** Shared with an Edit link (edit-links.ts) instead of live: then `relay` is empty and `sign` is the edit code. */
  via: z.literal("link").optional(),
  /** The Edit link itself. With a password, the key above can't be turned back into it. */
  link: z.string().optional(),
  expires: z.number().nullable().optional(),
});
export type LiveFile = z.infer<typeof recordSchema>;

let cache: LiveFile[] | null = null;
const listeners = new Set<() => void>();

function read(): LiveFile[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[];
    cache = raw.flatMap((r) => {
      const p = recordSchema.safeParse(r);
      return p.success ? [p.data] : [];
    });
  } catch {
    cache = [];
  }
  return cache;
}
function write(next: LiveFile[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: kept for this session only */
  }
  for (const fn of listeners) fn();
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = null;
    for (const fn of listeners) fn();
  });
}

export const liveFiles = (): LiveFile[] => read();
export const liveFor = (fileId: string): LiveFile | undefined => read().find((r) => r.fileId === fileId);
export const liveByRoom = (room: string): LiveFile | undefined => read().find((r) => r.room === room);
export function saveLive(rec: LiveFile): void {
  write([...read().filter((r) => r.fileId !== rec.fileId && r.room !== rec.room), rec]);
}
/** Whether a file's Edit link has ended. The file and the changes that reached it are still here. */
export const linkEnded = (r: LiveFile, now: number): boolean => r.via === "link" && typeof r.expires === "number" && r.expires <= now;
/** Unlinks a file from its room. The file stays in the library, as it is. */
export async function forgetLive(fileId: string): Promise<void> {
  const rec = liveFor(fileId);
  write(read().filter((r) => r.fileId !== fileId));
  if (rec) {
    drop(rec.room);
    await forgetLocalCopy(rec.room);
  }
}

const EMPTY: LiveFile[] = [];
export function useLiveFiles(): LiveFile[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    read,
    () => EMPTY,
  );
}

export const inviteOf = (r: Pick<LiveFile, "relay" | "room" | "key" | "sign" | "via">): Invite => ({ relay: r.relay, room: r.room, key: r.key, ...(r.sign ? { sign: r.sign } : {}), ...(r.via ? { via: r.via } : {}) });
/** What a live file's owner needs to put it back on a relay that restarted. Nobody else can: they'd undo "Stop for everyone". */
export function keepFor(r: LiveFile): (() => Promise<CreateRoom>) | undefined {
  if (r.role !== "owner" || r.via || !r.ownerToken || !r.sign) return undefined;
  return async () => ({ verify: await verifyKey(r), ownerHash: await sha256(r.ownerToken!), meta: { name: r.name, kind: r.kind } });
}
export const roleLabel: Record<Role, string> = { owner: "Owner", editor: "Can edit", viewer: "Can view" };
export function linksFor(r: LiveFile, origin: string): { edit: string | null; view: string } {
  const inv = inviteOf(r);
  return { edit: r.sign ? inviteLink(origin, inv, "edit") : null, view: inviteLink(origin, inv, "view") };
}

/* ---------- one connection per room ---------- */

const active = new Map<string, { p: LiveProvider; refs: number; timer: ReturnType<typeof setTimeout> | null }>();

/**
 * The connection for a room, started if needed. `create` and `seed` matter only when starting a
 * room: seed fills the shared document with the file's current contents before it is sent.
 */
export function acquire(inv: Invite, opts: { create?: CreateRoom; keep?: CreateRoom | (() => Promise<CreateRoom>); seed?: (doc: Y.Doc) => void; user?: { name: string; color: string; picture?: string | null } } = {}): LiveProvider {
  const have = active.get(inv.room);
  if (have) {
    have.refs++;
    if (have.timer) clearTimeout(have.timer);
    have.timer = null;
    return have.p;
  }
  const doc = new Y.Doc();
  opts.seed?.(doc);
  const p = new LiveProvider(inv, { persist: true, ...(opts.create ? { create: opts.create } : {}), ...(opts.keep ? { keep: opts.keep } : {}) }, doc);
  if (opts.user) p.setUser(opts.user.name, opts.user.color, opts.user.picture ?? null);
  active.set(inv.room, { p, refs: 1, timer: null });
  void p.start();
  return p;
}

/** A room's file with everyone's changes that have reached this browser: from the open connection, or what was kept. */
export async function roomState(room: string): Promise<Uint8Array | undefined> {
  const open = active.get(room)?.p;
  return open ? Y.encodeStateAsUpdate(open.doc) : localCopy(room);
}

/** Lets go of a connection; it closes a little later unless something picks it up again. */
export function release(room: string): void {
  const a = active.get(room);
  if (!a) return;
  if (--a.refs > 0) return;
  a.timer = setTimeout(() => drop(room), 3000);
}

function drop(room: string) {
  const a = active.get(room);
  if (!a) return;
  if (a.timer) clearTimeout(a.timer);
  active.delete(room);
  a.p.destroy();
}

/** Fields in the shared document: rich text in an XML fragment, Markdown and plain text in a Y.Text. */
export const FIELD = { doc: "default", text: "text" } as const;
export type { Meta };
