import type { FileRecord } from "@crate/file-core";
import type { Meta } from "@/lib/live/keys";

/** The kinds of file that can be edited live, and how each is held in the shared document. */
export function liveKind(file: Pick<FileRecord, "formatId">): Meta["kind"] | null {
  return file.formatId === "cratedoc" ? "doc" : file.formatId === "md" ? "md" : file.formatId === "txt" ? "txt" : null;
}
