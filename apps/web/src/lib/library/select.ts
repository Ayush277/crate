import { familyLabels, formatBytes, getFormat } from "@crate/file-core";
import { familyOf, folderMap, folderPath, itemId, itemName, type Item } from "./ops";
import type { Snapshot } from "./store";

/** Ways to choose several things at once, from the bar that names what's selected. */
export type Pick = "all" | "none" | "invert" | "files" | "folders" | "kind";

/** What's selected after choosing `how`, out of everything on the page. */
export function pick(how: Pick, all: readonly Item[], selected: ReadonlySet<string>): Set<string> {
  const ids = (keep: (i: Item) => boolean) => new Set(all.filter(keep).map(itemId));
  if (how === "none") return new Set();
  if (how === "all") return ids(() => true);
  if (how === "invert") return ids((i) => !selected.has(itemId(i)));
  if (how === "files") return ids((i) => i.type === "file");
  if (how === "folders") return ids((i) => i.type === "folder");
  const kinds = new Set(all.filter((i) => selected.has(itemId(i))).map(familyOf));
  return ids((i) => kinds.has(familyOf(i)));
}

/** The one kind everything in `items` is, in words ("PDFs"); null when they differ or it has no name. */
export function oneKind(items: readonly Item[]): string | null {
  const kinds = new Set(items.map(familyOf));
  if (kinds.size !== 1) return null;
  const [k] = kinds;
  return k === "folder" ? "Folders" : (familyLabels.find(([f]) => f === k)?.[1] ?? null);
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The ids of everything a drawn box touches, in the order they're shown. */
export function touching(box: Box, places: readonly (readonly [string, Box])[]): string[] {
  return places.flatMap(([id, p]) => (p.left < box.right && p.right > box.left && p.top < box.bottom && p.bottom > box.top ? [id] : []));
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The line under the name: what it is, how much is in it, and where it is. */
export function describePicked(items: readonly Item[], s: Snapshot): string {
  if (!items.length) return "";
  if (items.length > 1) {
    const files = items.flatMap((i) => (i.type === "file" ? [i.file] : []));
    const folders = items.length - files.length;
    return [files.length ? count(files.length, "file", "files") : "", folders ? count(folders, "folder", "folders") : "", files.length ? formatBytes(files.reduce((n, f) => n + f.size, 0)) : ""].filter(Boolean).join(" · ");
  }
  const item = items[0]!;
  const fm = folderMap(s.folders);
  const where = folderPath(fm, item.type === "file" ? item.file.folderId : item.folder.parentId).map((f) => f.name).join(" / ") || "Library";
  if (item.type === "file") return [getFormat(item.file.formatId).kind, formatBytes(item.file.size), `in ${where}`].join(" · ");
  const inside = (list: readonly { trashedAt: number | null }[]) => list.filter((x) => x.trashedAt === null).length;
  const files = inside(s.files.filter((f) => f.folderId === item.folder.id));
  const folders = inside(s.folders.filter((f) => f.parentId === item.folder.id));
  return ["Folder", files || folders ? [files ? count(files, "file", "files") : "", folders ? count(folders, "folder", "folders") : ""].filter(Boolean).join(", ") : "Empty", `in ${where}`].join(" · ");
}

/** The names of what's selected, in the order they're shown; a long list ends with how many more there are. */
export function pickedNames(items: readonly Item[], most = 12): string {
  const names = items.slice(0, most).map(itemName).join(", ");
  return items.length > most ? `${names} and ${items.length - most} more` : names;
}
