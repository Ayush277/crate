import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type * as Sqlite from "node:sqlite";
import { fileRecordSchema, folderSchema, sha256Hex, type FileRecord, type Folder } from "@crate/file-core";
import { suggestionName, type Suggestion } from "@/lib/ai/suggestion";
import { readForAi, type Reading } from "@/lib/ai/reading";
import { extractable, extractText } from "@/lib/search/extract";

/**
 * The Mac app's library, read from outside it. Only one thing is ever written: a suggestion, as a new
 * file in "Crate data". No record or file of the person's is changed from here.
 */
const PLACE = join(homedir(), "Library", "Application Support", "io.github.ayush277.crate", "library");
const DATA = "Crate data";
/** Newest layout this tool knows (store.rs). */
const KNOWN = 4;

export const PRIVATE_TAG = "private";

export class Library {
  readonly root: string;
  constructor(root = process.env.CRATE_LIBRARY || PLACE) {
    this.root = root;
    if (!existsSync(join(root, "library.sqlite3"))) throw new Error("Crate's files weren't found on this Mac. This works with the Crate Mac app: open it once, add a file, and try again.");
  }

  private open(write = false): Sqlite.DatabaseSync {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof Sqlite | undefined;
    if (!sqlite) throw new Error(`Crate needs Node 22.13 or newer. This is ${process.version}.`);
    const db = new sqlite.DatabaseSync(join(this.root, "library.sqlite3"), { readOnly: !write });
    db.exec("PRAGMA busy_timeout = 4000");
    const v = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    if (v > KNOWN) {
      db.close();
      throw new Error("Crate on this Mac is newer than this tool. Get the tool again from Settings, Claude Code and Codex.");
    }
    return db;
  }
  private records(): { files: FileRecord[]; folders: Folder[] } {
    const db = this.open();
    try {
      const all = <T>(table: string, ok: (x: unknown) => T | null): T[] =>
        (db.prepare(`SELECT record FROM ${table}`).all() as { record: string }[]).flatMap(({ record }) => {
          try {
            return ok(JSON.parse(record)) ?? [];
          } catch {
            return [];
          }
        });
      return { files: all("files", (x) => fileRecordSchema.safeParse(x).data ?? null), folders: all("folders", (x) => folderSchema.safeParse(x).data ?? null) };
    } finally {
      db.close();
    }
  }

  /** Files another app may see: not in the Trash, not archived, not locked, and not tagged "private". A folder's own state counts too. */
  list(): { file: FileRecord; folder: string }[] {
    const { files, folders } = this.records();
    const by = new Map(folders.map((f) => [f.id, f]));
    const path = (id: string | null): string | null => {
      const out: string[] = [];
      for (let at = id; at; ) {
        const f = by.get(at);
        if (!f || f.trashedAt !== null || f.archivedAt || out.length > 50) return null;
        out.unshift(f.name);
        at = f.parentId;
      }
      return out.join("/");
    };
    return files
      .flatMap((file) => {
        const folder = path(file.folderId);
        return folder === null || file.trashedAt !== null || file.archivedAt || file.formatId === "cratelock" || file.tags?.some((t) => t.toLowerCase() === PRIVATE_TAG) ? [] : [{ file, folder }];
      })
      .sort((a, b) => b.file.modifiedAt - a.file.modifiedAt);
  }

  /** By id, or by name when only one file has it. */
  find(which: string): { file: FileRecord; folder: string } {
    const all = this.list();
    const id = all.find((x) => x.file.id === which);
    if (id) return id;
    const want = which.trim().toLowerCase();
    const named = all.filter((x) => x.file.name.toLowerCase() === want || `${x.folder}/${x.file.name}`.toLowerCase() === want);
    if (named.length === 1) return named[0]!;
    if (named.length) throw new Error(`${named.length} files are called “${which}”. Use one of these ids: ${named.map((x) => `${x.file.id} (${x.folder || "Files"})`).join(", ")}.`);
    throw new Error(`Crate has no file called “${which}” that other apps may see. Search for it first.`);
  }

  blob(file: FileRecord): Blob {
    if (!/^[\w-]{1,64}$/.test(file.id)) throw new Error("That file's id isn't valid.");
    try {
      return new Blob([readFileSync(join(this.root, "files", file.id))], { type: file.mime });
    } catch {
      throw new Error(`The contents of “${file.name}” aren't on this Mac.`);
    }
  }

  private texts = new Map<string, string[]>();
  /** Text of a page, sheet or slide at a time. Scans and photos have none here: Crate itself reads those. */
  async pages(file: FileRecord): Promise<string[]> {
    const key = `${file.id}:${file.modifiedAt}`;
    const had = this.texts.get(key);
    if (had) return had;
    const pages = extractable(file) === "text" ? (await extractText(file, this.blob(file), { ocr: false })).pages : [];
    this.texts.set(key, pages);
    return pages;
  }
  reading(file: FileRecord): Promise<Reading> {
    return readForAi(file, new Blob([this.blob(file)], { type: file.mime.startsWith("image/") ? "" : file.mime }), () => this.pages(file));
  }

  /** Leaves a suggestion for the person. The contents go first, so a record never points at nothing. */
  async suggest(s: Suggestion): Promise<string> {
    const { folders } = this.records();
    const now = Date.now();
    const there = folders.find((f) => f.parentId === null && f.trashedAt === null && f.archivedAt && f.name.startsWith(DATA));
    const folder: Folder = there ?? { id: randomUUID(), name: folders.some((f) => f.parentId === null && f.name === DATA) ? `${DATA} (2)` : DATA, parentId: null, createdAt: now, trashedAt: null, archivedAt: now };
    const id = randomUUID();
    const data = Buffer.from(`${JSON.stringify(s, null, 1)}\n`);
    const record: FileRecord = { id, name: suggestionName(id), formatId: "json", mime: "application/json", size: data.length, sha256: await sha256Hex(new Uint8Array(data)), folderId: folder.id, createdAt: now, modifiedAt: now, originalModifiedAt: null, openedAt: null, starred: false, trashedAt: null, storage: "disk", origin: "crate" };
    const path = join(this.root, "files", id);
    writeFileSync(`${path}.tmp`, data, { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
    const db = this.open(true);
    try {
      db.exec("BEGIN IMMEDIATE");
      if (!there) db.prepare("INSERT INTO folders VALUES (?, ?)").run(folder.id, JSON.stringify(folder));
      db.prepare("INSERT INTO files VALUES (?, ?)").run(id, JSON.stringify(record));
      db.exec("COMMIT");
    } catch (e) {
      rmSync(path, { force: true });
      throw new Error("Crate is busy saving something. Try again in a moment.", { cause: e });
    } finally {
      db.close();
    }
    return id;
  }
}
