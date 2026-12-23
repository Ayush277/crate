import type { FileRecord, Folder } from "@crate/file-core";

/**
 * What sync should do, worked out from three things: this computer's library, the copy in the cloud
 * (the manifest), and what both looked like after the last sync here (the base). Comparing with the
 * base tells an edit here from an edit elsewhere, and a deletion from something new:
 *
 * - changed here only → send it; changed there only → take it;
 * - changed on both → the newer change wins (this computer's on a tie);
 * - gone here but in the base → it was deleted here, so delete it there (and the reverse);
 * - deleted elsewhere (a tombstone) but edited here since → the edit wins and is sent again.
 *
 * Kept free of Drive and storage so it can be tested on its own.
 */

/** A file as the cloud keeps it: everything but what only makes sense on one device. */
export type SyncedFile = Omit<FileRecord, "storage" | "openedAt">;

export interface RemoteFile {
  meta: SyncedFile;
  /** The Drive file holding its contents. */
  driveId: string;
}

export interface Manifest {
  v: 1;
  updatedAt: number;
  files: Record<string, RemoteFile>;
  folders: Record<string, Folder>;
  /** Permanently deleted items: id → when. */
  deleted: Record<string, number>;
}

export const emptyManifest = (): Manifest => ({ v: 1, updatedAt: 0, files: {}, folders: {}, deleted: {} });

/** Fingerprints after the last sync on this computer: id → fingerprint. */
export interface Base {
  files: Record<string, string>;
  folders: Record<string, string>;
}

export const emptyBase = (): Base => ({ files: {}, folders: {} });

export function syncedFile(r: FileRecord): SyncedFile {
  const { storage: _s, openedAt: _o, ...rest } = r;
  return rest;
}

/** Same object, same text: keys sorted, so two devices agree on a fingerprint. */
function stable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(",")}}`;
}

/** A short hash (53-bit, cyrb53), so the base stays small even for a large library. */
export function shortHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export const fileFingerprint = (f: SyncedFile) => shortHash(stable(f));
export const folderFingerprint = (f: Folder) => shortHash(stable(f));

/** Whether two versions of a file have different contents (not just a new name or place). */
export function contentDiffers(a: SyncedFile, b: SyncedFile): boolean {
  if (a.sha256 && b.sha256) return a.sha256 !== b.sha256;
  return a.size !== b.size || a.modifiedAt !== b.modifiedAt;
}

export type FileAction =
  | { kind: "upload"; id: string; content: boolean }
  | { kind: "download"; id: string; content: boolean }
  | { kind: "delete-here"; id: string }
  | { kind: "delete-there"; id: string };

export type FolderAction = { kind: "upload" | "download" | "delete-here" | "delete-there"; id: string };

export interface SyncPlan {
  files: FileAction[];
  folders: FolderAction[];
}

function decide<T>(
  here: T | undefined,
  there: T | undefined,
  base: string | undefined,
  tombstone: number | undefined,
  fp: (x: T) => string,
  newer: (a: T, b: T) => boolean,
): "upload" | "download" | "delete-here" | "delete-there" | null {
  if (here && there) {
    const h = fp(here);
    const t = fp(there);
    if (h === t) return null;
    const changedHere = h !== base;
    const changedThere = t !== base;
    if (changedHere && !changedThere) return "upload";
    if (changedThere && !changedHere) return "download";
    return newer(there, here) ? "download" : "upload";
  }
  if (here) {
    if (tombstone !== undefined) return base !== undefined && fp(here) === base ? "delete-here" : "upload";
    return "upload";
  }
  if (there) return base !== undefined ? "delete-there" : "download";
  return null;
}

export function planSync(local: { files: FileRecord[]; folders: Folder[] }, remote: Manifest, base: Base): SyncPlan {
  const hereFiles = new Map(local.files.map((f) => [f.id, syncedFile(f)]));
  const hereFolders = new Map(local.folders.map((f) => [f.id, f]));
  const plan: SyncPlan = { files: [], folders: [] };

  for (const id of new Set([...hereFolders.keys(), ...Object.keys(remote.folders)])) {
    const kind = decide(hereFolders.get(id), remote.folders[id], base.folders[id], remote.deleted[id], folderFingerprint, (a, b) => a.createdAt > b.createdAt);
    if (kind) plan.folders.push({ kind, id });
  }
  for (const id of new Set([...hereFiles.keys(), ...Object.keys(remote.files)])) {
    const here = hereFiles.get(id);
    const there = remote.files[id]?.meta;
    const kind = decide(here, there, base.files[id], remote.deleted[id], fileFingerprint, (a, b) => a.modifiedAt > b.modifiedAt);
    if (!kind) continue;
    if (kind === "upload") plan.files.push({ kind, id, content: !there || contentDiffers(here!, there) });
    else if (kind === "download") plan.files.push({ kind, id, content: !here || contentDiffers(here, there!) });
    else plan.files.push({ kind, id });
  }
  return plan;
}

/** One short value that changes whenever anything sync cares about changes in the library. */
export function librarySignature(local: { files: FileRecord[]; folders: Folder[] }): string {
  const parts = [...local.files.map((f) => `${f.id}:${fileFingerprint(syncedFile(f))}`), ...local.folders.map((f) => `${f.id}:${folderFingerprint(f)}`)].sort();
  return shortHash(parts.join("|"));
}
