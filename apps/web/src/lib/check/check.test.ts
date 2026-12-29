import { describe, expect, it } from "vitest";
import { makeBook, makeSheet } from "@/lib/sheets/make";
import { changeWords, compareBooks, compareLines, lineUp } from "./compare";
import { aadhaarOk, gstinOk, ifscOk, panOk } from "./ids";
import { checkLines, distance } from "./lines";
import { wordsToNumber } from "./number-words";
import { checkBook } from "./sheet";

const lines = (t: string) => t.split("\n").map((text, i) => ({ n: i + 1, text }));
const titles = (t: string) => checkLines(lines(t), "2026-12-29").map((f) => f.title);

describe("ID numbers", () => {
  it("checks the letter or digit at the end", () => {
    expect(gstinOk("27AAPFU0939F1ZV")).toBe(true);
    expect(gstinOk("27AAPFU0939F1ZX")).toBe(false);
    expect(panOk("AAPFU0939F")).toBe(true);
    expect(panOk("AAPXU0939F")).toBe(false);
    expect(ifscOk("SBIN0001234")).toBe(true);
    expect(ifscOk("SBINO001234")).toBe(false);
    expect(aadhaarOk("123456789012")).toBe(false);
  });
});

describe("numbers in words", () => {
  it("reads lakhs, crores and hundreds", () => {
    expect(wordsToNumber("one lakh twenty three thousand four hundred")).toBe(123400);
    expect(wordsToNumber("nineteen thousand five hundred")).toBe(19500);
    expect(wordsToNumber("two crore")).toBe(20000000);
    expect(wordsToNumber("rent")).toBeNull();
  });
});

describe("reading a paper before it's sent", () => {
  it("finds what can't be right", () => {
    expect(titles("LED tube 2,500.00\nFan 900.00\nSub total 3,400.00\nGST 18% 612.00\nGrand Total 4,102.00")).toContain("The total doesn't add up");
    expect(titles("Come on 31 February 2027.").length).toBeGreaterThan(0);
  });
  it("stays quiet when it's fine", () => {
    expect(titles("LED tube 2,500.00\nFan 900.00\nSub total 3,400.00\nGST 18% 612.00\nGrand Total 4,012.00")).toEqual([]);
  });
  it("measures how far apart two words are", () => {
    expect(distance("Patil", "Patel")).toBe(1);
  });
});

describe("two versions", () => {
  it("lines up what's the same", () => {
    expect(lineUp(["a", "b", "c", "d", "e"], ["a", "x", "c", "d", "e"])).toEqual([[0, 0], [2, 2], [3, 3], [4, 4]]);
  });
  it("shows changes in one sentence together, however the lines break", () => {
    const got = compareLines(lines("The monthly rent is Rs 18,500, paid before the 5th of each\nmonth."), lines("The monthly rent is Rs 19,500, paid before the 7th of each month."));
    expect(got).toHaveLength(1);
    expect(got[0]!.kind).toBe("amount");
    expect(changeWords(got[0]!)).toMatch(/18,500.*19,500.*5th.*7th/);
  });
  it("tells a new sentence from a changed one", () => {
    const got = compareLines(lines("Late rent costs Rs 100."), lines("Late rent costs Rs 100.\nPets are not allowed after 1 March 2027."));
    expect(got.map((c) => c.kind)).toEqual(["added"]);
    expect(got[0]!.before).toBeUndefined();
  });
  it("names the column and row of a changed cell", () => {
    const a = makeBook(makeSheet("Stock", ["Item", "Qty"], [["Pens", 40], ["Files", 12]]));
    const b = makeBook(makeSheet("Stock", ["Item", "Qty"], [["Pens", 45], ["Files", 12], ["Clips", 3]]));
    const got = compareBooks(a, b);
    expect(got.map((c) => [c.kind, c.label])).toEqual([["amount", "Qty, Pens"], ["added", "New row"]]);
    expect(got[0]!.after).toEqual({ sheet: "Stock", cell: "B2" });
  });
});

describe("checking a sheet", () => {
  it("finds a total that misses a row", () => {
    const book = makeBook(makeSheet("Sales", ["Item", "Amount"], [["A", 10], ["B", 20], ["C", 30], ["D", 40], ["Total", { v: 60, f: "SUM(B2:B4)" }]]));
    expect(checkBook(book).length).toBeGreaterThan(0);
  });
});
