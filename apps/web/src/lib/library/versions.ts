import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/**
 * Earlier versions of files, kept on this device in their own IndexedDB database (in the
 * browser and the Mac app alike) so the main library format doesn't change.
 *
 * A version is the file's contents just before a save replaced them. Autosave writes often, so
 * a new version is only kept when the last one is older than VERSION_GAP_MS; a burst of edits
 * makes one restore point, not dozens.
 */

export const VERSIONS_DB = "crate-versions";
export const VERSION_GAP_MS = 5 * 60 * 1000;
export const MAX_VERSIONS_PER_FILE = 20;
/** Files bigger than this don't get versions; copying them on every save would fill the disk. */
export const MAX_VERSION_BYTES = 25 * 1024 * 1024;

/**
 * Who made the change that a version precedes. Crate marks "ai" only for changes it made itself
 * through a skill (it keeps a restore point just before, noted "Before AI: …"); every other edit is "person".
 */
export type VersionAuthor = "person" | "ai";

export interface FileVersion {
  id: string;
  fileId: string;
  /** When these contents were replaced. */
  savedAt: number;
  /** The file's modifiedAt for these contents. */
  contentAt: number;
  name: string;
  size: number;
  by: VersionAuthor;
  /** Why this restore point was kept, when it wasn't an ordinary save ("Before AI: Summarise"). */
  note?: string;
  data: Blob;
}

export type VersionInfo = Omit<FileVersion, "data">;

interface VersionsDB extends DBSchema {
  versions: { key: string; value: FileVersion; indexes: { byFile: string } };
}

let dbPromise: Promise<IDBPDatabase<VersionsDB>> | null = null;
const db = () =>
  (dbPromise ??= openDB<VersionsDB>(VERSIONS_DB, 1, {
    upgrade(d) {
      d.createObjectStore("versions", { keyPath: "id" }).createIndex("byFile", "fileId");
    },
  }));

/** True when a new version should be kept, given the existing ones (newest first). */
export function shouldKeep(existing: readonly Pick<VersionInfo, "savedAt">[], now: number, size: number): boolean {
  if (size > MAX_VERSION_BYTES) return false;
  const last = existing[0];
  return !last || now - last.savedAt >= VERSION_GAP_MS;
}

/** Which versions to drop so at most `max` remain (input newest first). */
export function overflow<T>(newestFirst: readonly T[], max = MAX_VERSIONS_PER_FILE): T[] {
  return newestFirst.slice(max);
}

export async function listVersions(fileId: string): Promise<VersionInfo[]> {
  const all = await (await db()).getAllFromIndex("versions", "byFile", fileId);
  return all.sort((a, b) => b.savedAt - a.savedAt).map(({ data: _data, ...info }) => info);
}

export async function getVersion(id: string): Promise<FileVersion | null> {
  return (await (await db()).get("versions", id)) ?? null;
}

/** Keeps `data` as a version of the file if it's time for a new one. Never throws: history is a convenience, not a reason for a save to fail. */
export async function keepVersion(v: Omit<FileVersion, "id" | "by"> & { by?: VersionAuthor }, now = Date.now()): Promise<boolean> {
  try {
    const existing = await listVersions(v.fileId);
    if (!shouldKeep(existing, now, v.size)) return false;
    const d = await db();
    await d.put("versions", { ...v, by: v.by ?? "person", id: crypto.randomUUID() });
    const drop = overflow([{ id: "new" }, ...existing]);
    for (const x of drop) await d.delete("versions", x.id);
    return true;
  } catch {
    return false;
  }
}

export async function deleteVersions(fileIds: readonly string[]): Promise<void> {
  try {
    const d = await db();
    for (const id of fileIds) {
      const keys = await d.getAllKeysFromIndex("versions", "byFile", id);
      for (const k of keys) await d.delete("versions", k);
    }
  } catch {
    /* nothing kept, nothing to remove */
  }
}

export async function eraseVersions(): Promise<void> {
  try {
    await (await db()).clear("versions");
  } catch {
    /* storage unavailable */
  }
}
