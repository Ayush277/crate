import type { FileRecord } from "@crate/file-core";
import { fileActive, folderMap } from "./ops";
import type { Snapshot } from "./store";

export const MAX_TAGS = 20;

/** One tag, tidied: no "#", single spaces, at most 40 letters. */
export const cleanTag = (s: string) => s.replace(/^[#\s]+/, "").replace(/[,\s]+/g, " ").trim().slice(0, 40).trim();

export function addTag(tags: readonly string[], raw: string): string[] {
  const t = cleanTag(raw);
  return !t || tags.length >= MAX_TAGS || tags.some((x) => x.toLowerCase() === t.toLowerCase()) ? [...tags] : [...tags, t];
}

/** Every tag in use, most used first. */
export function allTags(s: Snapshot): { tag: string; count: number }[] {
  const fm = folderMap(s.folders);
  const seen = new Map<string, { tag: string; count: number }>();
  for (const f of s.files) {
    if (!f.tags?.length || !fileActive(fm, f)) continue;
    for (const tag of f.tags) {
      const k = tag.toLowerCase();
      const e = seen.get(k);
      if (e) e.count++;
      else seen.set(k, { tag, count: 1 });
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export const hasTag = (f: FileRecord, tag: string) => !!f.tags?.some((t) => t.toLowerCase() === tag.toLowerCase());
