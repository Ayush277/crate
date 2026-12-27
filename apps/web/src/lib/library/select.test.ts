import type { FileRecord, Folder } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import type { Item } from "./ops";
import { describePicked, oneKind, pick, pickedNames, touching } from "./select";
import type { Snapshot } from "./store";

const T = 1_700_000_000_000;
const file = (id: string, name: string, formatId: FileRecord["formatId"], folderId: string | null = null, size = 1000) =>
  ({ id, name, formatId, size, folderId, createdAt: T, modifiedAt: T, trashedAt: null }) as unknown as FileRecord;
const folder = (id: string, name: string, parentId: string | null = null) => ({ id, name, parentId, createdAt: T, modifiedAt: T, trashedAt: null }) as unknown as Folder;

const prep = folder("d1", "Interview preparation");
const files = [file("a", "Part 1.pdf", "pdf"), file("b", "Part 2.pdf", "pdf"), file("c", "Budget.xlsx", "xlsx", "d1")];
const items: Item[] = [{ type: "folder", folder: prep }, ...files.map((f) => ({ type: "file" as const, file: f }))];
const s = { files, folders: [prep] } as unknown as Snapshot;
const ids = (x: Set<string>) => [...x].sort();

describe("choosing several at once", () => {
  it("takes all, none, the rest, or one sort of thing", () => {
    expect(ids(pick("all", items, new Set()))).toEqual(["a", "b", "c", "d1"]);
    expect(ids(pick("none", items, new Set(["a"])))).toEqual([]);
    expect(ids(pick("invert", items, new Set(["a", "d1"])))).toEqual(["b", "c"]);
    expect(ids(pick("files", items, new Set()))).toEqual(["a", "b", "c"]);
    expect(ids(pick("folders", items, new Set()))).toEqual(["d1"]);
    expect(ids(pick("kind", items, new Set(["a"])))).toEqual(["a", "b"]);
    expect(ids(pick("kind", items, new Set(["d1"])))).toEqual(["d1"]);
  });

  it("knows when they're all one kind", () => {
    expect(oneKind([items[0]!])).toBe("Folders");
    expect(oneKind([items[1]!, items[2]!])).not.toBeNull();
    expect(oneKind([items[1]!, items[3]!])).toBeNull();
  });
});

describe("the words in the bar", () => {
  it("say what one thing is and where", () => {
    expect(describePicked([items[3]!], s)).toMatch(/in Interview preparation$/);
    expect(describePicked([items[0]!], s)).toBe("Folder · 1 file · in Library");
    expect(describePicked([], s)).toBe("");
  });

  it("count several, and name them", () => {
    expect(describePicked(items, s)).toMatch(/^3 files · 1 folder · /);
    expect(pickedNames(items)).toBe("Interview preparation, Part 1.pdf, Part 2.pdf, Budget.xlsx");
    expect(pickedNames(items, 2)).toBe("Interview preparation, Part 1.pdf and 2 more");
  });
});

describe("drawing a box around files", () => {
  const row = (top: number) => ({ left: 0, right: 500, top, bottom: top + 40 });
  const rows = [["a", row(0)], ["b", row(40)], ["c", row(80)]] as const;

  it("takes everything the box touches, in order, and nothing it only meets at the edge", () => {
    expect(touching({ left: 400, right: 600, top: 30, bottom: 90 }, rows)).toEqual(["a", "b", "c"]);
    expect(touching({ left: 400, right: 600, top: 40, bottom: 80 }, rows)).toEqual(["b"]);
    expect(touching({ left: 510, right: 600, top: 0, bottom: 120 }, rows)).toEqual([]);
  });
});
