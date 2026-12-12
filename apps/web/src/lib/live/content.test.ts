import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { BookModel } from "@/lib/sheets/book";
import { bookFromDoc, marksFromDoc, pdfFromDoc, pushBook, pushMarks, seedBook, seedPdf } from "./content";

const book = (rows: BookModel["sheets"][number]["rows"]): BookModel => ({ source: "xlsx", sheets: [{ name: "Sheet1", rows, merges: 0 }] });

/** Two copies of a room, kept in step the way the relay does. */
function pair() {
  const a = new Y.Doc();
  const b = new Y.Doc();
  a.on("update", (u: Uint8Array) => Y.applyUpdate(b, u));
  b.on("update", (u: Uint8Array) => Y.applyUpdate(a, u));
  return { a, b };
}

describe("live spreadsheets", () => {
  it("round-trips a workbook and sends only changed cells", () => {
    const { a, b } = pair();
    const first = book([[{ v: "Item" }, { v: "Cost" }], [{ v: "Paper" }, { v: 12 }]]);
    seedBook(a, first);
    expect(bookFromDoc(b)).toEqual(first);
    const edited = book([first.sheets[0]!.rows[0]!, [{ v: "Paper" }, { v: 15 }]]);
    let updates = 0;
    a.on("update", () => updates++);
    pushBook(a, first, edited);
    expect(updates).toBe(1);
    expect(bookFromDoc(b)?.sheets[0]?.rows[1]?.[1]).toEqual({ v: 15 });
  });

  it("keeps both people's edits to different cells", () => {
    const { a, b } = pair();
    const one = { v: 1 };
    const two = { v: 2 };
    const start = book([[one, two]]);
    seedBook(a, start);
    // Each editor keeps the cells it didn't touch, as the spreadsheet editor does.
    pushBook(a, start, book([[{ v: 10 }, two]]));
    pushBook(b, start, book([[one, { v: 20 }]]));
    expect(bookFromDoc(a)?.sheets[0]?.rows[0]).toEqual([{ v: 10 }, { v: 20 }]);
  });
});

describe("live PDFs", () => {
  it("carries the file in pieces and the marks in order", () => {
    const { a, b } = pair();
    const bytes = new Uint8Array(600_000).map((_, i) => i % 251);
    seedPdf(a, bytes, [{ id: "x" }, { id: "y" }]);
    expect(pdfFromDoc(b)).toEqual(bytes);
    pushMarks(b, [{ id: "y" }, { id: "z" }]);
    expect(marksFromDoc(a).map((m) => m.id)).toEqual(["y", "z"]);
  });
});
