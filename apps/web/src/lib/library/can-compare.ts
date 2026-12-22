import { getFormat, type FileRecord } from "@crate/file-core";

export const BOOKS = new Set(["xlsx", "xls", "ods", "csv", "tsv"]);

/** Whether Crate can show what changed between two versions of this kind of file. */
export function canCompare(file: FileRecord): boolean {
  return file.formatId === "cratedoc" || file.formatId === "docx" || BOOKS.has(file.formatId) || getFormat(file.formatId).signatures.includes("text");
}
