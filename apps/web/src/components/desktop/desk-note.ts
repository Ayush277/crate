import type { FileRecord } from "@crate/file-core";
import type { DeskNote } from "@/lib/desktop/desk";
import { extractText } from "@/lib/search/extract";

/** The words of the file chosen for the desktop. */
export async function readDeskNote(file: FileRecord, getBytes: (f: FileRecord) => Promise<Blob | null | undefined>): Promise<DeskNote> {
  const blob = await getBytes(file);
  if (!blob) throw new Error("missing");
  const { pages } = await extractText(file, blob, { ocr: false });
  return { id: file.id, name: file.name, text: pages.join("\n").trim() };
}
