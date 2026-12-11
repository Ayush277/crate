import { describe, expect, it } from "vitest";
import { evaluate, shiftFormula, supported } from "./formula";
import { recalc, insertRow, deleteColumn, parseInput, editText, type Row } from "./book";

const grid: (number | string | boolean | null)[][] = [
  [1, 2, 3],
  [4, "x", 6],
  [null, true, "10"],
];
const get = (r: number, c: number) => grid[r]?.[c] ?? null;
const ev = (f: string) => evaluate(f, get);

describe("formula engine", () => {
  it("does arithmetic with precedence and tidy results", () => {
    expect(ev("1+2*3")).toBe(7);
    expect(ev("(1+2)*3")).toBe(9);
    expect(ev("-2^2")).toBe(4);
    expect(ev("0.1+0.2")).toBe(0.3);
    expect(ev("50%")).toBe(0.5);
    expect(ev('"a"&1&TRUE')).toBe("a1TRUE");
    expect(ev("1/0")).toEqual({ err: "#DIV/0!" });
    expect(ev("B2+1")).toEqual({ err: "#VALUE!" });
  });

  it("reads references and ranges, counting only numbers inside ranges", () => {
    expect(ev("A1+$C$1")).toBe(4);
    expect(ev("SUM(A1:C3)")).toBe(16);
    expect(ev("SUM(A1:C3, \"10\")")).toBe(26);
    expect(ev("AVERAGE(A1:C1)")).toBe(2);
    expect(ev("COUNT(A1:C3)")).toBe(5);
    expect(ev("COUNTA(A1:C3)")).toBe(8);
    expect(ev("MAX(A1:C2)")).toBe(6);
    expect(ev("MIN(A2:C2)")).toBe(4);
  });

  it("runs logical, text and conditional functions", () => {
    expect(ev('IF(A1>0,"yes","no")')).toBe("yes");
    expect(ev("IF(A1>5,1/0,2)")).toBe(2);
    expect(ev("IFERROR(1/0,\"none\")")).toBe("none");
    expect(ev("AND(TRUE, A1=1)")).toBe(true);
    expect(ev('UPPER("abc")&LEN("hello")')).toBe("ABC5");
    expect(ev('MID("spreadsheet",7,5)')).toBe("sheet");
    expect(ev('COUNTIF(A1:C2,">2")')).toBe(3);
    expect(ev('SUMIF(A1:C2,">2")')).toBe(13);
    expect(ev("ROUND(2.345,2)")).toBe(2.35);
    expect(ev("ROUND(-2.5,0)")).toBe(-3);
  });

  it("refuses what it can't calculate", () => {
    expect(supported("SUM(A1:A3)")).toBe(true);
    expect(supported("OFFSET(A1,1,1)")).toBe(false);
    expect(supported("Sheet2!A1+1")).toBe(true);
    expect(supported("'My sheet'!A1:B2")).toBe(true);
    expect(supported("Sheet2!SUM(A1)")).toBe(false);
  });

  it("moves references when rows and columns change", () => {
    expect(shiftFormula("SUM(A1:A5)+B3", "row", 2, 1)).toBe("SUM(A1:A6)+B4");
    expect(shiftFormula("A1+$B$4", "row", 0, 2)).toBe("A3+$B$6");
    expect(shiftFormula("SUM(A1:A5)+A3", "row", 2, -1)).toBe("SUM(A1:A4)+#REF!");
    expect(shiftFormula("C1+B1", "col", 1, -1)).toBe("B1+#REF!");
    expect(shiftFormula('"A1"&A1&Sheet2!A1', "row", 0, 1)).toBe('"A1"&A2&Sheet2!A1');
    expect(shiftFormula("LOG10(A1)", "row", 0, 1)).toBe("LOG10(A2)");
  });
});

describe("recalc", () => {
  it("fills formula results in dependency order and keeps unsupported ones", () => {
    const rows: Row[] = [
      [{ v: 2 }, { v: 3 }, parseInput("=C2*2", null, "xlsx")],
      [null, null, parseInput("=A1+B1", null, "xlsx")],
      [{ v: 99, f: "OFFSET(A1,1,1)" }, { v: null, f: "A3+1" }, { v: null, f: "C3" }],
    ];
    const out = recalc(rows);
    expect(out[0]![2]!.v).toBe(10);
    expect(out[1]![2]!.v).toBe(5);
    expect(out[2]![0]!.v).toBe(99);
    expect(out[2]![1]!.v).toBe(100);
    expect(out[2]![2]!.v).toBe("#CYCLE!");
    expect(editText(out[1]![2]!)).toBe("=A1+B1");
  });

  it("keeps formulas pointing at the same cells after inserts and deletes", () => {
    const rows = recalc([[{ v: 1 }], [{ v: 2 }], [{ v: null, f: "SUM(A1:A2)" }]]);
    const inserted = recalc(insertRow(rows, 1));
    expect(inserted[3]![0]!.f).toBe("SUM(A1:A3)");
    expect(inserted[3]![0]!.v).toBe(3);
    const cols = deleteColumn([[{ v: 1 }, { v: 2 }, { v: null, f: "A1+B1" }]], 0);
    expect(cols[0]![1]!.f).toBe("#REF!+A1");
  });
});
