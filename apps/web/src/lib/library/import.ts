import {
  detectFormat,
  formatBytes,
  HASH_LIMIT_BYTES,
  MAX_FILES_PER_IMPORT,
  sanitizeName,
  sha256Hex,
  SNIFF_BYTES,
  uniqueName,
  type FileRecord,
} from "@crate/file-core";
import type { LibraryBackend, Snapshot } from "./store.ts";
import { takenNames } from "./ops.ts";

export type ImportOutcome =
  | { name: string; status: "added"; record: FileRecord; note?: string }
  | { name: string; status: "failed"; reason: string }
  | { name: string; status: "skipped"; reason: string };

export interface ImportProgress {
  done: number;
  total: number;
  current: string | null;
}

export interface ImportOptions {
  folderId: string | null;
  /** Per-file destination, overriding folderId (used when extracting an archive's folders). */
  folderFor?: (index: number) => string | null;
  signal?: AbortSignal;
  onProgress?: (p: ImportProgress) => void;
  /** Called after each file is stored, so the UI can show it immediately. */
  onAdded?: (r: FileRecord) => void;
  now?: () => number;
  newId?: () => string;
  /** Free bytes available, if the browser reports it. */
  available?: () => Promise<number | null>;
}

export async function availableBytes(): Promise<number | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e?.quota) return null;
    return e.quota - (e.usage ?? 0);
  } catch {
    return null;
  }
}

/**
 * Imports files one at a time: detect from bytes, check limits and space, hash, store.
 * Each file succeeds or fails on its own; nothing is half-written.
 */
export async function importFiles(store: LibraryBackend, snapshot: Snapshot, input: File[], opts: ImportOptions): Promise<ImportOutcome[]> {
  const now = opts.now ?? Date.now;
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const available = opts.available ?? availableBytes;
  const out: ImportOutcome[] = [];
  const files = input.slice(0, MAX_FILES_PER_IMPORT);
  for (const f of input.slice(MAX_FILES_PER_IMPORT)) {
    out.push({ name: f.name, status: "skipped", reason: `Only ${MAX_FILES_PER_IMPORT} files can be added at once.` });
  }
  const takenIn = new Map<string | null, string[]>();
  const taken = (folderId: string | null) => {
    let t = takenIn.get(folderId);
    if (!t) takenIn.set(folderId, (t = takenNames(snapshot, folderId)));
    return t;
  };
  const hashes = new Map(snapshot.files.filter((f) => f.sha256 && f.trashedAt === null).map((f) => [f.sha256!, f.name]));

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const folderId = opts.folderFor ? opts.folderFor(i) : opts.folderId;
    opts.onProgress?.({ done: i, total: files.length, current: file.name });
    if (opts.signal?.aborted) {
      out.push({ name: file.name, status: "skipped", reason: "Import was cancelled." });
      continue;
    }
    try {
      const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
      const detection = detectFormat(file.name, head);
      const format = detection.format;
      if (file.size > format.maxBytes) {
        out.push({ name: file.name, status: "failed", reason: `${formatBytes(file.size)} is over the ${formatBytes(format.maxBytes)} limit for ${format.kind} files.` });
        continue;
      }
      const free = await available();
      if (free !== null && file.size > free) {
        out.push({ name: file.name, status: "failed", reason: `Not enough browser storage: needs ${formatBytes(file.size)}, ${formatBytes(Math.max(0, free))} free.` });
        continue;
      }
      const sha256 = file.size <= HASH_LIMIT_BYTES ? await sha256Hex(await file.arrayBuffer()) : null;
      const name = uniqueName(sanitizeName(file.name), taken(folderId));
      const t = now();
      const record: FileRecord = {
        id: newId(),
        name,
        formatId: format.id,
        mime: file.type,
        size: file.size,
        sha256,
        ...(detection.warning ? { detectionWarning: detection.warning } : {}),
        folderId,
        createdAt: t,
        modifiedAt: t,
        originalModifiedAt: file.lastModified > 0 ? file.lastModified : null,
        openedAt: null,
        starred: false,
        trashedAt: null,
        storage: store.bytes.kind,
      };
      await store.addFile(record, file);
      taken(folderId).push(name);
      const twin = sha256 ? hashes.get(sha256) : undefined;
      if (sha256 && !twin) hashes.set(sha256, name);
      const notes = [
        name !== file.name ? `Saved as “${name}”.` : null,
        twin ? `Same contents as “${twin}”.` : null,
        detection.warning ?? null,
      ].filter(Boolean);
      out.push({ name: file.name, status: "added", record, ...(notes.length ? { note: notes.join(" ") } : {}) });
      opts.onAdded?.(record);
    } catch (e) {
      out.push({ name: file.name, status: "failed", reason: describeError(e) });
    }
  }
  opts.onProgress?.({ done: files.length, total: files.length, current: null });
  return out;
}

export function describeError(e: unknown): string {
  if (e instanceof DOMException && e.name === "QuotaExceededError") return "The browser ran out of storage space for Crate.";
  if (e instanceof DOMException && e.name === "NotReadableError") return "The file could not be read. It may have been moved or changed.";
  if (e instanceof Error && e.message) return e.message;
  return "Something went wrong while saving this file.";
}
