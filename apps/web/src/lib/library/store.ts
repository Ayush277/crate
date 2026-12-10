import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { fileRecordSchema, folderSchema, type FileRecord, type Folder } from "@crate/file-core";

/**
 * Local persistence. Metadata lives in IndexedDB; file bytes live in the Origin Private File
 * System when the browser can write to it from the page, otherwise as Blobs in IndexedDB.
 * Nothing leaves the device.
 */

export const DB_NAME = "crate";
const DB_VERSION = 1;
const OPFS_DIR = "crate-files";

interface CrateDB extends DBSchema {
  files: { key: string; value: FileRecord };
  folders: { key: string; value: Folder };
  blobs: { key: string; value: Blob };
}

export interface Snapshot {
  files: FileRecord[];
  folders: Folder[];
}

export interface ByteStore {
  kind: FileRecord["storage"];
  put(id: string, data: Blob): Promise<void>;
  get(id: string): Promise<Blob | null>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

class IdbBytes implements ByteStore {
  readonly kind = "idb" as const;
  constructor(private db: IDBPDatabase<CrateDB>) {}
  async put(id: string, data: Blob) {
    await this.db.put("blobs", data, id);
  }
  async get(id: string) {
    return (await this.db.get("blobs", id)) ?? null;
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

export class LibraryStore {
  private constructor(
    private db: IDBPDatabase<CrateDB>,
    /** Where new files are written. */
    readonly bytes: ByteStore,
    private stores: Record<FileRecord["storage"], ByteStore | null>,
  ) {}

  static async open(options: { name?: string; preferOpfs?: boolean } = {}): Promise<LibraryStore> {
    const db = await openDB<CrateDB>(options.name ?? DB_NAME, DB_VERSION, {
      upgrade(d) {
        d.createObjectStore("files", { keyPath: "id" });
        d.createObjectStore("folders", { keyPath: "id" });
        d.createObjectStore("blobs");
      },
    });
    const idb = new IdbBytes(db);
    const o = options.preferOpfs === false ? null : await opfs();
    return new LibraryStore(db, o ?? idb, { idb, opfs: o });
  }

  close() {
    this.db.close();
  }

  /** Reads everything, dropping records that fail validation (reported, never silently "fixed"). */
  async snapshot(): Promise<Snapshot & { invalid: number }> {
    const [rawFiles, rawFolders] = await Promise.all([this.db.getAll("files"), this.db.getAll("folders")]);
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
    const tx = this.db.transaction(["files", "folders"], "readwrite");
    await Promise.all([
      ...files.map((f) => tx.objectStore("files").delete(f.id)),
      ...folderIds.map((id) => tx.objectStore("folders").delete(id)),
      tx.done,
    ]);
    for (const f of files) await this.stores[f.storage]?.delete(f.id);
  }

  /** Erases every file, folder and byte Crate has stored in this browser. */
  async eraseAll(): Promise<void> {
    const tx = this.db.transaction(["files", "folders"], "readwrite");
    await Promise.all([tx.objectStore("files").clear(), tx.objectStore("folders").clear(), tx.done]);
    await this.stores.idb?.clear();
    await this.stores.opfs?.clear();
  }
}
