import { describe, expect, it } from "vitest";
import { evaluate, moveFormula } from "./formula";

// A small price list: name, price, qty, region.
const grid: (number | string | null)[][] = [
  ["apple", 3, 10, "north"],
  ["banana", 1, 40, "south"],
  ["cherry", 7, 5, "north"],
  ["date", 5, 8, "south"],
];
const ev = (f: string) => evaluate(f, (r, c) => grid[r]?.[c] ?? null);

describe("lookups", () => {
  it("VLOOKUP exact and approximate, HLOOKUP, XLOOKUP, INDEX/MATCH", () => {
    expect(ev('VLOOKUP("cherry",A1:C4,2,FALSE)')).toBe(7);
    expect(ev('VLOOKUP("zebra",A1:C4,2,FALSE)')).toEqual({ err: "#N/A" });
    expect(ev("VLOOKUP(4,B1:C4,2)")).toBe(10); // sorted? no: B is 3,1,7,5 — largest ≤ 4 is 3
    expect(ev('HLOOKUP("banana",A2:D3,2,FALSE)')).toBe("cherry");
    expect(ev('XLOOKUP("date",A1:A4,C1:C4)')).toBe(8);
    expect(ev('XLOOKUP("x",A1:A4,C1:C4,"none")')).toBe("none");
    expect(ev('INDEX(A1:D4,MATCH("banana",A1:A4,0),3)')).toBe(40);
    expect(ev("INDEX(B1:B4,3)")).toBe(7);
    expect(ev('MATCH("b*",A1:A4,0)')).toBe(2);
  });
});

describe("conditional maths", () => {
  it("SUMIFS, COUNTIFS, AVERAGEIFS, MAXIFS, SUMPRODUCT", () => {
    expect(ev('SUMIFS(C1:C4,D1:D4,"north")')).toBe(15);
    expect(ev('SUMIFS(C1:C4,D1:D4,"south",B1:B4,">2")')).toBe(8);
    expect(ev('COUNTIFS(D1:D4,"north",C1:C4,">6")')).toBe(1);
    expect(ev('AVERAGEIFS(B1:B4,D1:D4,"south")')).toBe(3);
    expect(ev('MAXIFS(B1:B4,D1:D4,"north")')).toBe(7);
    expect(ev("SUMPRODUCT(B1:B4,C1:C4)")).toBe(3 * 10 + 40 + 35 + 40);
    expect(ev("MEDIAN(B1:B4)")).toBe(4);
    expect(ev("LARGE(C1:C4,2)")).toBe(10);
  });
});

describe("text and dates", () => {
  it("handles common text functions", () => {
    expect(ev('PROPER("hello wORLD")')).toBe("Hello World");
    expect(ev('SUBSTITUTE("a-b-c","-","+")')).toBe("a+b+c");
    expect(ev('SUBSTITUTE("a-b-c","-","+",2)')).toBe("a-b+c");
    expect(ev('TEXTJOIN(", ",TRUE,A1:A3)')).toBe("apple, banana, cherry");
    expect(ev('SEARCH("AN",A2)')).toBe(2);
    expect(ev('FIND("AN",A2)')).toEqual({ err: "#VALUE!" });
    expect(ev('IFS(B1>5,"big",B1>2,"mid",TRUE,"small")')).toBe("mid");
    expect(ev('SWITCH(D2,"north",1,"south",2,0)')).toBe(2);
  });
  it("builds and splits dates", () => {
    const d = ev("DATE(2026,3,15)") as number;
    expect(d).toBe(46096);
    expect(ev("YEAR(DATE(2026,3,15))")).toBe(2026);
    expect(ev("MONTH(DATE(2026,3,15))")).toBe(3);
    expect(ev("DAY(DATE(2026,3,15))")).toBe(15);
    expect(ev("DAYS(DATE(2026,3,15),DATE(2026,3,1))")).toBe(14);
  });
});

describe("moveFormula (fill down / right)", () => {
  it("moves relative references and keeps anchored ones", () => {
    expect(moveFormula("A1*$B$1+C$2+$D3", 2, 1)).toBe("B3*$B$1+D$2+$D5");
    expect(moveFormula("SUM(A1:A3)", 1, 0)).toBe("SUM(A2:A4)");
    expect(moveFormula('"A1"&A1', 1, 0)).toBe('"A1"&A2');
    expect(moveFormula("A1", -1, 0)).toBe("#REF!");
  });
});

import { blockStats, bumpDecimals, fillDown, removeDuplicates, splitToColumns } from "./range";
import type { Row } from "./book";

describe("range operations", () => {
  const sheet: Row[] = [
    [{ v: "name" }, { v: "n" }],
    [{ v: "a" }, { v: 2 }],
    [{ v: "A " }, { v: 2 }],
    [{ v: "b" }, { v: 5, f: "B2+3" }],
  ];
  it("summarises a selection", () => {
    const s = blockStats(sheet, { rows: [1, 2, 3], c1: 0, c2: 1 });
    expect(s).toMatchObject({ count: 6, numbers: 3, sum: 9, average: 3, min: 2, max: 5 });
  });
  it("fills down with moved references", () => {
    const out = fillDown(sheet, { rows: [3, 4, 5], c1: 1, c2: 1 });
    expect(out[4]![1]).toMatchObject({ f: "B3+3" });
    expect(out[5]![1]).toMatchObject({ f: "B4+3" });
  });
  it("removes duplicate rows, ignoring case and spaces", () => {
    const { rows, removed } = removeDuplicates(sheet, 0, 1, true);
    expect(removed).toBe(1);
    expect(rows.map((r) => r[0]?.v)).toEqual(["name", "a", "b"]);
  });
  it("splits text to columns and moves later columns over", () => {
    const { rows, width } = splitToColumns([[{ v: "x, y, 3" }, { v: "z" }]], 0, ",", false);
    expect(width).toBe(3);
    expect(rows[0]!.map((c) => c?.v)).toEqual(["x", "y", 3, "z"]);
  });
  it("adds and removes decimal places", () => {
    expect(bumpDecimals(undefined, 1)).toBe("0.0");
    expect(bumpDecimals("#,##0.00", -1)).toBe("#,##0.0");
    expect(bumpDecimals('"₹"#,##0', 1)).toBe('"₹"#,##0.0');
    expect(bumpDecimals("0.00%", 1)).toBe("0.000%");
  });
});
