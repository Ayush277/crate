// @vitest-environment node
import "fake-indexeddb/auto";
import type { FileRecord, Folder } from "@crate/file-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importFiles } from "./import";
import {
  archiveItems,
  children,
  fileActive,
  folderPath,
  folderMap,
  planDeleteForever,
  planEmptyTrash,
  planArchive,
  planMove,
  planRestore,
  planTrash,
  planUnarchive,
  recentFiles,
  search,
  sortItems,
  starredFiles,
  trashItems,
  type Item,
} from "./ops";
import { LibraryStore, type Snapshot } from "./store";

const T = 1_700_000_000_000;
let seq = 0;
const file = (name: string, over: Partial<FileRecord> = {}): FileRecord => ({
  id: `f${++seq}`,
  name,
  formatId: "txt",
  mime: "text/plain",
  size: 10,
  sha256: null,
  folderId: null,
  createdAt: T,
  modifiedAt: T,
  originalModifiedAt: null,
  openedAt: null,
  starred: false,
  trashedAt: null,
  storage: "idb",
  ...over,
});
const folder = (name: string, over: Partial<Folder> = {}): Folder => ({ id: `d${++seq}`, name, parentId: null, createdAt: T, trashedAt: null, ...over });
const F = (f: FileRecord): Item => ({ type: "file", file: f });
const D = (f: Folder): Item => ({ type: "folder", folder: f });

describe("library queries", () => {
  const a = folder("Alpha");
  const b = folder("Beta", { parentId: a.id });
  const gone = folder("Gone", { trashedAt: T + 5 });
  const s: Snapshot = {
    folders: [a, b, gone],
    files: [
      file("root.txt", { openedAt: T + 3, starred: true }),
      file("in-a.txt", { folderId: a.id, openedAt: T + 9 }),
      file("in-b.csv", { folderId: b.id, size: 99 }),
      file("in-gone.txt", { folderId: gone.id, starred: true, openedAt: T + 20 }),
      file("trashed.txt", { trashedAt: T + 7 }),
    ],
  };

  it("lists live children, folders first, and hides contents of trashed folders", () => {
    expect(children(s, null).map((i) => (i.type === "file" ? i.file.name : i.folder.name))).toEqual(["Alpha", "root.txt"]);
    expect(children(s, gone.id)).toEqual([]);
    expect(children(s, "missing")).toEqual([]);
  });

  it("builds folder paths and survives cycles", () => {
    expect(folderPath(folderMap(s.folders), b.id).map((f) => f.name)).toEqual(["Alpha", "Beta"]);
    const x = folder("X");
    const y = folder("Y", { parentId: x.id });
    x.parentId = y.id;
    expect(folderPath(folderMap([x, y]), y.id)).toHaveLength(2);
  });

  it("searches names across the library, skipping trash", () => {
    expect(search(s, "IN-").map((i) => (i.type === "file" ? i.file.name : ""))).toEqual(["in-a.txt", "in-b.csv"]);
    expect(search(s, "  ")).toEqual([]);
  });

  it("derives recent, starred and trash views", () => {
    expect(recentFiles(s).map((f) => f.name)).toEqual(["in-a.txt", "root.txt"]);
    expect(starredFiles(s).map((f) => f.name)).toEqual(["root.txt"]);
    expect(trashItems(s).map((i) => (i.type === "file" ? i.file.name : i.folder.name))).toEqual(["trashed.txt", "Gone"]);
  });

  it("sorts folders first, with natural name order and a stable tiebreak", () => {
    const items = [F(file("file 10.txt")), F(file("file 2.txt", { size: 500 })), D(folder("zeta"))];
    expect(sortItems(items, { key: "name", dir: "asc" }).map((i) => (i.type === "file" ? i.file.name : i.folder.name))).toEqual(["zeta", "file 2.txt", "file 10.txt"]);
    expect(sortItems(items, { key: "size", dir: "desc" }).map((i) => (i.type === "file" ? i.file.name : i.folder.name))).toEqual(["zeta", "file 2.txt", "file 10.txt"]);
  });
});

describe("change plans", () => {
  it("moves with conflict renames and refuses to nest a folder in itself", () => {
    const dest = folder("Dest");
    const sub = folder("Sub", { parentId: dest.id });
    const existing = file("report.pdf", { folderId: dest.id });
    const moving = file("report.pdf");
    const s: Snapshot = { folders: [dest, sub], files: [existing, moving] };
    const plan = planMove(s, [F(moving)], dest.id, T);
    expect("error" in plan).toBe(false);
    if ("error" in plan) return;
    expect(plan.files[0]).toMatchObject({ name: "report (2).pdf", folderId: dest.id });
    expect(plan.notes[0]).toMatch(/renamed/);
    expect(planMove(s, [D(dest)], sub.id, T)).toEqual({ error: "Can't move “Dest” into itself." });
    expect(planMove(s, [F(existing)], dest.id, T)).toMatchObject({ files: [], folders: [] });
  });

  it("restores to the original folder, or to Library when it is gone, renaming on clash", () => {
    const keep = folder("Keep");
    const t1 = file("a.txt", { folderId: keep.id, trashedAt: T });
    const t2 = file("b.txt", { folderId: "deleted-folder", trashedAt: T });
    const clash = file("b.txt");
    const s: Snapshot = { folders: [keep], files: [t1, t2, clash] };
    const plan = planRestore(s, [F(t1), F(t2)]);
    expect(plan.files[0]).toMatchObject({ folderId: keep.id, trashedAt: null, name: "a.txt" });
    expect(plan.files[1]).toMatchObject({ folderId: null, trashedAt: null, name: "b (2).txt" });
    expect(plan.notes.join(" ")).toMatch(/went back to Library/);
  });

  it("deleting a folder forever takes everything inside it", () => {
    const top = folder("Top", { trashedAt: T });
    const inner = folder("Inner", { parentId: top.id });
    const deep = file("deep.txt", { folderId: inner.id });
    const other = file("other.txt", { trashedAt: T });
    const safe = file("safe.txt");
    const s: Snapshot = { folders: [top, inner], files: [deep, other, safe] };
    const p = planDeleteForever(s, [D(top)]);
    expect(p.files.map((f) => f.name)).toEqual(["deep.txt"]);
    expect(new Set(p.folderIds)).toEqual(new Set([top.id, inner.id]));
    expect(planEmptyTrash(s).files.map((f) => f.name).sort()).toEqual(["deep.txt", "other.txt"]);
    expect(planTrash([F(safe)], T + 1).files[0]!.trashedAt).toBe(T + 1);
  });
});

describe("archive", () => {
  const apply = (s: Snapshot, p: { files: FileRecord[]; folders: Folder[] }): Snapshot => ({
    files: s.files.map((f) => p.files.find((x) => x.id === f.id) ?? f),
    folders: s.folders.map((f) => p.folders.find((x) => x.id === f.id) ?? f),
  });

  it("hides archived files and folder contents from the usual views, without deleting or moving them", () => {
    const old = folder("Old projects");
    const inOld = file("plan.txt", { folderId: old.id, starred: true, openedAt: T });
    const note = file("note.txt", { starred: true, openedAt: T });
    const keep = file("keep.txt", { openedAt: T });
    let s: Snapshot = { files: [inOld, note, keep], folders: [old] };
    s = apply(s, planArchive([D(old), F(note)], T + 5));

    expect(s.files).toHaveLength(3);
    expect(s.files.find((f) => f.id === inOld.id)!.folderId).toBe(old.id);
    expect(children(s, null).map((i) => (i.type === "file" ? i.file.name : i.folder.name))).toEqual(["keep.txt"]);
    expect(search(s, "txt").map((i) => (i.type === "file" ? i.file.name : ""))).toEqual(["keep.txt"]);
    expect(search(s, "Old")).toEqual([]);
    expect(recentFiles(s).map((f) => f.name)).toEqual(["keep.txt"]);
    expect(starredFiles(s)).toEqual([]);
    const fm = folderMap(s.folders);
    expect(fileActive(fm, s.files.find((f) => f.id === inOld.id)!)).toBe(false);
  });

  it("lists top-level archived items, shows everything inside an archived folder, and restores them", () => {
    const old = folder("Old");
    const inOld = file("a.txt", { folderId: old.id });
    const loose = file("b.txt");
    let s: Snapshot = { files: [inOld, loose], folders: [old] };
    s = apply(s, planArchive([D(old)], T + 1));
    s = apply(s, planArchive([F(loose)], T + 2));
    // Newest first; the file inside the archived folder isn't listed separately.
    expect(archiveItems(s).map((i) => (i.type === "file" ? i.file.name : i.folder.name))).toEqual(["b.txt", "Old"]);
    expect(children(s, old.id).map((i) => (i.type === "file" ? i.file.name : ""))).toEqual(["a.txt"]);

    s = apply(s, planUnarchive(archiveItems(s)));
    expect(archiveItems(s)).toEqual([]);
    expect(children(s, null)).toHaveLength(2);
  });

  it("leaves trashed items out of Archived; Trash wins", () => {
    const f = file("gone.txt", { archivedAt: T, trashedAt: T + 1 });
    expect(archiveItems({ files: [f], folders: [] })).toEqual([]);
    expect(trashItems({ files: [f], folders: [] })).toHaveLength(1);
  });

  it("reads records saved before archiving existed", () => {
    const legacy = file("legacy.txt");
    expect("archivedAt" in legacy).toBe(false);
    expect(children({ files: [legacy], folders: [] }, null)).toHaveLength(1);
  });
});

describe("store and import (IndexedDB)", () => {
  let store: LibraryStore;
  let name = "";
  beforeEach(async () => {
    name = `crate-test-${++seq}`;
    store = await LibraryStore.open({ name, preferOpfs: false });
  });
  afterEach(() => store.close());

  const mk = (parts: BlobPart[], fname: string) => new File(parts, fname, { lastModified: T });

  it("imports, detects, hashes and persists files with their bytes", async () => {
    const results = await importFiles(store, { files: [], folders: [] }, [mk(["%PDF-1.7"], "a.pdf"), mk(["hello"], "notes.txt")], {
      folderId: null,
      available: async () => null,
      now: () => T,
    });
    expect(results.map((r) => r.status)).toEqual(["added", "added"]);
    const snap = await store.snapshot();
    expect(snap.files.map((f) => [f.name, f.formatId])).toEqual(expect.arrayContaining([["a.pdf", "pdf"], ["notes.txt", "txt"]]));
    const txt = snap.files.find((f) => f.name === "notes.txt")!;
    expect(txt.sha256).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    expect(txt.originalModifiedAt).toBe(T);
    expect(await (await store.getBytes(txt))!.text()).toBe("hello");
  });

  it("renames duplicates, flags identical contents and lying extensions", async () => {
    const first = await importFiles(store, { files: [], folders: [] }, [mk(["same"], "x.txt")], { folderId: null, available: async () => null });
    const snap = await store.snapshot();
    const r = await importFiles(store, snap, [mk(["same"], "x.txt"), mk([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "doc.pdf")], {
      folderId: null,
      available: async () => null,
    });
    expect(first[0]!.status).toBe("added");
    expect(r[0]).toMatchObject({ status: "added", record: { name: "x (2).txt" } });
    expect(r[0]!.status === "added" && r[0]!.note).toMatch(/Saved as “x \(2\)\.txt”\. Same contents as “x\.txt”\./);
    expect(r[1]).toMatchObject({ status: "added", record: { formatId: "png", detectionWarning: "Named .pdf but contains a PNG image." } });
  });

  it("refuses files that don't fit and honours cancellation", async () => {
    const tooBig = await importFiles(store, { files: [], folders: [] }, [mk(["0123456789"], "big.txt")], { folderId: null, available: async () => 5 });
    expect(tooBig[0]).toMatchObject({ status: "failed" });
    expect(tooBig[0]!.status === "failed" && tooBig[0]!.reason).toMatch(/Not enough browser storage/);
    const ac = new AbortController();
    ac.abort();
    const cancelled = await importFiles(store, { files: [], folders: [] }, [mk(["a"], "a.txt")], { folderId: null, signal: ac.signal, available: async () => null });
    expect(cancelled[0]).toMatchObject({ status: "skipped", reason: "Import was cancelled." });
    expect((await store.snapshot()).files).toHaveLength(0);
  });

  it("deletes records and bytes forever, and erases everything", async () => {
    await importFiles(store, { files: [], folders: [] }, [mk(["a"], "a.txt"), mk(["b"], "b.txt")], { folderId: null, available: async () => null });
    const { files } = await store.snapshot();
    await store.deleteForever([files[0]!], []);
    expect((await store.snapshot()).files).toHaveLength(1);
    expect(await store.getBytes(files[0]!)).toBeNull();
    await store.putFolders([folder("F")]);
    await store.eraseAll();
    const after = await store.snapshot();
    expect(after.files.length + after.folders.length).toBe(0);
    expect(await store.getBytes(files[1]!)).toBeNull();
  });

  it("skips records that fail validation instead of crashing", async () => {
    await store.putFiles([{ ...file("ok.txt") }, { id: "bad" } as unknown as FileRecord]);
    const snap = await store.snapshot();
    expect(snap.files.map((f) => f.name)).toEqual(["ok.txt"]);
    expect(snap.invalid).toBe(1);
  });
});

describe("saving edits", () => {
  let store: LibraryStore;
  beforeEach(async () => {
    store = await LibraryStore.open({ name: `crate-save-${++seq}`, preferOpfs: false });
  });
  afterEach(() => store.close());

  /** Adds a file and returns it: the one that wasn't there before (snapshot order follows random ids). */
  async function one() {
    const before = new Set((await store.snapshot()).files.map((f) => f.id));
    await importFiles(store, { files: [], folders: [] }, [new File(["a,b\n1,2"], "t.csv")], { folderId: null, available: async () => null, now: () => T });
    return (await store.snapshot()).files.find((f) => !before.has(f.id))!;
  }

  it("replaces contents and refuses stale writes", async () => {
    const f = await one();
    const next = await store.writeContent(f, new Blob(["a,b\n3,4"]), f.modifiedAt, null);
    expect(next.size).toBe(7);
    expect(next.modifiedAt).toBeGreaterThan(f.modifiedAt);
    expect(await (await store.getBytes(next))!.text()).toBe("a,b\n3,4");
    await expect(store.writeContent(f, new Blob(["x"]), f.modifiedAt, null)).rejects.toMatchObject({ name: "ConflictError" });
    expect(await (await store.getBytes(next))!.text()).toBe("a,b\n3,4");
  });

  it("keeps drafts until removed, and deleting a file removes its draft", async () => {
    const f = await one();
    await store.putDraft({ fileId: f.id, kind: "sheet", data: [["a"]], baseModifiedAt: f.modifiedAt, updatedAt: 1 });
    expect(await store.getDraft(f.id)).toMatchObject({ data: [["a"]] });
    await store.deleteForever([f], []);
    expect(await store.getDraft(f.id)).toBeNull();
  });

  it("keeps PDF annotations per file; deleting or erasing removes them", async () => {
    const a = await one();
    const b = await one();
    const set = (fileId: string) => ({ fileId, sha256: null, updatedAt: 1, annotations: [{ id: "n", kind: "note" as const, page: 1, colour: "#e5484d", createdAt: 1, at: [1, 2] as [number, number], text: fileId }] });
    await store.putAnnotations(set(a.id));
    await store.putAnnotations(set(b.id));
    expect(await store.getAnnotations(a.id)).toEqual(set(a.id));
    await store.deleteForever([a], []);
    expect(await store.getAnnotations(a.id)).toBeNull();
    expect(await store.getAnnotations(b.id)).toEqual(set(b.id));
    await store.eraseAll();
    expect(await store.getAnnotations(b.id)).toBeNull();
  });
});

describe("version history rules", async () => {
  const { shouldKeep, overflow, VERSION_GAP_MS, MAX_VERSION_BYTES } = await import("./versions");
  it("keeps the first version, then at most one per gap", () => {
    expect(shouldKeep([], 1000, 10)).toBe(true);
    expect(shouldKeep([{ savedAt: 1000 }], 1000 + VERSION_GAP_MS - 1, 10)).toBe(false);
    expect(shouldKeep([{ savedAt: 1000 }], 1000 + VERSION_GAP_MS, 10)).toBe(true);
  });
  it("skips very large files and drops the oldest past the limit", () => {
    expect(shouldKeep([], 0, MAX_VERSION_BYTES + 1)).toBe(false);
    expect(overflow([1, 2, 3, 4], 2)).toEqual([3, 4]);
  });
});
