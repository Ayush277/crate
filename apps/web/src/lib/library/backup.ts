import { annotationSetSchema, copyName, fileRecordSchema, folderSchema, sanitizeName, sha256Hex, HASH_LIMIT_BYTES, uniqueName, type AnnotationSet, type FileRecord, type Folder } from "@crate/file-core";
import { z } from "zod";
import { listZip, type ZipEntry } from "@/lib/archive/zip";
import { crcOf, StoredZip } from "@/lib/archive/zip-write";
import type { Doodle } from "@/lib/planner/store";
import type { PlannerTemplate, Task } from "@/lib/planner/model";
import { folderHidden, folderMap, folderPath } from "./ops";
import type { LibraryBackend, Snapshot } from "./store";

/**
 * A full backup is one ordinary ZIP: every file in its folders, readable without Crate, plus
 * Crate/backup.json with what a plain folder can't hold (stars, dates, archived and trashed items,
 * PDF marks, the Planner and look-and-feel settings). Restoring only ever adds: a file that is
 * already here stays as it is, and one that differs comes back beside it as a copy.
 */

export const BACKUP_VERSION = 1;
const MANIFEST = "Crate/backup.json";
const MANIFEST_LIMIT = 200 * 1024 * 1024;

/**
 * Settings a backup carries. Listed one by one so a secret can never slip in: AI keys, sign-ins,
 * live-editing keys and saved signatures are left out on purpose.
 */
export const BACKUP_SETTINGS = [
  "crate.prefs.v1",
  "crate.icons.v1",
  "crate.banners.v1",
  "crate.pageicons.v1",
  "crate.pdf-bookmarks.v1",
  "crate.textStyle.v1",
  "crate.macros.v1",
  "crate.skills.v1",
  "crate.templates.recent.v1",
  "crate.doc.pageView.v1",
] as const;

export interface PlannerData {
  tasks: Task[];
  templates: PlannerTemplate[];
  doodles: Doodle[];
}

const task = z.object({
  id: z.string().min(1),
  title: z.string(),
  notes: z.string().catch(""),
  date: z.string().nullable(),
  time: z.string().nullable().catch(null),
  minutes: z.number().catch(30),
  priority: z.enum(["none", "low", "medium", "high"]).catch("none"),
  status: z.enum(["todo", "doing", "done"]).catch("todo"),
  repeat: z.enum(["none", "daily", "weekdays", "weekly", "monthly"]).catch("none"),
  remindBefore: z.number().nullable().catch(null),
  fileIds: z.array(z.string()).catch([]),
  doneOn: z.array(z.string()).catch([]),
  createdAt: z.number().catch(0),
});
const template = z.object({
  id: z.string().min(1),
  name: z.string(),
  description: z.string().catch(""),
  tasks: z.array(z.object({ title: z.string(), time: z.string().nullable(), minutes: z.number(), priority: z.enum(["none", "low", "medium", "high"]) })).catch([]),
});
const doodle = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), image: z.string().startsWith("data:image/png;base64,"), updatedAt: z.number() });

const list = <T extends z.ZodType>(of: T) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((all) => all.flatMap((x) => {
      const r = of.safeParse(x);
      return r.success ? [r.data as z.infer<T>] : [];
    }));

const manifestSchema = z.object({
  format: z.literal("crate-backup"),
  version: z.number().int().min(1),
  createdAt: z.number(),
  files: list(z.object({ path: z.string().min(1), record: fileRecordSchema })),
  folders: list(folderSchema),
  annotations: list(annotationSetSchema),
  planner: z.object({ tasks: list(task), templates: list(template), doodles: list(doodle) }).catch({ tasks: [], templates: [], doodles: [] }),
  settings: z.record(z.string(), z.string()).catch({}),
});
type Manifest = z.infer<typeof manifestSchema>;

const README = `This is a full backup of a Crate library.

Your files are in the "Files" folder, in the same folders as in Crate. You can open
them with any app; you don't need Crate. Items that were in Trash are in "Trash".

To put everything back: open Crate, go to Settings > Storage, choose Restore, and pick
this ZIP. Restoring adds what's missing. It never overwrites or deletes a file.

Not included: earlier versions of files, saved signatures, AI keys and sign-ins.
`;

export interface BackupResult {
  blob: Blob;
  files: number;
  bytes: number;
  /** Files Crate has a record of but whose contents are gone. */
  missing: string[];
}

export const backupName = (at: number) => {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `Crate backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.zip`;
};

export async function makeBackup(
  store: Pick<LibraryBackend, "snapshot" | "getBytes" | "getAnnotations">,
  extra: { planner: PlannerData; settings: Record<string, string> },
  options: { now?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<BackupResult> {
  const now = options.now ?? Date.now();
  const { files, folders } = await store.snapshot();
  const fm = folderMap(folders);
  const zip = new StoredZip();
  const used = new Map<string, string[]>();
  const listed: { path: string; record: FileRecord }[] = [];
  const annotations: AnnotationSet[] = [];
  const missing: string[] = [];
  let bytes = 0;

  for (const [i, record] of files.entries()) {
    options.signal?.throwIfAborted();
    options.onProgress?.(i, files.length);
    const data = await store.getBytes(record);
    if (!data) {
      missing.push(record.name);
      continue;
    }
    const trashed = record.trashedAt !== null || folderHidden(fm, record.folderId);
    const dir = trashed ? "Trash" : ["Files", ...folderPath(fm, record.folderId).map((f) => sanitizeName(f.name))].join("/");
    const taken = used.get(dir.toLowerCase()) ?? [];
    const name = uniqueName(sanitizeName(record.name), taken);
    used.set(dir.toLowerCase(), [...taken, name]);
    const path = `${dir}/${name}`;
    await zip.add(path, data, record.modifiedAt, options.signal);
    listed.push({ path, record });
    bytes += data.size;
    const marks = annotationSetSchema.safeParse(await store.getAnnotations(record.id).catch(() => null));
    if (marks.success) annotations.push(marks.data);
  }

  const manifest = { format: "crate-backup", version: BACKUP_VERSION, createdAt: now, files: listed, folders, annotations, planner: extra.planner, settings: extra.settings };
  await zip.add(MANIFEST, new Blob([JSON.stringify(manifest)]), now);
  await zip.add("READ ME.txt", new Blob([README]), now);
  options.onProgress?.(files.length, files.length);
  return { blob: zip.finish(), files: listed.length, bytes, missing };
}

export class BackupError extends Error {}

/** The bytes of a file in a backup. Backups store files uncompressed, so this is a slice, not a copy. */
async function stored(zip: Blob, e: ZipEntry): Promise<Blob> {
  if (e.method !== 0 || e.packed !== e.size || e.issue === "unsafe-path" || e.issue === "link" || e.issue === "encrypted") throw new BackupError(`“${e.path}” isn't stored the way Crate's backups are.`);
  const head = new DataView(await zip.slice(e.offset, e.offset + 30).arrayBuffer());
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new BackupError("The backup is damaged.");
  const start = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  if (start + e.size > zip.size) throw new BackupError("The backup is cut short.");
  const data = zip.slice(start, start + e.size);
  if ((await crcOf(data)) !== e.crc) throw new BackupError(`“${e.path}” is damaged in the backup.`);
  return data;
}

async function readManifest(zip: Blob): Promise<{ manifest: Manifest; entries: Map<string, ZipEntry> }> {
  const listing = await listZip(zip, Number.MAX_SAFE_INTEGER).catch((e: unknown) => {
    throw new BackupError(e instanceof Error ? e.message : "This file couldn't be read.");
  });
  const entries = new Map(listing.entries.filter((e) => !e.dir).map((e) => [e.path, e]));
  const m = entries.get(MANIFEST);
  if (!m) throw new BackupError("This ZIP isn't a Crate backup. To bring in an ordinary ZIP, use Add files, open it, and choose Extract all.");
  if (m.size > MANIFEST_LIMIT) throw new BackupError("This backup's index is too large to read.");
  let raw: unknown;
  try {
    raw = JSON.parse(await (await stored(zip, m)).text());
  } catch (e) {
    throw e instanceof BackupError ? e : new BackupError("This backup's index is damaged.");
  }
  const v = z.object({ format: z.literal("crate-backup"), version: z.number() }).safeParse(raw);
  if (v.success && v.data.version > BACKUP_VERSION) throw new BackupError("This backup was made by a newer Crate. Update Crate, then restore it.");
  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success) throw new BackupError("This backup's index is damaged.");
  return { manifest: parsed.data, entries };
}

export interface RestoreResult {
  added: number;
  /** The same file, unchanged, was already here. */
  same: number;
  /** A different version was already here, so the backup's came back as a copy. */
  copies: number;
  failed: string[];
  planner: PlannerData;
  /** Only given back for an empty library; otherwise the person's current settings stay. */
  settings: Record<string, string>;
  backedUpAt: number;
}

export async function restoreBackup(
  store: Pick<LibraryBackend, "snapshot" | "addFile" | "putFolders" | "putAnnotations" | "bytes">,
  zip: Blob,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<RestoreResult> {
  const { manifest, entries } = await readManifest(zip);
  const before = await store.snapshot();
  const here: Snapshot = { files: [...before.files], folders: [...before.folders] };
  const wasEmpty = before.files.length === 0;

  // Folders, parents first. One with the same name in the same place is reused.
  const folderIds = new Map<string, string>();
  const byId = new Map(manifest.folders.map((f) => [f.id, f]));
  const newFolders: Folder[] = [];
  const place = (id: string | null, depth = 0): string | null => {
    if (id === null || depth > 64) return null;
    const done = folderIds.get(id);
    if (done) return done;
    const f = byId.get(id);
    if (!f) return null;
    if (here.folders.some((x) => x.id === id)) {
      folderIds.set(id, id);
      return id;
    }
    const parentId = place(f.parentId, depth + 1);
    const name = sanitizeName(f.name);
    const twin = f.trashedAt === null ? here.folders.find((x) => x.parentId === parentId && x.trashedAt === null && x.name.toLowerCase() === name.toLowerCase()) : undefined;
    if (twin) {
      folderIds.set(id, twin.id);
      return twin.id;
    }
    const made: Folder = { ...f, name, parentId };
    newFolders.push(made);
    here.folders.push(made);
    folderIds.set(id, id);
    return id;
  };
  for (const f of manifest.folders) place(f.id);
  if (newFolders.length) await store.putFolders(newFolders);

  const marks = new Map(manifest.annotations.map((a) => [a.fileId, a]));
  const newIds = new Map<string, string>();
  const result: RestoreResult = { added: 0, same: 0, copies: 0, failed: [], planner: { tasks: [], templates: [], doodles: [] }, settings: {}, backedUpAt: manifest.createdAt };

  for (const [i, { path, record }] of manifest.files.entries()) {
    options.signal?.throwIfAborted();
    options.onProgress?.(i, manifest.files.length);
    const current = here.files.find((f) => f.id === record.id);
    if (current && current.size === record.size && (current.sha256 && record.sha256 ? current.sha256 === record.sha256 : current.modifiedAt === record.modifiedAt)) {
      result.same++;
      continue;
    }
    try {
      const entry = entries.get(path);
      if (!entry) throw new BackupError("It isn't in the backup.");
      const data = await stored(zip, entry);
      const sha256 = data.size <= HASH_LIMIT_BYTES ? await sha256Hex(new Uint8Array(await data.arrayBuffer())) : null;
      const folderId = place(record.folderId);
      const names = here.files.filter((f) => f.folderId === folderId && f.trashedAt === null).map((f) => f.name).concat(here.folders.filter((f) => f.parentId === folderId && f.trashedAt === null).map((f) => f.name));
      const name = sanitizeName(record.name);
      const next: FileRecord = {
        ...record,
        id: current ? crypto.randomUUID() : record.id,
        name: current ? copyName(name, names) : record.trashedAt === null ? uniqueName(name, names) : name,
        folderId,
        size: data.size,
        sha256,
        storage: store.bytes.kind,
      };
      // Our own copy of the bytes, so the library never depends on the ZIP staying where it is.
      await store.addFile(next, new Blob([await data.arrayBuffer()], { type: record.mime }));
      here.files.push(next);
      newIds.set(record.id, next.id);
      const set = marks.get(record.id);
      if (set) await store.putAnnotations({ ...set, fileId: next.id });
      if (current) result.copies++;
      else result.added++;
    } catch (e) {
      if (options.signal?.aborted) throw e;
      result.failed.push(record.name);
    }
  }
  options.onProgress?.(manifest.files.length, manifest.files.length);

  result.planner = { ...manifest.planner, tasks: manifest.planner.tasks.map((t) => ({ ...t, fileIds: t.fileIds.map((id) => newIds.get(id) ?? id) })) };
  if (wasEmpty) for (const k of BACKUP_SETTINGS) if (typeof manifest.settings[k] === "string") result.settings[k] = manifest.settings[k];
  return result;
}

// ---- How the library is doing ---------------------------------------------------------------

export interface LastBackup {
  at: number;
  files: number;
  bytes: number;
}

export type BackupHealth = { state: "empty" } | { state: "never"; files: number } | { state: "stale"; files: number; days: number } | { state: "good"; changed: number };

const DAY = 24 * 60 * 60 * 1000;
/** A backup is worth repeating once this many files have changed, or any have and this long has passed. */
export const STALE_FILES = 20;
export const STALE_DAYS = 14;

export function backupHealth(s: Snapshot, last: LastBackup | null, now: number): BackupHealth {
  const live = s.files.filter((f) => f.trashedAt === null);
  if (!live.length) return { state: "empty" };
  if (!last) return { state: "never", files: live.length };
  const changed = live.filter((f) => f.modifiedAt > last.at || f.createdAt > last.at).length;
  const days = Math.floor((now - last.at) / DAY);
  if (changed >= STALE_FILES || (changed > 0 && days >= STALE_DAYS)) return { state: "stale", files: changed, days };
  return { state: "good", changed };
}
