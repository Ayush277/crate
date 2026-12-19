import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/**
 * The activity log: what happened to your files in Crate on this device (deleted, restored,
 * changed by an AI skill…), in order. Each entry carries a SHA-256 hash of itself and of the
 * entry before it, so an entry changed or removed later breaks the chain and Verify says where.
 * It shows tampering with individual entries; someone with full access to this browser could
 * still rewrite the whole log, so it isn't proof for a court. File contents are never logged.
 */

export const AUDIT_DB = "crate-audit";
export const MAX_ENTRIES = 5000;
const GENESIS = "0".repeat(64);

export type AuditAction =
  | "import"
  | "create"
  | "backup"
  | "rename"
  | "move"
  | "trash"
  | "restore"
  | "archive"
  | "delete-forever"
  | "empty-trash"
  | "restore-version"
  | "ai-edit"
  | "macro"
  | "block-access"
  | "log-cleared";

export interface AuditEntry {
  seq: number;
  at: number;
  action: AuditAction;
  /** File or folder names, never contents. */
  target: string;
  detail: string;
  prev: string;
  hash: string;
}

interface AuditDB extends DBSchema {
  entries: { key: number; value: AuditEntry };
}

let dbPromise: Promise<IDBPDatabase<AuditDB>> | null = null;
const db = () => (dbPromise ??= openDB<AuditDB>(AUDIT_DB, 1, { upgrade: (d) => void d.createObjectStore("entries", { keyPath: "seq" }) }));

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The hash of an entry: its fields in a fixed order, and the previous entry's hash. */
export async function hashEntry(e: Omit<AuditEntry, "hash">): Promise<string> {
  const text = JSON.stringify([e.seq, e.at, e.action, e.target, e.detail, e.prev]);
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export async function makeEntry(last: Pick<AuditEntry, "seq" | "hash"> | null, fields: { at: number; action: AuditAction; target: string; detail: string }): Promise<AuditEntry> {
  const base = { seq: (last?.seq ?? 0) + 1, prev: last?.hash ?? GENESIS, ...fields, target: fields.target.slice(0, 300), detail: fields.detail.slice(0, 500) };
  return { ...base, hash: await hashEntry(base) };
}

export type Verdict = { ok: true; count: number } | { ok: false; count: number; at: number; reason: string };

/**
 * Checks the chain, oldest first. The oldest kept entry may point at one that was trimmed to keep
 * the log small; every later one must point at the one just before it.
 */
export async function verifyChain(entries: readonly AuditEntry[]): Promise<Verdict> {
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    const prev = entries[i - 1];
    if (prev && (e.seq !== prev.seq + 1 || e.prev !== prev.hash)) return { ok: false, count: entries.length, at: e.seq, reason: e.seq !== prev.seq + 1 ? `Entries are missing before #${e.seq}.` : `Entry #${e.seq} doesn't follow #${prev.seq}.` };
    if (!prev && e.seq === 1 && e.prev !== GENESIS) return { ok: false, count: entries.length, at: e.seq, reason: "The first entry has been changed." };
    const { hash, ...rest } = e;
    if ((await hashEntry(rest)) !== hash) return { ok: false, count: entries.length, at: e.seq, reason: `Entry #${e.seq} was changed after it was written.` };
  }
  return { ok: true, count: entries.length };
}

let queue: Promise<unknown> = Promise.resolve();

/** Adds an entry. Never throws: the log is a record, not a reason for an action to fail. */
export function logActivity(action: AuditAction, target: string, detail = ""): Promise<void> {
  const run = queue.then(async () => {
    try {
      if (typeof indexedDB === "undefined") return;
      const d = await db();
      const tx = d.transaction("entries", "readwrite");
      const cursor = await tx.store.openCursor(null, "prev");
      const entry = await makeEntry(cursor?.value ?? null, { at: Date.now(), action, target, detail });
      // makeEntry awaits crypto, which can end the transaction: write in a fresh one.
      await tx.done.catch(() => {});
      await d.put("entries", entry);
      const count = await d.count("entries");
      if (count > MAX_ENTRIES) {
        const old = await d.getAllKeys("entries", null, count - MAX_ENTRIES);
        const t2 = d.transaction("entries", "readwrite");
        await Promise.all([...old.map((k) => t2.store.delete(k)), t2.done]);
      }
    } catch {
      /* storage unavailable */
    }
  });
  queue = run;
  return run;
}

export async function readActivity(): Promise<AuditEntry[]> {
  try {
    return await (await db()).getAll("entries");
  } catch {
    return [];
  }
}

/** Clears the log, leaving one entry that says so (so clearing is itself on the record). */
export async function clearActivity(): Promise<void> {
  const d = await db();
  const last = (await d.getAll("entries")).at(-1) ?? null;
  await d.clear("entries");
  const entry = await makeEntry(null, { at: Date.now(), action: "log-cleared", target: "", detail: last ? `${last.seq} earlier entries cleared; the last one's hash was ${last.hash.slice(0, 16)}…` : "" });
  await d.put("entries", entry);
}

export const ACTION_LABELS: Record<AuditAction, string> = {
  import: "Imported",
  create: "Created",
  backup: "Backed up",
  rename: "Renamed",
  move: "Moved",
  trash: "Moved to Trash",
  restore: "Restored from Trash",
  archive: "Archived",
  "delete-forever": "Deleted forever",
  "empty-trash": "Emptied Trash",
  "restore-version": "Restored an earlier version",
  "ai-edit": "Changed by an AI skill",
  macro: "Ran a macro",
  "block-access": "Gave an interactive block access",
  "log-cleared": "Activity log cleared",
};
