import { describe, expect, it } from "vitest";
import type { FileRecord, Folder } from "@crate/file-core";
import { findByName, recentFiles, type Found } from "./find";

const file = (id: string, name: string, more: Partial<FileRecord> = {}) =>
  ({ id, name, formatId: "txt", folderId: null, createdAt: 1, modifiedAt: 1, openedAt: null, trashedAt: null, ...more }) as FileRecord;
const folder = (id: string, name: string, more: Partial<Folder> = {}) => ({ id, name, parentId: null, trashedAt: null, ...more }) as Folder;
const ids = (list: Found[]) => list.map((f) => (f.kind === "file" ? f.file.id : f.folder.id));

const snap = {
  files: [
    file("a", "Budget 2026.xlsx", { openedAt: 5 }),
    file("b", "Old budget.xlsx", { openedAt: 9 }),
    file("c", "Résumé.docx", { folderId: "w" }),
    file("d", "Budget draft.xlsx", { trashedAt: 3 }),
    file("e", "Letter.docx", { folderId: "w", openedAt: 2 }),
  ],
  folders: [folder("w", "Work"), folder("x", "Budgets")],
};

describe("finding files by name", () => {
  it("puts names that start with it first and leaves the Trash out", () => {
    expect(ids(findByName(snap, "budget", 9))).toEqual(["a", "x", "b"]);
  });
  it("doesn't mind accents, order or words from the folder", () => {
    expect(ids(findByName(snap, "resume", 9))).toEqual(["c"]);
    expect(ids(findByName(snap, "work letter", 9))).toEqual(["e"]);
    expect(findByName(snap, "nothing", 9)).toEqual([]);
  });
  it("lists the ones used last", () => {
    expect(ids(recentFiles(snap, 2))).toEqual(["b", "a"]);
  });
});
