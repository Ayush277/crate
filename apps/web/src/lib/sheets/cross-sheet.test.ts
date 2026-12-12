import { describe, expect, it } from "vitest";
import { recalcBook, shiftSheetRefs, type BookModel, type Row } from "./book";
import { moveFormula, shiftFormula } from "./formula";

const f = (formula: string) => ({ v: null, f: formula });
const sheet = (name: string, rows: Row[]) => ({ name, rows, merges: 0 });

describe("formulas across sheets", () => {
  it("settles chains across sheets whatever their order", () => {
    // Summary (first tab) reads Totals, which reads Data.
    const book: BookModel = {
      source: "xlsx",
      sheets: [sheet("Summary", [[f("Totals!A1*2")]]), sheet("Totals", [[f("SUM(Data!A1:A3)")]]), sheet("Data", [[{ v: 1 }], [{ v: 2 }], [{ v: 3 }]])],
    };
    const out = recalcBook(book, 2);
    expect(out.sheets[1]!.rows[0]![0]!.v).toBe(6);
    expect(out.sheets[0]!.rows[0]![0]!.v).toBe(12);
  });

  it("reads quoted sheet names and shows #REF! for a missing sheet", () => {
    const book: BookModel = {
      source: "xlsx",
      sheets: [sheet("Main", [[f("'Q3 ''final'''!B2+1"), f("Gone!A1")]]), sheet("Q3 'final'", [[], [null, { v: 41 }]])],
    };
    const row = recalcBook(book, 0).sheets[0]!.rows[0]!;
    expect(row.map((c) => c!.v)).toEqual([42, "#REF!"]);
  });

  it("moves references to another sheet when copied, keeping the sheet name", () => {
    expect(moveFormula("Data!A1+B1", 1, 0)).toBe("Data!A2+B2");
    expect(moveFormula("SUM('My data'!A1:B2)", 0, 1)).toBe("SUM('My data'!B1:C2)");
    expect(moveFormula("Data!$A$1*2", 3, 3)).toBe("Data!$A$1*2");
    expect(moveFormula('"Data!A1"&A1', 1, 0)).toBe('"Data!A1"&A2');
  });

  it("shifts only references to the sheet that changed", () => {
    expect(shiftFormula("A5+Data!A5+Other!A5", "row", 2, 1, { sheet: "Data", plain: false })).toBe("A5+Data!A6+Other!A5");
    expect(shiftFormula("SUM(Data!A1:A9)", "row", 0, -2, { sheet: "data", plain: false })).toBe("SUM(Data!A1:A7)");
    expect(shiftFormula("Data!B3", "row", 2, -1, { sheet: "Data", plain: false })).toBe("#REF!");
    // Without a target, plain references move and other sheets' don't (unchanged behaviour).
    expect(shiftFormula("A5+Data!A5", "row", 2, 1)).toBe("A6+Data!A5");
  });

  it("keeps other sheets pointing at the same cells after rows are inserted", () => {
    const book: BookModel = {
      source: "xlsx",
      sheets: [sheet("Data", [[{ v: 1 }], [{ v: 2 }]]), sheet("Report", [[f("Data!A2*10")]])],
    };
    // Row inserted at the top of Data: its old A2 is now A3.
    const moved = shiftSheetRefs({ ...book, sheets: [sheet("Data", [[], [{ v: 1 }], [{ v: 2 }]]), book.sheets[1]!] }, 0, [{ axis: "row", at: 0, count: 1 }]);
    expect(moved.sheets[1]!.rows[0]![0]!.f).toBe("Data!A3*10");
    expect(recalcBook(moved, 0).sheets[1]!.rows[0]![0]!.v).toBe(20);
  });
});
