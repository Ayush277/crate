import { getFormat, uniqueName, type FileRecord, type Folder } from "@crate/file-core";
import type { FileFamily } from "@crate/design-system";
import type { Snapshot } from "./store.ts";

/** Pure queries and change plans over a library snapshot. No I/O here. */

export type Item = { type: "file"; file: FileRecord } | { type: "folder"; folder: Folder };
export const itemId = (i: Item) => (i.type === "file" ? i.file.id : i.folder.id);
export const itemName = (i: Item) => (i.type === "file" ? i.file.name : i.folder.name);

export function folderMap(folders: Folder[]): Map<string, Folder> {
  return new Map(folders.map((f) => [f.id, f]));
}

/** Folders from the root down to `id` (inclusive). Stops on cycles or missing parents. */
export function folderPath(folders: Map<string, Folder>, id: string | null): Folder[] {
  const out: Folder[] = [];
  const seen = new Set<string>();
  let cur = id ? folders.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parentId ? folders.get(cur.parentId) : undefined;
  }
  return out;
}

/** True if the folder or any ancestor is in the trash. */
export function folderHidden(folders: Map<string, Folder>, id: string | null): boolean {
  return folderPath(folders, id).some((f) => f.trashedAt !== null);
}

export function fileLive(folders: Map<string, Folder>, f: FileRecord): boolean {
  return f.trashedAt === null && !folderHidden(folders, f.folderId);
}

/* ---------- archive ---------- */

export const isArchived = (x: { archivedAt?: number | null }) => x.archivedAt != null;

/** True if the folder or any ancestor is archived. */
export function folderArchived(folders: Map<string, Folder>, id: string | null): boolean {
  return folderPath(folders, id).some(isArchived);
}

/** Live and not archived, itself or through a folder: what Home, Recent, Starred and search show. */
export function fileActive(folders: Map<string, Folder>, f: FileRecord): boolean {
  return fileLive(folders, f) && !isArchived(f) && !folderArchived(folders, f.folderId);
}

/** Top-level archive entries: archived, not in the Trash, and not inside a folder that is itself archived. */
export function archiveItems(s: Snapshot): Item[] {
  const fm = folderMap(s.folders);
  return [
    ...s.folders.filter((f) => isArchived(f) && f.trashedAt === null && !folderHidden(fm, f.parentId) && !folderArchived(fm, f.parentId)).map((folder) => ({ type: "folder" as const, folder })),
    ...s.files.filter((f) => isArchived(f) && fileLive(fm, f) && !folderArchived(fm, f.folderId)).map((file) => ({ type: "file" as const, file })),
  ].sort((a, b) => archivedAt(b) - archivedAt(a));
}

const archivedAt = (i: Item) => (i.type === "file" ? i.file.archivedAt : i.folder.archivedAt) ?? 0;

/** Archiving never deletes or moves anything; it only sets a date. */
export function planArchive(items: Item[], now: number): Plan {
  const plan = empty();
  for (const i of items) {
    if (i.type === "file") plan.files.push({ ...i.file, archivedAt: now });
    else plan.folders.push({ ...i.folder, archivedAt: now });
  }
  return plan;
}

export function planUnarchive(items: Item[]): Plan {
  const plan = empty();
  for (const i of items) {
    if (i.type === "file") plan.files.push({ ...i.file, archivedAt: null });
    else plan.folders.push({ ...i.folder, archivedAt: null });
  }
  return plan;
}

export function descendantFolderIds(folders: Folder[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Names already used by live items directly inside `folderId` (files and folders share one namespace). */
export function takenNames(s: Snapshot, folderId: string | null, exceptId?: string): string[] {
  return [
    ...s.files.filter((f) => f.folderId === folderId && f.trashedAt === null && f.id !== exceptId).map((f) => f.name),
    ...s.folders.filter((f) => f.parentId === folderId && f.trashedAt === null && f.id !== exceptId).map((f) => f.name),
  ];
}

export function nameTaken(s: Snapshot, folderId: string | null, name: string, exceptId?: string): boolean {
  const lower = name.toLowerCase();
  return takenNames(s, folderId, exceptId).some((n) => n.toLowerCase() === lower);
}

/** Live items directly inside a folder (null = Library root). */
export function children(s: Snapshot, folderId: string | null): Item[] {
  const fm = folderMap(s.folders);
  if (folderId !== null && (!fm.has(folderId) || folderHidden(fm, folderId))) return [];
  // Archived items drop out of their folder's listing; inside an archived folder (opened from Archived) everything shows.
  const showArchived = folderArchived(fm, folderId);
  const shown = (x: { archivedAt?: number | null }) => showArchived || !isArchived(x);
  return [
    ...s.folders.filter((f) => f.parentId === folderId && f.trashedAt === null && shown(f)).map((folder) => ({ type: "folder" as const, folder })),
    ...s.files.filter((f) => f.folderId === folderId && f.trashedAt === null && shown(f)).map((file) => ({ type: "file" as const, file })),
  ];
}

/** Every live file and folder whose name contains `query`, anywhere in the library. */
export function search(s: Snapshot, query: string): Item[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const fm = folderMap(s.folders);
  return [
    ...s.folders.filter((f) => f.trashedAt === null && !folderHidden(fm, f.id) && !folderArchived(fm, f.id) && f.name.toLowerCase().includes(q)).map((folder) => ({ type: "folder" as const, folder })),
    ...s.files.filter((f) => fileActive(fm, f) && (f.name.toLowerCase().includes(q) || f.tags?.some((t) => t.toLowerCase().includes(q.replace(/^#/, ""))))).map((file) => ({ type: "file" as const, file })),
  ];
}

/** Top-level trash entries: trashed items whose containing folder is not itself in the trash. */
export function trashItems(s: Snapshot): Item[] {
  const fm = folderMap(s.folders);
  return [
    ...s.folders.filter((f) => f.trashedAt !== null && !folderHidden(fm, f.parentId)).map((folder) => ({ type: "folder" as const, folder })),
    ...s.files.filter((f) => f.trashedAt !== null && !folderHidden(fm, f.folderId)).map((file) => ({ type: "file" as const, file })),
  ].sort((a, b) => trashedAt(b) - trashedAt(a));
}

const trashedAt = (i: Item) => (i.type === "file" ? i.file.trashedAt : i.folder.trashedAt) ?? 0;

export function recentFiles(s: Snapshot, limit = 50): FileRecord[] {
  const fm = folderMap(s.folders);
  return s.files
    .filter((f) => f.openedAt !== null && fileActive(fm, f))
    .sort((a, b) => b.openedAt! - a.openedAt!)
    .slice(0, limit);
}

/** Files whose contents changed after they were added, newest change first. */
export function recentlyEdited(s: Snapshot, limit = 8): FileRecord[] {
  const fm = folderMap(s.folders);
  return s.files
    .filter((f) => fileActive(fm, f) && f.modifiedAt - f.createdAt > 1000)
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
    .slice(0, limit);
}

export function recentlyAdded(s: Snapshot, limit = 8): FileRecord[] {
  const fm = folderMap(s.folders);
  return s.files.filter((f) => fileActive(fm, f)).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

export function starredFiles(s: Snapshot): FileRecord[] {
  const fm = folderMap(s.folders);
  return s.files.filter((f) => f.starred && fileActive(fm, f)).sort((a, b) => a.name.localeCompare(b.name));
}

export function familyOf(i: Item): FileFamily | "folder" {
  return i.type === "folder" ? "folder" : getFormat(i.file.formatId).family;
}

export type SortKey = "name" | "modified" | "size" | "kind";
export interface SortSpec {
  key: SortKey;
  dir: "asc" | "desc";
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Folders first, then files, by the chosen key; name breaks ties. */
export function sortItems(items: Item[], { key, dir }: SortSpec): Item[] {
  const sign = dir === "asc" ? 1 : -1;
  const val = (i: Item): number | string => {
    if (i.type === "folder") return key === "modified" ? i.folder.createdAt : key === "size" ? -1 : key === "kind" ? "" : i.folder.name;
    if (key === "modified") return i.file.modifiedAt;
    if (key === "size") return i.file.size;
    if (key === "kind") return getFormat(i.file.formatId).kind;
    return i.file.name;
  };
  return [...items].sort((a, b) => {
    if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
    const va = val(a);
    const vb = val(b);
    const c = typeof va === "number" && typeof vb === "number" ? va - vb : collator.compare(String(va), String(vb));
    return c !== 0 ? c * sign : collator.compare(itemName(a), itemName(b));
  });
}

export function filterByFamily(items: Item[], families: ReadonlySet<FileFamily>): Item[] {
  if (families.size === 0) return items;
  return items.filter((i) => i.type === "file" && families.has(getFormat(i.file.formatId).family));
}

/* ---------- change plans ---------- */

export interface Plan {
  files: FileRecord[];
  folders: Folder[];
  /** Human notes, e.g. renamed on conflict. */
  notes: string[];
}

const empty = (): Plan => ({ files: [], folders: [], notes: [] });

/** Moves items into `target`, renaming on conflict. Refuses to move a folder into itself or its descendants. */
export function planMove(s: Snapshot, items: Item[], target: string | null, now: number): Plan | { error: string } {
  for (const i of items) {
    if (i.type === "folder" && target !== null && descendantFolderIds(s.folders, i.folder.id).has(target)) {
      return { error: `Can't move “${i.folder.name}” into itself.` };
    }
  }
  const plan = empty();
  const taken = takenNames(s, target);
  // Items already in the target keep their names and don't count as conflicts with themselves.
  const occupied = taken.filter((n) => !items.some((i) => itemName(i) === n && parentOf(i) === target));
  for (const i of items) {
    if (parentOf(i) === target) continue;
    const name = uniqueName(itemName(i), occupied);
    occupied.push(name);
    if (name !== itemName(i)) plan.notes.push(`“${itemName(i)}” was renamed to “${name}” to avoid a clash.`);
    if (i.type === "file") plan.files.push({ ...i.file, name, folderId: target, modifiedAt: now });
    else plan.folders.push({ ...i.folder, name, parentId: target });
  }
  return plan;
}

const parentOf = (i: Item) => (i.type === "file" ? i.file.folderId : i.folder.parentId);

export function planTrash(items: Item[], now: number): Plan {
  const plan = empty();
  for (const i of items) {
    if (i.type === "file") plan.files.push({ ...i.file, trashedAt: now });
    else plan.folders.push({ ...i.folder, trashedAt: now });
  }
  return plan;
}

/** Restores items to their folder, or to the Library root if that folder is gone or in the trash. */
export function planRestore(s: Snapshot, items: Item[]): Plan {
  const plan = empty();
  const fm = folderMap(s.folders);
  const occupied = new Map<string | null, string[]>();
  const takenIn = (folder: string | null) => {
    if (!occupied.has(folder)) occupied.set(folder, takenNames(s, folder));
    return occupied.get(folder)!;
  };
  for (const i of items) {
    const parent = parentOf(i);
    const dest = parent !== null && fm.has(parent) && !folderHidden(fm, parent) ? parent : null;
    const taken = takenIn(dest);
    const name = uniqueName(itemName(i), taken);
    taken.push(name);
    if (dest !== parent) plan.notes.push(`“${itemName(i)}” went back to Library because its folder is gone.`);
    if (name !== itemName(i)) plan.notes.push(`“${itemName(i)}” was renamed to “${name}” to avoid a clash.`);
    if (i.type === "file") plan.files.push({ ...i.file, name, folderId: dest, trashedAt: null });
    else plan.folders.push({ ...i.folder, name, parentId: dest, trashedAt: null });
  }
  return plan;
}

/** Everything that permanently disappears when these trash items are deleted. */
export function planDeleteForever(s: Snapshot, items: Item[]): { files: FileRecord[]; folderIds: string[] } {
  const folderIds = new Set<string>();
  for (const i of items) if (i.type === "folder") for (const id of descendantFolderIds(s.folders, i.folder.id)) folderIds.add(id);
  const fileIds = new Set(items.filter((i) => i.type === "file").map(itemId));
  const files = s.files.filter((f) => fileIds.has(f.id) || (f.folderId !== null && folderIds.has(f.folderId)));
  return { files, folderIds: [...folderIds] };
}

export function planEmptyTrash(s: Snapshot) {
  return planDeleteForever(s, trashItems(s));
}
