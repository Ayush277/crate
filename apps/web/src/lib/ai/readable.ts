import type { FileRecord } from "@crate/file-core";
import { extractable } from "@/lib/search/extract";
import { SHEET_FORMATS } from "@/lib/sheets/book";

/** Files Crate's jobs and chat can read: anything with words, cells or a picture. */
export const readableByAi = (f: Pick<FileRecord, "formatId" | "size">): boolean => extractable(f) !== null || f.formatId in SHEET_FORMATS || f.formatId === "sqlite";
