import { HASH_LIMIT_BYTES, sha256Hex, type FileRecord } from "@crate/file-core";

/**
 * Files kept more than once: exactly the same contents, whatever they are called and wherever they
 * are. Names alone never count. Nothing is changed here; the page offers the spare copies for Trash.
 */
export interface DuplicateGroup {
  key: string;
  size: number;
  /** Best one to keep first. */
  files: FileRecord[];
}

/** What makes one copy worth more than another, in words the page shows. */
export type Reasons = ReadonlyMap<string, readonly string[]>;

const CHUNK = 4 * 1024 * 1024;

async function sameBytes(a: Blob, b: Blob, signal?: AbortSignal): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let at = 0; at < a.size; at += CHUNK) {
    signal?.throwIfAborted();
    const [x, y] = await Promise.all([a.slice(at, at + CHUNK).arrayBuffer(), b.slice(at, at + CHUNK).arrayBuffer()]);
    const p = new Uint8Array(x);
    const q = new Uint8Array(y);
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
  }
  return true;
}

/** Fingerprints worked out here, for files saved without one. */
const worked = new Map<string, string>();

/** Groups files with the same contents. Only files of the same size are ever compared, so most are never read. */
export async function findDuplicates(files: FileRecord[], getBytes: (f: FileRecord) => Promise<Blob | null>, options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<DuplicateGroup[]> {
  const bySize = new Map<number, FileRecord[]>();
  for (const f of files) if (f.size > 0) bySize.set(f.size, [...(bySize.get(f.size) ?? []), f]);
  const alike = [...bySize.values()].filter((g) => g.length > 1);
  const total = alike.reduce((n, g) => n + g.length, 0);
  let done = 0;
  const out: DuplicateGroup[] = [];
  for (const g of alike) {
    const size = g[0]!.size;
    const same = new Map<string, FileRecord[]>();
    /** Past the size a fingerprint is made for: compared piece by piece with one of each kind. */
    const large: { file: FileRecord; blob: Blob; key: string }[] = [];
    for (const f of g) {
      options.signal?.throwIfAborted();
      options.onProgress?.(done++, total);
      const id = `${f.id}:${f.modifiedAt}`;
      let key = f.sha256 ?? worked.get(id) ?? null;
      if (!key) {
        const blob = await getBytes(f);
        if (!blob || blob.size !== size) continue;
        if (size <= HASH_LIMIT_BYTES) {
          key = await sha256Hex(new Uint8Array(await blob.arrayBuffer()));
          worked.set(id, key);
        } else {
          for (const l of large) if (await sameBytes(l.blob, blob, options.signal)) key = l.key;
          if (!key) large.push({ file: f, blob, key: (key = `large:${f.id}`) });
        }
      }
      same.set(key, [...(same.get(key) ?? []), f]);
    }
    for (const [key, list] of same) if (list.length > 1) out.push({ key: `${size}:${key}`, size, files: list });
  }
  options.onProgress?.(total, total);
  return out.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1));
}

const COPY = /(\(\d+\)|\bcopy(?: \d+)?|\bduplicate)$/i;

/** The copy to keep goes first: one with something attached to it, then the plain name, then the oldest. */
export function bestFirst(files: FileRecord[], reasons: Reasons): FileRecord[] {
  const looksCopied = (f: FileRecord) => COPY.test(f.name.replace(/\.[^.]+$/, "").trim());
  return [...files].sort((a, b) => (reasons.get(b.id)?.length ?? 0) - (reasons.get(a.id)?.length ?? 0) || Number(looksCopied(a)) - Number(looksCopied(b)) || a.createdAt - b.createdAt);
}
