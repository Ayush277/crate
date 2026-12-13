import { describe, expect, it } from "vitest";
import type { BookModel } from "@/lib/sheets/book";
import { diffBooks, diffRows, diffSeq, summarize } from "./diff";

describe("comparing versions", () => {
  it("finds added and removed lines", () => {
    expect(diffSeq(["a", "b", "c"], ["a", "x", "c", "d"])).toEqual([
      { t: "same", text: "a" },
      { t: "del", text: "b" },
      { t: "add", text: "x" },
      { t: "same", text: "c" },
      { t: "add", text: "d" },
    ]);
  });

  it("shows a reworded paragraph as one change with the words that differ", () => {
    const rows = diffRows(["Title", "The cat sat."], ["Title", "The dog sat.", "New line"]);
    expect(summarize(rows)).toEqual({ added: 1, removed: 0, changed: 1 });
    const change = rows[1]!;
    expect(change.t === "change" && change.words.filter((w) => w.t !== "same").map((w) => `${w.t}:${w.text}`)).toEqual(["del:cat", "add:dog"]);
  });

  it("lists changed cells, formulas and sheets", () => {
    const a: BookModel = { source: "xlsx", sheets: [{ name: "Sheet1", merges: 0, rows: [[{ v: 1 }, { v: 2 }]] }, { name: "Old", merges: 0, rows: [] }] };
    const b: BookModel = { source: "xlsx", sheets: [{ name: "Sheet1", merges: 0, rows: [[{ v: 1 }, { v: 3, f: "A1+2" }], [null, { v: "x" }]] }, { name: "New", merges: 0, rows: [] }] };
    expect(diffBooks(a, b)).toEqual({
      changes: [
        { sheet: "Sheet1", ref: "B1", before: "2", after: "=A1+2 → 3" },
        { sheet: "Sheet1", ref: "B2", before: "", after: "x" },
      ],
      total: 2,
      sheetsAdded: ["New"],
      sheetsRemoved: ["Old"],
    });
  });
});
