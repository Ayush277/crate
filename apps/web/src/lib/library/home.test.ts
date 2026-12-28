import type { FileRecord, Folder } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import { familyCounts, homeFiles, homeFolders, isNew, sortHome } from "./home";
import type { Snapshot } from "./store";

const DAY = 24 * 3600 * 1000;
const file = (id: string, more: Partial<FileRecord> = {}): FileRecord => ({ id, name: `${id}.pdf`, formatId: "pdf", size: 10, folderId: null, createdAt: 100, modifiedAt: 100, openedAt: null, trashedAt: null, starred: false, ...more }) as FileRecord;
const folder = (id: string, more: Partial<Folder> = {}): Folder => ({ id, name: id, parentId: null, createdAt: 1, trashedAt: null, ...more }) as Folder;
const snap = (files: FileRecord[], folders: Folder[] = []): Snapshot => ({ files, folders }) as Snapshot;
const ids = (files: FileRecord[]) => files.map((f) => f.id).join(" ");

describe("Home", () => {
  it("a file just added is recent before it's opened", () => {
    const s = snap([file("old", { openedAt: 500 }), file("added", { createdAt: 900 }), file("opened", { openedAt: 700 })]);
    expect(ids(homeFiles(s, "recent"))).toEqual("added opened old");
  });

  it("each tab holds its own files, and none that are in the Trash or archived", () => {
    const s = snap([file("a", { starred: true }), file("b", { modifiedAt: 5000 }), file("c", { trashedAt: 1, starred: true }), file("d", { archivedAt: 1 })]);
    expect(ids(homeFiles(s, "starred"))).toEqual("a");
    expect(ids(homeFiles(s, "edited"))).toEqual("b");
    expect(homeFiles(s, "all").length).toEqual(2);
  });

  it("Recent stops at 24, All files doesn't", () => {
    const s = snap(Array.from({ length: 40 }, (_, i) => file(`f${i}`, { createdAt: i })));
    expect(homeFiles(s, "recent").length).toEqual(24);
    expect(homeFiles(s, "all").length).toEqual(40);
  });

  it("orders, with what was added just now in front", () => {
    const files = [file("b", { size: 3 }), file("a", { size: 1 }), file("c", { size: 2 })];
    expect(ids(sortHome(files, "name", "all"))).toEqual("a b c");
    expect(ids(sortHome(files, "nameDesc", "all"))).toEqual("c b a");
    expect(ids(sortHome(files, "largest", "all"))).toEqual("b c a");
    expect(ids(sortHome(files, "smallest", "all"))).toEqual("a c b");
    expect(ids(sortHome(files, "name", "all", new Set(["c"])))).toEqual("c a b");
  });

  it("New is for a week, or until it's opened", () => {
    expect(isNew(file("a", { createdAt: 0 }), DAY)).toEqual(true);
    expect(isNew(file("a", { createdAt: 0 }), 8 * DAY)).toEqual(false);
    expect(isNew(file("a", { createdAt: 0, openedAt: 5 }), DAY)).toEqual(false);
  });

  it("counts files by type", () => {
    expect([...familyCounts([file("a"), file("b"), file("c", { formatId: "xlsx" })])]).toEqual([["pdf", 2], ["sheet", 1]]);
  });

  it("folders: pinned first, then used last, counting what's in their own folders", () => {
    const s = snap([file("x", { folderId: "deep", openedAt: 900 }), file("y", { folderId: "two", openedAt: 300 })], [folder("one"), folder("two"), folder("three"), folder("deep", { parentId: "three" }), folder("gone", { trashedAt: 1 })]);
    expect(homeFolders(s, ["one"]).map((f) => [f.folder.id, f.files])).toEqual([["one", 0], ["three", 1], ["two", 1]]);
  });
});
