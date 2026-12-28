import { getFormat, type FileRecord, type Folder } from "@crate/file-core";
import type { FileFamily } from "@crate/design-system";
import { fileActive, folderMap, folderPath, isArchived } from "./ops.ts";
import type { Snapshot } from "./store.ts";
import type { Prefs } from "../prefs.ts";

/** What Home lists: which files, in what order, and the folders above them. No I/O here. */

export type HomeTab = Prefs["homeTab"];
export type HomeSort = Prefs["homeSort"];

/** Recent, Added and Edited keep to this many: they answer "what was I just doing", not "what do I have". */
const LATEST = 24;
const NEW_MS = 7 * 24 * 3600 * 1000;

/** When a file was last opened, or arrived: one just added counts as recent before anyone opens it. */
export const lastUsed = (f: FileRecord) => Math.max(f.openedAt ?? 0, f.createdAt);

/** Added in the last week and not opened yet. */
export const isNew = (f: FileRecord, now: number) => f.openedAt === null && now - f.createdAt < NEW_MS;

const stampFor: Record<HomeTab, (f: FileRecord) => number> = {
  recent: lastUsed,
  starred: lastUsed,
  added: (f) => f.createdAt,
  edited: (f) => f.modifiedAt,
  all: lastUsed,
};

/** The files a tab holds, latest first. */
export function homeFiles(s: Snapshot, tab: HomeTab): FileRecord[] {
  const fm = folderMap(s.folders);
  const stamp = stampFor[tab];
  const list = s.files
    .filter((f) => fileActive(fm, f) && (tab !== "starred" || f.starred) && (tab !== "edited" || f.modifiedAt - f.createdAt > 1000))
    .sort((a, b) => stamp(b) - stamp(a));
  return tab === "starred" || tab === "all" ? list : list.slice(0, LATEST);
}

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a: FileRecord, b: FileRecord) => names.compare(a.name, b.name);

/** Files in the chosen order. `first` are the ones added just now: they lead whatever the order, so they're in sight. */
export function sortHome(files: FileRecord[], sort: HomeSort, tab: HomeTab, first: ReadonlySet<string> = new Set()): FileRecord[] {
  const stamp = stampFor[tab];
  const by: Record<HomeSort, (a: FileRecord, b: FileRecord) => number> = {
    latest: (a, b) => stamp(b) - stamp(a),
    oldest: (a, b) => stamp(a) - stamp(b),
    name: byName,
    nameDesc: (a, b) => byName(b, a),
    largest: (a, b) => b.size - a.size,
    smallest: (a, b) => a.size - b.size,
    kind: (a, b) => names.compare(getFormat(a.formatId).kind, getFormat(b.formatId).kind),
  };
  return [...files].sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)) || by[sort](a, b) || byName(a, b));
}

/** How many of each type there are, so only types that are there can be chosen. */
export function familyCounts(files: FileRecord[]): Map<FileFamily, number> {
  const out = new Map<FileFamily, number>();
  for (const f of files) {
    const family = getFormat(f.formatId).family;
    out.set(family, (out.get(family) ?? 0) + 1);
  }
  return out;
}

export interface HomeFolder {
  folder: Folder;
  /** Files inside it, in its own folders too. */
  files: number;
}

/** The Library's top folders: pinned ones first, then the ones used last. */
export function homeFolders(s: Snapshot, pinned: readonly string[] = []): HomeFolder[] {
  const fm = folderMap(s.folders);
  const top = new Map<string, { folder: Folder; files: number; used: number }>();
  for (const folder of s.folders) if (folder.parentId === null && folder.trashedAt === null && !isArchived(folder)) top.set(folder.id, { folder, files: 0, used: folder.createdAt });
  const roots = new Map<string, string | undefined>();
  for (const f of s.files) {
    if (f.folderId === null || !fileActive(fm, f)) continue;
    if (!roots.has(f.folderId)) roots.set(f.folderId, folderPath(fm, f.folderId)[0]?.id);
    const root = top.get(roots.get(f.folderId) ?? "");
    if (!root) continue;
    root.files++;
    root.used = Math.max(root.used, lastUsed(f));
  }
  const pin = (id: string) => (pinned.includes(id) ? pinned.indexOf(id) : pinned.length);
  return [...top.values()].sort((a, b) => pin(a.folder.id) - pin(b.folder.id) || b.used - a.used || names.compare(a.folder.name, b.folder.name)).map(({ folder, files }) => ({ folder, files }));
}
