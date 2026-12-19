/**
 * ZIP listing and safe single-entry extraction.
 *
 * Reads only the central directory to list entries (the archive is never loaded whole), and
 * inflates one entry at a time from a slice of the file. Defences:
 * - paths with "..", absolute paths, drive letters or control characters are never extracted;
 * - symbolic links, encrypted entries and unknown compression methods are listed but not extracted;
 * - inflation stops as soon as output passes the entry's declared size or the per-entry cap,
 *   so a lying header can't expand into a "zip bomb";
 * - the CRC-32 is checked, so damaged data is never added to the library;
 * - archives inside the archive are added as files, never opened automatically.
 */
import { Inflate } from "fflate";

export const MAX_ENTRIES = 20_000;
/** Largest single entry Crate will inflate. */
export const ENTRY_LIMIT_BYTES = 200 * 1024 * 1024;
/** "Extract all" limits: declared total size, and how many files at once. */
export const EXTRACT_ALL_LIMIT_BYTES = 500 * 1024 * 1024;
export const EXTRACT_ALL_MAX_FILES = 500;
/** A declared expansion above this ratio (and above BOMB_MIN_BYTES) is treated as a likely zip bomb. */
export const BOMB_RATIO = 100;
const BOMB_MIN_BYTES = 50 * 1024 * 1024;

export type EntryIssue = "unsafe-path" | "link" | "encrypted" | "method" | "too-large" | "bomb";

export interface ZipEntry {
  index: number;
  /** The name as stored, for display only. */
  path: string;
  /** Safe path segments, or null when the stored path is unsafe. */
  segments: string[] | null;
  dir: boolean;
  size: number;
  packed: number;
  method: number;
  modified: Date | null;
  crc: number;
  offset: number;
  issue: EntryIssue | null;
}

export interface ZipListing {
  entries: ZipEntry[];
  /** Entries beyond MAX_ENTRIES were not listed. */
  truncated: number;
  totalSize: number;
  totalPacked: number;
  comment: string;
}

export class ZipError extends Error {
  constructor(
    readonly title: string,
    detail: string,
  ) {
    super(detail);
    this.name = "ZipError";
  }
}

export const issueText: Record<EntryIssue, string> = {
  "unsafe-path": "Unsafe path: it points outside the archive's folder, so it isn't extracted.",
  link: "Symbolic link: links aren't extracted.",
  encrypted: "Password-protected: Crate can't extract encrypted entries.",
  method: "Uses a compression method Crate can't read.",
  "too-large": "Over the 200 MB limit for a single extracted file.",
  bomb: "Expands far more than its packed size, like a zip bomb, so it isn't extracted.",
};

async function bytesAt(blob: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

function decodeName(raw: Uint8Array, utf8: boolean): string {
  if (!utf8) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(raw);
    } catch {
      // Old archivers use the DOS code page; Windows-1252 is the closest the browser offers.
      return new TextDecoder("windows-1252").decode(raw);
    }
  }
  return new TextDecoder("utf-8").decode(raw);
}

/** Splits a stored name into safe segments, or null if it could escape the destination folder. */
export function safeSegments(name: string): string[] | null {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return null;
  const p = name.replace(/\\/g, "/");
  if (p.startsWith("/") || /^[a-zA-Z]:/.test(p)) return null;
  const segs = p.split("/").filter((s) => s !== "" && s !== ".");
  if (segs.some((s) => s === "..")) return null;
  if (segs.length === 0 || segs.length > 32 || p.length > 1024) return null;
  return segs;
}

function dosDate(time: number, date: number): Date | null {
  if (date === 0) return null;
  const d = new Date((date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2);
  return Number.isNaN(d.getTime()) ? null : d;
}

function bigint(v: DataView, at: number): number {
  const n = Number(v.getBigUint64(at, true));
  if (!Number.isSafeInteger(n)) throw new ZipError("This archive couldn't be read", "It declares sizes larger than Crate can handle.");
  return n;
}

/** `maxEntries` is only raised for Crate's own backups, which can hold a whole library. */
export async function listZip(blob: Blob, maxEntries = MAX_ENTRIES): Promise<ZipListing> {
  const bad = (detail: string) => new ZipError("This archive couldn't be read", detail);
  if (blob.size < 22) throw bad("It's too small to be a ZIP archive.");

  // End of central directory: the last 22 bytes plus up to 65,535 bytes of comment.
  const tailStart = Math.max(0, blob.size - 22 - 0xffff);
  const tail = await bytesAt(blob, tailStart, blob.size);
  const tv = view(tail);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw bad("It may be damaged or cut short: the end of its file list is missing.");
  let count = tv.getUint16(eocd + 10, true);
  let cdSize = tv.getUint32(eocd + 12, true);
  let cdOffset = tv.getUint32(eocd + 16, true);
  const comment = new TextDecoder("utf-8").decode(tail.subarray(eocd + 22, eocd + 22 + tv.getUint16(eocd + 20, true)));

  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const loc = eocd - 20;
    if (loc < 0 || tv.getUint32(loc, true) !== 0x07064b50) throw bad("It's a ZIP64 archive whose directory can't be found.");
    const z64at = bigint(tv, loc + 8);
    const z = view(await bytesAt(blob, z64at, z64at + 56));
    if (z.getUint32(0, true) !== 0x06064b50) throw bad("Its ZIP64 directory is damaged.");
    count = bigint(z, 32);
    cdSize = bigint(z, 40);
    cdOffset = bigint(z, 48);
  }
  if (cdOffset + cdSize > blob.size) throw bad("It may be cut short: its file list points past the end of the file.");
  if (cdSize > 64 * 1024 * 1024) throw bad("Its file list is too large to read.");

  const cd = await bytesAt(blob, cdOffset, cdOffset + cdSize);
  const v = view(cd);
  const entries: ZipEntry[] = [];
  let at = 0;
  let totalSize = 0;
  let totalPacked = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > cd.length || v.getUint32(at, true) !== 0x02014b50) throw bad("Its file list is damaged.");
    const madeBy = v.getUint16(at + 4, true) >> 8;
    const flags = v.getUint16(at + 8, true);
    const method = v.getUint16(at + 10, true);
    const time = v.getUint16(at + 12, true);
    const date = v.getUint16(at + 14, true);
    const crc = v.getUint32(at + 16, true);
    let packed = v.getUint32(at + 20, true);
    let size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const extraLen = v.getUint16(at + 30, true);
    const commentLen = v.getUint16(at + 32, true);
    const ext = v.getUint32(at + 38, true);
    let offset = v.getUint32(at + 42, true);
    const name = decodeName(cd.subarray(at + 46, at + 46 + nameLen), (flags & 0x800) !== 0);

    // ZIP64 extra field: only the fields that overflowed are present, in this order.
    let x = at + 46 + nameLen;
    const xEnd = x + extraLen;
    while (x + 4 <= xEnd) {
      const id = v.getUint16(x, true);
      const len = v.getUint16(x + 2, true);
      if (id === 0x0001) {
        let p = x + 4;
        if (size === 0xffffffff) {
          size = bigint(v, p);
          p += 8;
        }
        if (packed === 0xffffffff) {
          packed = bigint(v, p);
          p += 8;
        }
        if (offset === 0xffffffff) offset = bigint(v, p);
      }
      x += 4 + len;
    }
    at = xEnd + commentLen;

    if (entries.length >= maxEntries) continue;
    const mode = madeBy === 3 ? ext >>> 16 : 0;
    const dir = name.endsWith("/") || name.endsWith("\\") || (ext & 0x10) !== 0;
    const segments = safeSegments(name);
    let issue: EntryIssue | null = null;
    if (!segments) issue = "unsafe-path";
    else if ((mode & 0o170000) === 0o120000) issue = "link";
    else if (!dir && (flags & 1) !== 0) issue = "encrypted";
    else if (!dir && method !== 0 && method !== 8) issue = "method";
    else if (!dir && size > ENTRY_LIMIT_BYTES) issue = "too-large";
    else if (!dir && size > BOMB_MIN_BYTES && size > packed * BOMB_RATIO) issue = "bomb";
    entries.push({ index: i, path: name, segments, dir, size, packed, method, modified: dosDate(time, date), crc, offset, issue });
    if (!dir) {
      totalSize += size;
      totalPacked += packed;
    }
  }
  return { entries, truncated: Math.max(0, count - entries.length), totalSize, totalPacked, comment };
}

let crcTable: Uint32Array | null = null;
function crc32(chunks: Uint8Array[]): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of chunks) for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const CHUNK = 1024 * 1024;

/** Inflates one entry, refusing anything unsafe. Returns its bytes as a Blob. */
export async function extractEntry(blob: Blob, entry: ZipEntry, signal?: AbortSignal): Promise<Blob> {
  if (entry.dir) throw new ZipError("Folders can't be extracted on their own", "Extract the files inside it, or use Extract all.");
  if (entry.issue) throw new ZipError("This entry can't be extracted", issueText[entry.issue]);
  const damaged = (detail: string) => new ZipError(`“${entry.path}” couldn't be extracted`, detail);

  const head = view(await bytesAt(blob, entry.offset, entry.offset + 30));
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw damaged("Its data can't be found; the archive may be damaged.");
  const start = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const end = start + entry.packed;
  if (end > blob.size) throw damaged("The archive is cut short before this file's data ends.");

  const out: Uint8Array[] = [];
  let total = 0;
  const limit = Math.min(entry.size, ENTRY_LIMIT_BYTES);
  if (entry.method === 0) {
    if (entry.packed !== entry.size) throw damaged("Its stored size doesn't match.");
    out.push(await bytesAt(blob, start, end));
    total = entry.size;
  } else {
    let overflow = false;
    const inflate = new Inflate((chunk) => {
      total += chunk.length;
      if (total > limit) overflow = true;
      else out.push(chunk);
    });
    for (let p = start; p < end && !overflow; p += CHUNK) {
      if (signal?.aborted) throw new ZipError("Extraction was cancelled", "");
      const piece = await bytesAt(blob, p, Math.min(end, p + CHUNK));
      try {
        inflate.push(piece, p + CHUNK >= end);
      } catch {
        throw damaged("Its compressed data is damaged.");
      }
    }
    if (overflow) throw damaged("It expands to more than it declares, so Crate stopped. This is how zip bombs work.");
    if (total !== entry.size) throw damaged("Its size doesn't match what the archive declares.");
  }
  if (crc32(out) !== entry.crc) throw damaged("Its checksum doesn't match; the data is damaged.");
  return new Blob(out as BlobPart[]);
}

/** Entries "Extract all" would add, and why it might refuse. */
export function extractPlan(listing: ZipListing): { files: ZipEntry[]; skipped: ZipEntry[]; refuse: string | null } {
  const files = listing.entries.filter((e) => !e.dir && !e.issue);
  // Folder entries are never written on their own, so only files count as skipped.
  const skipped = listing.entries.filter((e) => e.issue && !e.dir);
  const bytes = files.reduce((n, e) => n + e.size, 0);
  let refuse: string | null = null;
  if (listing.truncated) refuse = `It has more than ${MAX_ENTRIES.toLocaleString()} entries.`;
  else if (files.length > EXTRACT_ALL_MAX_FILES) refuse = `It has ${files.length.toLocaleString()} files; Crate extracts up to ${EXTRACT_ALL_MAX_FILES} at once.`;
  else if (bytes > EXTRACT_ALL_LIMIT_BYTES) refuse = "It expands to more than 500 MB.";
  return { files, skipped, refuse };
}
