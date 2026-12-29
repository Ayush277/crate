import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { FileRecord } from "@crate/file-core";
import type { WordBox } from "./ocr";

/**
 * Extracted text, kept in its own IndexedDB database on this device. It is a cache: losing it
 * only means Crate reads the files again. Kept apart from the library so the library's schema
 * (and the Mac app's SQLite) never change for it.
 */
export interface IndexedText {
  fileId: string;
  /** Contents fingerprint: the file's SHA-256, or size and save time when it has none. */
  stamp: string;
  pages: string[];
  ocrPages: number;
  skippedPages: number;
  /** How each line looked, and where the words of a scan are (see extract.ts). */
  looks?: string[];
  boxes?: (WordBox[] | null)[];
  /** Which way of reading made this. Older ones still work for search and are read again when it's quiet. */
  v?: number;
  /** Whether OCR was on when this was read; turning it on rereads files that skipped pages. */
  ocr: boolean;
  /** Set when the file couldn't be read (damaged, password-protected). */
  error?: string;
  at: number;
}

interface SearchDB extends DBSchema {
  text: { key: string; value: IndexedText };
}

/** 2: how lines looked, where scanned words are, and sheets with their empty cells kept. */
export const READ_VERSION = 2;

let db: Promise<IDBPDatabase<SearchDB>> | null = null;
const open = () =>
  (db ??= openDB<SearchDB>("crate-search", 1, {
    upgrade(d) {
      d.createObjectStore("text", { keyPath: "fileId" });
    },
  }));

export const stampOf = (f: Pick<FileRecord, "sha256" | "size" | "modifiedAt">) => f.sha256 ?? `${f.size}:${f.modifiedAt}`;

export async function loadAll(): Promise<IndexedText[]> {
  return (await open()).getAll("text");
}
export async function put(entry: IndexedText): Promise<void> {
  await (await open()).put("text", entry);
}
export async function remove(ids: string[]): Promise<void> {
  const tx = (await open()).transaction("text", "readwrite");
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
}
export async function clearAll(): Promise<void> {
  await (await open()).clear("text");
}
