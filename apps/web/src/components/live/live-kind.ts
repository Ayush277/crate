import type { FileRecord } from "@crate/file-core";
import type { Meta } from "@/lib/live/keys";

/** Text and code formats edited as plain text, live or not. */
export const LIVE_TEXT = new Set(["txt", "log", "source", "sql", "json", "yaml", "xml"]);
const SHEETS = new Set(["xlsx", "csv", "tsv"]);

/** The kinds of file that can be edited live, and how each is held in the shared document. */
export function liveKind(file: Pick<FileRecord, "formatId">): Meta["kind"] | null {
  const f = file.formatId;
  if (f === "cratedoc") return "doc";
  if (f === "docx") return "word";
  if (f === "md") return "md";
  if (LIVE_TEXT.has(f)) return "txt";
  if (SHEETS.has(f)) return "sheet";
  if (f === "pdf") return "pdf";
  return null;
}

/** What a live file of each kind is, in words. */
export const KIND_WORDS: Record<Meta["kind"], string> = {
  doc: "Crate document",
  word: "Word document",
  md: "Markdown note",
  txt: "text file",
  sheet: "spreadsheet",
  pdf: "PDF (shared marks)",
};
