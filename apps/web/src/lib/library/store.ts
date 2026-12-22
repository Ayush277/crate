import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { fileRecordSchema, folderSchema, type AnnotationSet, type FileRecord, type Folder } from "@crate/file-core";

/**
 * Local persistence. Metadata lives in IndexedDB; file bytes live in the Origin Private File
 * System when the browser can write to it from the page, otherwise as Blobs in IndexedDB.
 * Nothing leaves the device.
 */

export const DB_NAME = "crate";
const DB_VERSION = 3;
const OPFS_DIR = "crate-files";

interface CrateDB extends DBSchema {
  files: { key: string; value: FileRecord };
  folders: { key: string; value: Folder };
  /** Older libraries hold `Blob`s; new writes are `StoredBytes`. */
  blobs: { key: string; value: Blob | StoredBytes };
  drafts: { key: string; value: Draft };
  /** PDF annotations, one set per file (kept beside the PDF, never written into it). */
  annotations: { key: string; value: AnnotationSet };
}

/**
 * Unsaved editor state, written as you type and removed once the file itself is saved.
 * If the tab closes or crashes first, the editor offers it back on the next open.
 */
export interface Draft {
  fileId: string;
  kind: "text" | "sheet" | "doc" | "slides";
  data: unknown;
  /** The file's modifiedAt when editing started; tells whether the file changed since. */
  baseModifiedAt: number;
  updatedAt: number;
  /** The tab that wrote it (see tab-presence.ts). Missing in drafts from before Phase 8. */
  tabId?: string;
}

/** The file was saved elsewhere (another tab) after this editor loaded it. */
export class ConflictError extends Error {
  constructor(readonly current: FileRecord) {
    super("This file was changed in another tab or window.");
    this.name = "ConflictError";
  }
}

export interface Snapshot {
  files: FileRecord[];
  folders: Folder[];
}

/**
 * What the app needs from a library: implemented by LibraryStore in the browser and by
 * DesktopStore (SQLite and files on disk) in the Mac app.
 */
export interface LibraryBackend {
  /** Where new files are written. */
  readonly bytes: { readonly kind: FileRecord["storage"] };
  close(): void;
  snapshot(): Promise<Snapshot & { invalid: number }>;
  addFile(record: FileRecord, data: Blob): Promise<void>;
  writeContent(record: FileRecord, data: Blob, baseModifiedAt: number, sha256: string | null): Promise<FileRecord>;
  getDraft(fileId: string): Promise<Draft | null>;
  putDraft(draft: Draft): Promise<void>;
  deleteDraft(fileId: string): Promise<void>;
  /** Raw stored annotations for a file, validated by the caller so bad data is reported, not hidden. */
  getAnnotations(fileId: string): Promise<unknown>;
  putAnnotations(set: AnnotationSet): Promise<void>;
  deleteAnnotations(fileId: string): Promise<void>;
  putFiles(records: FileRecord[]): Promise<void>;
  putFolders(folders: Folder[]): Promise<void>;
  getBytes(record: FileRecord): Promise<Blob | null>;
  deleteForever(files: FileRecord[], folderIds: string[]): Promise<void>;
  eraseAll(): Promise<void>;
}

/** Validates stored records, dropping (and counting) any that fail: reported, never silently "fixed". */
export function validateRecords(rawFiles: unknown[], rawFolders: unknown[]): Snapshot & { invalid: number } {
  let invalid = 0;
  const files: FileRecord[] = [];
  for (const r of rawFiles) {
    const p = fileRecordSchema.safeParse(r);
    if (p.success) files.push(p.data);
    else invalid++;
  }
  const folders: Folder[] = [];
  for (const r of rawFolders) {
    const p = folderSchema.safeParse(r);
    if (p.success) folders.push(p.data);
    else invalid++;
  }
  return { files, folders, invalid };
}

export interface ByteStore {
  kind: FileRecord["storage"];
  put(id: string, data: Blob): Promise<void>;
  get(id: string): Promise<Blob | null>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

/**
 * Bytes kept as an ArrayBuffer rather than a Blob: Safari refuses to store Blobs in IndexedDB in private
 * windows and other ephemeral contexts ("Error preparing Blob/File data to be stored in object store").
 */
interface StoredBytes {
  type: string;
  data: ArrayBuffer;
}

class IdbBytes implements ByteStore {
  readonly kind = "idb" as const;
  constructor(private db: IDBPDatabase<CrateDB>) {}
  async put(id: string, data: Blob) {
    const stored: StoredBytes = { type: data.type, data: await data.arrayBuffer() };
    await this.db.put("blobs", stored, id);
  }
  async get(id: string) {
    const v = await this.db.get("blobs", id);
    if (!v) return null;
    return v instanceof Blob ? v : new Blob([v.data], { type: v.type });
  }
  async delete(id: string) {
    await this.db.delete("blobs", id);
  }
  async clear() {
    await this.db.clear("blobs");
  }
}

class OpfsBytes implements ByteStore {
  readonly kind = "opfs" as const;
  constructor(private dir: FileSystemDirectoryHandle) {}
  async put(id: string, data: Blob) {
    const handle = await this.dir.getFileHandle(id, { create: true });
    const w = await handle.createWritable();
    try {
      await data.stream().pipeTo(w);
    } catch (e) {
      await this.dir.removeEntry(id).catch(() => {});
      throw e;
    }
  }
  async get(id: string) {
    try {
      return await (await this.dir.getFileHandle(id)).getFile();
    } catch {
      return null;
    }
  }
  async delete(id: string) {
    await this.dir.removeEntry(id).catch(() => {});
  }
  async clear() {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OPFS_DIR, { recursive: true }).catch(() => {});
    this.dir = await root.getDirectoryHandle(OPFS_DIR, { create: true });
  }
}

async function opfs(): Promise<OpfsBytes | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
    if (typeof FileSystemFileHandle === "undefined" || !("createWritable" in FileSystemFileHandle.prototype)) return null;
    const root = await navigator.storage.getDirectory();
    return new OpfsBytes(await root.getDirectoryHandle(OPFS_DIR, { create: true }));
  } catch {
    return null;
  }
}

export class LibraryStore implements LibraryBackend {
  private constructor(
    private db: IDBPDatabase<CrateDB>,
    /** Where new files are written. */
    readonly bytes: ByteStore,
    private stores: Record<FileRecord["storage"], ByteStore | null>,
  ) {}

  static async open(options: { name?: string; preferOpfs?: boolean } = {}): Promise<LibraryStore> {
    const db = await openDB<CrateDB>(options.name ?? DB_NAME, DB_VERSION, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore("files", { keyPath: "id" });
          d.createObjectStore("folders", { keyPath: "id" });
          d.createObjectStore("blobs");
        }
        if (oldVersion < 2) d.createObjectStore("drafts", { keyPath: "fileId" });
        if (oldVersion < 3) d.createObjectStore("annotations", { keyPath: "fileId" });
      },
    });
    const idb = new IdbBytes(db);
    const o = options.preferOpfs === false ? null : await opfs();
    return new LibraryStore(db, o ?? idb, { idb, opfs: o, disk: null });
  }

  close() {
    this.db.close();
  }

  /** Reads everything, dropping records that fail validation (reported, never silently "fixed"). */
  async snapshot(): Promise<Snapshot & { invalid: number }> {
    const [rawFiles, rawFolders] = await Promise.all([this.db.getAll("files"), this.db.getAll("folders")]);
    return validateRecords(rawFiles, rawFolders);
  }

  /** Writes bytes first, then the record, so a record never points at missing bytes. */
  async addFile(record: FileRecord, data: Blob): Promise<void> {
    const store = this.stores[record.storage];
    if (!store) throw new Error("Storage for this file is unavailable.");
    await store.put(record.id, data);
    try {
      await this.db.put("files", record);
    } catch (e) {
      await store.delete(record.id);
      throw e;
    }
  }

  /**
   * Replaces a file's contents. Refuses (ConflictError) if the stored record changed since
   * `baseModifiedAt`, so two tabs never silently overwrite each other. Bytes are written first;
   * OPFS commits a write only when it completes, and IndexedDB puts are atomic.
   */
  async writeContent(record: FileRecord, data: Blob, baseModifiedAt: number, sha256: string | null): Promise<FileRecord> {
    const current = await this.db.get("files", record.id);
    if (!current) throw new Error("This file no longer exists.");
    if (current.modifiedAt !== baseModifiedAt) throw new ConflictError(current);
    const store = this.stores[current.storage];
    if (!store) throw new Error("Storage for this file is unavailable.");
    await store.put(current.id, data);
    // The contents are now Crate's own output, so an old "name and contents disagree" warning no longer applies.
    const { detectionWarning: _stale, ...rest } = current;
    const next: FileRecord = { ...rest, size: data.size, sha256, modifiedAt: Math.max(Date.now(), baseModifiedAt + 1) };
    await this.db.put("files", next);
    return next;
  }

  async getDraft(fileId: string): Promise<Draft | null> {
    return (await this.db.get("drafts", fileId)) ?? null;
  }

  async putDraft(draft: Draft): Promise<void> {
    await this.db.put("drafts", draft);
  }

  async deleteDraft(fileId: string): Promise<void> {
    await this.db.delete("drafts", fileId);
  }

  async getAnnotations(fileId: string): Promise<unknown> {
    return (await this.db.get("annotations", fileId)) ?? null;
  }

  async putAnnotations(set: AnnotationSet): Promise<void> {
    await this.db.put("annotations", set);
  }

  async deleteAnnotations(fileId: string): Promise<void> {
    await this.db.delete("annotations", fileId);
  }

  async putFiles(records: FileRecord[]): Promise<void> {
    const tx = this.db.transaction("files", "readwrite");
    await Promise.all([...records.map((r) => tx.store.put(r)), tx.done]);
  }

  async putFolders(folders: Folder[]): Promise<void> {
    const tx = this.db.transaction("folders", "readwrite");
    await Promise.all([...folders.map((f) => tx.store.put(f)), tx.done]);
  }

  async getBytes(record: FileRecord): Promise<Blob | null> {
    return (await this.stores[record.storage]?.get(record.id)) ?? null;
  }

  /** Removes records first, then bytes: an interrupted delete leaves orphaned bytes, never a broken record. */
  async deleteForever(files: FileRecord[], folderIds: string[]): Promise<void> {
    const tx = this.db.transaction(["files", "folders", "drafts", "annotations"], "readwrite");
    await Promise.all([
      ...files.map((f) => tx.objectStore("files").delete(f.id)),
      ...files.map((f) => tx.objectStore("drafts").delete(f.id)),
      ...files.map((f) => tx.objectStore("annotations").delete(f.id)),
      ...folderIds.map((id) => tx.objectStore("folders").delete(id)),
      tx.done,
    ]);
    for (const f of files) await this.stores[f.storage]?.delete(f.id);
  }

  /** Erases every file, folder and byte Crate has stored in this browser. */
  async eraseAll(): Promise<void> {
    const tx = this.db.transaction(["files", "folders", "drafts", "annotations"], "readwrite");
    await Promise.all([tx.objectStore("files").clear(), tx.objectStore("folders").clear(), tx.objectStore("drafts").clear(), tx.objectStore("annotations").clear(), tx.done]);
    await this.stores.idb?.clear();
    await this.stores.opfs?.clear();
  }
}
