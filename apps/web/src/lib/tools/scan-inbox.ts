import type { FileRecord } from "@crate/file-core";

/** Photos picked in the library with “Scan to PDF”, waiting for the scanner to open. */
let waiting: FileRecord[] = [];
const listeners = new Set<() => void>();

export const SCAN_HREF = "/app/tools/?t=scan";
/** What the scanner reads: photos, not drawings or icons. */
export const scannable = (f: FileRecord) => ["jpeg", "png", "webp", "heic"].includes(f.formatId);

export function sendToScanner(files: FileRecord[]) {
  waiting = [...waiting, ...files];
  listeners.forEach((l) => l());
}

export function takeForScanner(): FileRecord[] {
  const all = waiting;
  waiting = [];
  return all;
}

export function onScannerMail(run: () => void): () => void {
  listeners.add(run);
  return () => void listeners.delete(run);
}
