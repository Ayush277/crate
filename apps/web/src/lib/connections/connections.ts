import { openDB, type IDBPDatabase } from "idb";
import { invoke } from "@tauri-apps/api/core";
import { commandError, onDesktop } from "@/lib/desktop/native";

/**
 * Connected folders: a folder elsewhere on this computer (a cloud provider's synced folder, an
 * external drive, any folder) that Crate can browse and copy files from. Read-only: Crate never
 * writes, moves or deletes anything in a connected folder.
 *
 * Browsers: the File System Access API (Chrome, Edge and other Chromium browsers on desktop),
 * with the folder handle kept in IndexedDB. Access must be allowed again by a click after the
 * browser restarts. Mac app: Rust commands that address files by connection id and path segments.
 */

export interface Connection {
  id: string;
  name: string;
  /** Kind of place, e.g. "Google Drive folder". Never a path. */
  source: string;
  addedAt: number;
}

export interface Entry {
  name: string;
  kind: "file" | "folder";
  size: number;
  modifiedAt: number;
}

export interface Listing {
  entries: Entry[];
  truncated: boolean;
}

/** ready: can be read. allow: needs a click to allow access again. missing: moved, renamed or unplugged. */
export type Status = "ready" | "allow" | "missing";

export class ConnectionError extends Error {
  constructor(
    message: string,
    readonly status: Status = "ready",
  ) {
    super(message);
  }
}

export interface ConnectionsBackend {
  /** Null when connecting works here; otherwise why it doesn't. */
  unsupported: string | null;
  list(): Promise<Connection[]>;
  /** Asks the person to choose a folder. Null if they cancelled. */
  add(): Promise<Connection | null>;
  remove(id: string): Promise<void>;
  status(id: string): Promise<Status>;
  /** Asks again for access. Must be called from a click. */
  allow(id: string): Promise<Status>;
  listDir(id: string, path: string[]): Promise<Listing>;
  readFile(id: string, path: string[]): Promise<Blob>;
  /** Shows the folder in Finder (Mac app only). */
  reveal?: (id: string) => Promise<void>;
}

const MAX_ENTRIES = 5000;

/* ---------- browsers ---------- */

type Permission = "granted" | "prompt" | "denied";
interface DirHandle {
  kind: "directory";
  name: string;
  entries(): AsyncIterableIterator<[string, DirHandle | FileHandle]>;
  getDirectoryHandle(name: string): Promise<DirHandle>;
  getFileHandle(name: string): Promise<FileHandle>;
  queryPermission(o: { mode: "read" }): Promise<Permission>;
  requestPermission(o: { mode: "read" }): Promise<Permission>;
  isSameEntry(other: DirHandle): Promise<boolean>;
}
interface FileHandle {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
}
type Picker = (o: { id?: string; mode?: "read" }) => Promise<DirHandle>;

interface Stored extends Connection {
  handle: DirHandle;
}

let db: Promise<IDBPDatabase> | null = null;
const database = () => (db ??= openDB("crate-connections", 1, { upgrade: (d) => void d.createObjectStore("folders", { keyPath: "id" }) }));
const strip = ({ handle: _h, ...c }: Stored): Connection => c;

function explain(e: unknown): ConnectionError {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotFoundError") return new ConnectionError("This folder can't be found. It may have been moved, renamed, or its drive disconnected.", "missing");
  if (name === "NotAllowedError" || name === "SecurityError") return new ConnectionError("Crate needs your permission to read this folder again.", "allow");
  if (name === "TypeMismatchError") return new ConnectionError("That isn't a folder any more.", "missing");
  return new ConnectionError(`Couldn't read the folder: ${e instanceof Error ? e.message : "unknown error"}.`);
}

async function handleOf(id: string): Promise<DirHandle> {
  const s = (await (await database()).get("folders", id)) as Stored | undefined;
  if (!s) throw new ConnectionError("That connected folder was removed.", "missing");
  return s.handle;
}

async function walk(root: DirHandle, path: string[]): Promise<DirHandle> {
  let dir = root;
  for (const seg of path) dir = await dir.getDirectoryHandle(seg);
  return dir;
}

const browser: ConnectionsBackend = {
  unsupported:
    typeof window !== "undefined" && "showDirectoryPicker" in window
      ? null
      : "This browser can't connect folders. Chrome and Edge on a computer can, and so can the Crate app for Mac. You can still add files from any folder with Add files.",
  async list() {
    return ((await (await database()).getAll("folders")) as Stored[]).sort((a, b) => a.addedAt - b.addedAt).map(strip);
  },
  async add() {
    let handle: DirHandle;
    try {
      handle = await (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ id: "crate-connect", mode: "read" });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return null;
      throw explain(e);
    }
    const d = await database();
    for (const s of (await d.getAll("folders")) as Stored[]) if (await s.handle.isSameEntry(handle).catch(() => false)) return strip(s);
    const record: Stored = { id: crypto.randomUUID(), name: handle.name, source: "Folder on this computer", addedAt: Date.now(), handle };
    await d.put("folders", record);
    return strip(record);
  },
  async remove(id) {
    await (await database()).delete("folders", id);
  },
  async status(id) {
    try {
      const h = await handleOf(id);
      const p = await h.queryPermission({ mode: "read" });
      if (p !== "granted") return "allow";
      await h.entries().next();
      return "ready";
    } catch (e) {
      return explain(e).status;
    }
  },
  async allow(id) {
    try {
      const h = await handleOf(id);
      if ((await h.requestPermission({ mode: "read" })) !== "granted") return "allow";
    } catch (e) {
      return explain(e).status;
    }
    return this.status(id);
  },
  async listDir(id, path) {
    try {
      const dir = await walk(await handleOf(id), path);
      const entries: Entry[] = [];
      let truncated = false;
      for await (const [name, h] of dir.entries()) {
        if (name.startsWith(".")) continue;
        if (entries.length === MAX_ENTRIES) {
          truncated = true;
          break;
        }
        if (h.kind === "directory") entries.push({ name, kind: "folder", size: 0, modifiedAt: 0 });
        else {
          const f = await h.getFile().catch(() => null);
          entries.push({ name, kind: "file", size: f?.size ?? 0, modifiedAt: f?.lastModified ?? 0 });
        }
      }
      entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) : a.kind === "folder" ? -1 : 1));
      return { entries, truncated };
    } catch (e) {
      throw e instanceof ConnectionError ? e : explain(e);
    }
  },
  async readFile(id, path) {
    try {
      const dir = await walk(await handleOf(id), path.slice(0, -1));
      return await (await dir.getFileHandle(path.at(-1)!)).getFile();
    } catch (e) {
      throw e instanceof ConnectionError ? e : explain(e);
    }
  },
};

/* ---------- Mac app ---------- */

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    const err = commandError(e);
    const missing = /can't be found|isn't there|removed/.test(err.message);
    throw new ConnectionError(err.message, missing ? "missing" : "ready");
  }
}

const desktop: ConnectionsBackend = {
  unsupported: null,
  list: () => call<Connection[]>("conn_list"),
  add: () => call<Connection | null>("conn_add", { id: crypto.randomUUID(), now: Date.now() }),
  remove: (id) => call<void>("conn_remove", { id }),
  async status(id) {
    try {
      await call("conn_list_dir", { id, path: [] });
      return "ready";
    } catch (e) {
      return e instanceof ConnectionError && e.status === "missing" ? "missing" : "ready";
    }
  },
  allow(id) {
    return this.status(id);
  },
  listDir: (id, path) => call<Listing>("conn_list_dir", { id, path }),
  readFile: async (id, path) => new Blob([await call<ArrayBuffer>("conn_read_file", { id, path })]),
  reveal: (id) => call<void>("conn_reveal", { id }),
};

export function connectionsBackend(): ConnectionsBackend {
  return onDesktop() ? desktop : browser;
}

/** Address of a place inside a connected folder. Path segments never contain "/". */
export const connectedHref = (id?: string, path: string[] = []) =>
  id ? `/app/connected/?c=${encodeURIComponent(id)}${path.length ? `&p=${encodeURIComponent(path.join("/"))}` : ""}` : "/app/connected/";
