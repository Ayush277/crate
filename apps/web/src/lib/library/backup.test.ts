// @vitest-environment node
import "fake-indexeddb/auto";
import type { FileRecord, Folder } from "@crate/file-core";
import { sha256Hex } from "@crate/file-core";
import { unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { listZip, extractEntry } from "@/lib/archive/zip";
import { BACKUP_SETTINGS, backupHealth, makeBackup, restoreBackup, type PlannerData } from "./backup";
import { LibraryStore } from "./store";

const T = Date.UTC(2026, 10, 1);
let n = 0;
let a: LibraryStore;
let b: LibraryStore;
const none: PlannerData = { tasks: [], templates: [], doodles: [] };

beforeEach(async () => {
  a = await LibraryStore.open({ name: `backup-a-${++n}` });
  b = await LibraryStore.open({ name: `backup-b-${n}` });
});

async function add(store: LibraryStore, id: string, name: string, text: string, over: Partial<FileRecord> = {}) {
  const data = new Blob([text], { type: "text/plain" });
  const r: FileRecord = { id, name, formatId: "txt", mime: "text/plain", size: data.size, sha256: await sha256Hex(new Uint8Array(await data.arrayBuffer())), folderId: null, createdAt: T, modifiedAt: T, originalModifiedAt: null, openedAt: null, starred: false, trashedAt: null, storage: "idb", ...over };
  await store.addFile(r, data);
  return r;
}
const folder = (id: string, name: string, parentId: string | null = null, trashedAt: number | null = null): Folder => ({ id, name, parentId, createdAt: T, trashedAt });
const textOf = async (s: LibraryStore, id: string) => (await s.getBytes((await s.snapshot()).files.find((f) => f.id === id)!))!.text();

describe("full backup", () => {
  it("comes back exactly as it was: folders, stars, trash, marks", async () => {
    await a.putFolders([folder("d1", "Work"), folder("d2", "2026", "d1")]);
    await add(a, "f1", "naïve – notes.txt", "hello", { folderId: "d2", starred: true });
    await add(a, "f2", "gone.txt", "bye", { trashedAt: T + 1 });
    await add(a, "f3", "empty.txt", "");
    await a.putAnnotations({ fileId: "f1", sha256: null, annotations: [], updatedAt: T });
    const planner: PlannerData = { ...none, tasks: [{ id: "t1", title: "Read", notes: "", date: null, time: null, minutes: 30, priority: "none", status: "todo", repeat: "none", remindBefore: null, fileIds: ["f1"], doneOn: [], createdAt: T }] };
    const { blob, files, missing } = await makeBackup(a, { planner, settings: { "crate.prefs.v1": "{}" } }, { now: T });
    expect([files, missing]).toEqual([3, []]);

    const r = await restoreBackup(b, blob);
    expect(r).toMatchObject({ added: 3, same: 0, copies: 0, failed: [], settings: { "crate.prefs.v1": "{}" } });
    expect(r.planner.tasks).toEqual(planner.tasks);
    const [before, after] = [await a.snapshot(), await b.snapshot()];
    expect(after.folders).toEqual(before.folders);
    expect(after.files).toEqual(before.files);
    expect(await textOf(b, "f1")).toBe("hello");
    expect(await b.getAnnotations("f1")).toMatchObject({ fileId: "f1" });
  });

  it("is an ordinary ZIP that other tools can open", async () => {
    await a.putFolders([folder("d1", "Work")]);
    await add(a, "f1", "a.txt", "one", { folderId: "d1" });
    await add(a, "f2", "A.txt", "two", { folderId: "d1" });
    const { blob } = await makeBackup(a, { planner: none, settings: {} });
    const out = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(new TextDecoder().decode(out["Files/Work/a.txt"])).toBe("one");
    // Names that differ only in case would overwrite each other on a Mac or Windows disk.
    expect(new TextDecoder().decode(out["Files/Work/A (2).txt"])).toBe("two");
    expect(Object.keys(out)).toContain("READ ME.txt");
    const listing = await listZip(blob);
    expect(await (await extractEntry(blob, listing.entries.find((e) => e.path === "Files/Work/a.txt")!)).text()).toBe("one");
  });

  it("never overwrites: the same file is skipped, a changed one comes back as a copy", async () => {
    await add(a, "f1", "same.txt", "same");
    await add(a, "f2", "plan.txt", "old plan");
    const { blob } = await makeBackup(a, { planner: none, settings: { "crate.prefs.v1": "{}" } });
    await add(b, "f1", "same.txt", "same");
    await add(b, "f2", "plan.txt", "new plan");
    const r = await restoreBackup(b, blob);
    expect(r).toMatchObject({ added: 0, same: 1, copies: 1, failed: [], settings: {} });
    expect(await textOf(b, "f2")).toBe("new plan");
    const copy = (await b.snapshot()).files.find((f) => f.name === "plan copy.txt")!;
    expect(await textOf(b, copy.id)).toBe("old plan");
    // Restoring the same backup into the library it came from changes nothing.
    expect(await restoreBackup(a, blob)).toMatchObject({ added: 0, same: 2, copies: 0 });
  });

  it("puts files into a folder of the same name instead of making a second one", async () => {
    await a.putFolders([folder("d1", "Work")]);
    await add(a, "f1", "a.txt", "one", { folderId: "d1" });
    const { blob } = await makeBackup(a, { planner: none, settings: {} });
    await b.putFolders([folder("mine", "work")]);
    await restoreBackup(b, blob);
    const s = await b.snapshot();
    expect(s.folders).toHaveLength(1);
    expect(s.files[0]!.folderId).toBe("mine");
  });

  it("reports damage instead of adding damaged files, and refuses other ZIPs", async () => {
    await add(a, "f1", "a.txt", "precious words");
    const { blob } = await makeBackup(a, { planner: none, settings: {} });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const at = new TextDecoder("latin1").decode(bytes).indexOf("precious");
    bytes[at] = 0x58;
    const r = await restoreBackup(b, new Blob([bytes]));
    expect(r).toMatchObject({ added: 0, failed: ["a.txt"] });
    expect((await b.snapshot()).files).toHaveLength(0);
    await expect(restoreBackup(b, new Blob([new Uint8Array(40)]))).rejects.toThrow();
    await expect(restoreBackup(b, blob.slice(0, blob.size - 30))).rejects.toThrow();
  });

  it("lists files whose contents are gone", async () => {
    const r = await add(a, "f1", "a.txt", "x");
    const { missing, files } = await makeBackup({ snapshot: () => a.snapshot(), getAnnotations: (id) => a.getAnnotations(id), getBytes: async (f) => (f.id === r.id ? null : a.getBytes(f)) }, { planner: none, settings: {} });
    expect([files, missing]).toEqual([0, ["a.txt"]]);
  });

  it("never carries keys, sign-ins or signatures", () => {
    for (const k of BACKUP_SETTINGS) expect(k).not.toMatch(/key|account|live|signature|sync|guest/i);
  });
});

describe("backup health", () => {
  const f = (modifiedAt: number, trashedAt: number | null = null) => ({ id: String(modifiedAt), createdAt: 0, modifiedAt, trashedAt }) as FileRecord;
  const day = 86_400_000;
  it("asks for a first backup, then again only when enough has changed", () => {
    const last = { at: T, files: 1, bytes: 1 };
    expect(backupHealth({ files: [], folders: [] }, null, T).state).toBe("empty");
    expect(backupHealth({ files: [f(1, T)], folders: [] }, null, T).state).toBe("empty");
    expect(backupHealth({ files: [f(1)], folders: [] }, null, T)).toEqual({ state: "never", files: 1 });
    expect(backupHealth({ files: [f(1)], folders: [] }, last, T + 90 * day)).toEqual({ state: "good", changed: 0 });
    expect(backupHealth({ files: [f(T + 1)], folders: [] }, last, T + 3 * day)).toEqual({ state: "good", changed: 1 });
    expect(backupHealth({ files: [f(T + 1)], folders: [] }, last, T + 15 * day)).toEqual({ state: "stale", files: 1, days: 15 });
    expect(backupHealth({ files: Array.from({ length: 20 }, (_, i) => f(T + 1 + i)), folders: [] }, last, T + day).state).toBe("stale");
  });
});
