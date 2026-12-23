import type { FileRecord, Folder } from "@crate/file-core";
import { fileActive, folderHidden, folderMap, folderPath, isArchived } from "./ops";
import type { Snapshot } from "./store";

export type Found = { kind: "file"; file: FileRecord; where: string } | { kind: "folder"; folder: Folder; where: string };

const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const used = (f: FileRecord) => f.openedAt ?? f.modifiedAt;

/** 0 is the best. Null when a word is in neither the name nor the folders. */
function rank(name: string, where: string, words: string[]): number | null {
  let score = 0;
  for (const w of words) {
    const at = name.indexOf(w);
    if (at === 0) continue;
    if (at > 0) score += /[\p{L}\p{N}]/u.test(name[at - 1]!) ? 2 : 1;
    else if (where.includes(w)) score += 4;
    else return null;
  }
  return score;
}

/** Files and folders by name, best first, the ones used last breaking ties. */
export function findByName(snap: Snapshot, query: string, limit: number): Found[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const folders = folderMap(snap.folders);
  const place = (id: string | null) => folderPath(folders, id).map((f) => f.name).join(" / ");
  const out: { found: Found; score: number; at: number }[] = [];
  for (const file of snap.files) {
    if (!fileActive(folders, file)) continue;
    const where = place(file.folderId);
    const score = rank(plain(file.name), plain(where), words);
    if (score !== null) out.push({ found: { kind: "file", file, where }, score, at: used(file) });
  }
  for (const folder of snap.folders) {
    if (folderHidden(folders, folder.id) || isArchived(folder)) continue;
    // Only by its own name: a match on the folder around it already lists that one.
    const score = rank(plain(folder.name), "", words);
    if (score !== null) out.push({ found: { kind: "folder", folder, where: place(folder.parentId) }, score: score + 0.5, at: 0 });
  }
  return out
    .sort((a, b) => a.score - b.score || b.at - a.at)
    .slice(0, limit)
    .map((o) => o.found);
}

/** The files used last. */
export function recentFiles(snap: Snapshot, limit: number): Found[] {
  const folders = folderMap(snap.folders);
  return snap.files
    .filter((f) => fileActive(folders, f))
    .sort((a, b) => used(b) - used(a))
    .slice(0, limit)
    .map((file) => ({ kind: "file", file, where: folderPath(folders, file.folderId).map((f) => f.name).join(" / ") }));
}
