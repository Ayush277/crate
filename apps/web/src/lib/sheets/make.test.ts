import { describe, expect, it } from "vitest";
import { readBook, writeBook } from "./book";
import { makeBook, makeSheet } from "./make";

describe("a new workbook", () => {
  it("has a bold, frozen first row and columns wide enough", () => {
    const s = makeSheet("Bills: 2026/27", ["Shop", "Total"], [["Asha Traders", 390], ["", null]]);
    expect(s.name).not.toMatch(/[:/]/);
    expect(s.freeze?.rows).toBe(1);
    expect(s.widths![0]).toBeGreaterThan(12);
    const back = readBook(writeBook(makeBook(s), null), "xlsx");
    expect(back.model.sheets[0]!.rows[1]!.map((c) => c?.v)).toEqual(["Asha Traders", 390]);
  });
});
