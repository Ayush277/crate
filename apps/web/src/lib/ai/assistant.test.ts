import { describe, expect, it } from "vitest";
import type { FileRecord } from "@crate/file-core";
import type { BookModel } from "@/lib/sheets/book";
import { bitsOf, numbersToCheck, splitReply } from "./assistant";
import { diffWords } from "./blocks";
import { pointAt, strangeNumbers, type Reading } from "./reading";
import { changeSheet } from "./sheet-changes";

const file = (name: string) => ({ id: name, name }) as unknown as FileRecord;
const lease: Reading = {
  file: file("lease.pdf"),
  kind: "lines",
  lines: ["Rent agreement", "The rent is Rs 18,500 a month.", "If the rent is late by more than 7 days, a late fee of Rs 200 is due.", "It lasts 11 months."].map((text, i) => ({ n: i + 1, text, page: i < 3 ? 1 : 2 })),
};
const cell = (v: string | number, f?: string) => ({ v, ...(f ? { f } : {}) });
const book: BookModel = { source: "xlsx", sheets: [{ name: "Sales", merges: 0, rows: [[cell("Shop"), cell("Amount")], [cell("Tea"), cell(100)], [cell("Milk"), cell(250)], [cell("Total"), cell(100, "SUM(B2:B2)")]] }] };
const sheet: Reading = { file: file("sales.xlsx"), kind: "sheet", lines: [], book };

describe("answers with proof", () => {
  it("turns markers into places and sums", () => {
    const bits = bitsOf("The rent is Rs 18,500 [1:2]. Together {{2:=SUM(B2:B3)}}.", [lease, sheet]);
    expect(bits.find((b) => b.kind === "ref")).toMatchObject({ at: { file: 0, spot: { page: 1, text: "The rent is Rs 18,500 a month." } } });
    expect(bits.find((b) => b.kind === "sum")).toMatchObject({ value: "350", file: 1 });
  });

  it("moves a source that points one line off, and marks one that proves nothing", () => {
    const moved = bitsOf("A late fee starts after 7 days [1:4].", [lease]).find((b) => b.kind === "ref");
    expect(moved).toMatchObject({ at: { spot: { page: 1, text: lease.lines[2]!.text } } });
    const weak = bitsOf("The deposit is Rs 55,500 [1:1].", [lease]).find((b) => b.kind === "ref");
    expect(weak).toMatchObject({ at: { weak: true } });
  });

  it("leaves out a pointer to a line that isn't there", () => {
    expect(bitsOf("Pets are allowed [1:99].", [lease]).some((b) => b.kind === "ref")).toBe(false);
    expect(pointAt("1:B2", [sheet])).toMatchObject({ spot: { cell: "B2", sheet: "Sales" } });
  });

  it("marks numbers that are in none of the files, also when they're part of a longer one", () => {
    expect([...strangeNumbers("Rs 500 is missing from 18,500", "The rent is 18500")]).toEqual(["500"]);
    expect([...numbersToCheck("It is 18,500, or 9,999.", "", [lease])]).toEqual(["9,999"]);
  });

  it("keeps a block of changes out of the words", () => {
    const r = splitReply('I\'ll fix it.\n```changes\n{"file":1,"changes":[]}\n```');
    expect(r.words.trim()).toBe("I'll fix it.");
    expect(r.raw).toContain('"changes"');
  });

  it("shows which words changed", () => {
    expect(diffWords("it was payed", "it was paid").map((d) => d.kind)).toEqual(["same", "out", "in"]);
  });
});

describe("changes to a sheet", () => {
  it("sets a formula and works it out", () => {
    const { book: next, shown } = changeSheet(book, { do: "set", cell: "Sales!B4", to: "=SUM(B2:B3)" });
    expect(next.sheets[0]!.rows[3]![1]).toMatchObject({ v: 350, f: "SUM(B2:B3)" });
    expect(shown.before).toBe("100");
    expect(book.sheets[0]!.rows[3]![1]!.v).toBe(100);
  });
  it("refuses a sheet that isn't there", () => {
    const two: BookModel = { ...book, sheets: [...book.sheets, { name: "Costs", merges: 0, rows: [] }] };
    expect(() => changeSheet(two, { do: "set", cell: "Nope!A1", to: "5" })).toThrow();
    // With one sheet there's only one it can mean.
    expect(changeSheet(book, { do: "set", cell: "Nope!A1", to: "5" }).shown.spot).toMatchObject({ sheet: "Sales" });
  });
});
