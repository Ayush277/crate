import { describe, expect, it } from "vitest";
import { readBook, recalcBook, writeBook, type BookModel } from "./book";
import { evaluate } from "./formula";
import { conditional, isValid, parseSqref, shiftRects } from "./styles";

const book = (): BookModel => ({
  source: "xlsx",
  sheets: [
    {
      name: "Data",
      merges: 0,
      rows: [
        [{ v: "Item", st: { b: true, fill: "#FFF2CC", h: "center", bd: { b: { w: "medium" } } } }, { v: "Qty", st: { b: true } }, { v: "Done" }],
        [{ v: "Tea ☕️", st: { i: true, color: "#C00000", sz: 14, font: "Georgia" } }, { v: 3, z: "0.00" }, { v: true }],
        [{ v: "Cake 🍰" }, { v: 12, st: { wrap: true, v: "top" } }, null],
        [null, { v: null, st: { fill: "#DDEBF7" } }],
      ],
      cf: [{ id: "a", ranges: parseSqref("B2:B9"), kind: "cell", op: "gt", a: "5", style: { b: true, fill: "#FFC7CE", color: "#9C0006" } }, { id: "b", ranges: parseSqref("A2:A9"), kind: "text", op: "contains", text: "tea", style: { color: "#006100" } }, { id: "c", ranges: parseSqref("B2:B9"), kind: "scale", colors: ["#F8696B", "#FFEB84", "#63BE7B"] }],
      dv: [{ id: "d", ranges: parseSqref("C2:C9"), strict: true, kind: "checkbox" }, { id: "e", ranges: parseSqref("D2:D9"), strict: false, kind: "list", items: ["Low", "High"] }, { id: "f", ranges: parseSqref("B2:B9"), strict: true, kind: "number", op: "between", a: 0, b: 100, whole: true }],
      freeze: { rows: 1, cols: 0 },
    },
    { name: "Sum up", merges: 0, rows: [[{ v: null, f: "SUM(Data!B2:B3)" }, { v: null, f: "'Sum up'!A1*2" }]] },
  ],
});

describe("xlsx formatting round trip", () => {
  it("keeps fonts, fills, borders, alignment, rules and frozen panes", () => {
    const bytes = writeBook(book(), null);
    const { model, fidelity } = readBook(bytes, "xlsx");
    const [data] = model.sheets;
    expect(fidelity.lost).toEqual([]);
    expect(data!.rows[0]![0]!.st).toEqual({ b: true, fill: "#FFF2CC", h: "center", bd: { b: { w: "medium" } } });
    expect(data!.rows[1]![0]!.v).toBe("Tea ☕️");
    expect(data!.rows[1]![0]!.st).toEqual({ i: true, color: "#C00000", sz: 14, font: "Georgia" });
    expect(data!.rows[1]![1]!.z).toBe("0.00");
    expect(data!.rows[2]![1]!.st).toEqual({ wrap: true, v: "top" });
    expect(data!.rows[3]![1]!.st).toEqual({ fill: "#DDEBF7" });
    expect(data!.freeze).toEqual({ rows: 1, cols: 0 });
    expect(data!.cf!.map((r) => r.kind)).toEqual(["cell", "text", "scale"]);
    expect(data!.cf![0]).toMatchObject({ op: "gt", a: "5", style: { b: true, fill: "#FFC7CE", color: "#9C0006" } });
    expect(data!.dv!.map((v) => v.kind)).toEqual(["checkbox", "list", "number"]);
    expect(data!.dv![1]).toMatchObject({ items: ["Low", "High"], strict: false });
  });

  it("leaves files without formatting untouched by the patcher", () => {
    const plain: BookModel = { source: "xlsx", sheets: [{ name: "S", merges: 0, rows: [[{ v: 1 }]] }] };
    const { model } = readBook(writeBook(plain, null), "xlsx");
    expect(model.sheets[0]!.rows[0]![0]).toEqual({ v: 1 });
  });
});

describe("other sheets in formulas", () => {
  it("reads values from another sheet, including quoted names", () => {
    const b = recalcBook(book(), 0);
    expect(b.sheets[1]!.rows[0]![0]!.v).toBe(15);
    expect(b.sheets[1]!.rows[0]![1]!.v).toBe(30);
  });
});

describe("conditional formatting and validation", () => {
  it("matches rules in order and fills colour scales", () => {
    const rows = book().sheets[0]!.rows;
    const get = (r: number, c: number) => rows[r]?.[c]?.v ?? null;
    const cf = conditional(book().sheets[0]!.cf, rows, get);
    expect(cf(2, 1, 12)).toMatchObject({ b: true, fill: "#FFC7CE" });
    expect(cf(1, 1, 3)?.fill).toBe("#f8696b");
    expect(cf(1, 0, "Tea ☕️")).toEqual({ color: "#006100" });
    expect(cf(2, 0, "Cake")).toBeNull();
  });

  it("checks input rules", () => {
    const [box, list, num] = book().sheets[0]!.dv!;
    expect(isValid(box!, true, [])).toBe(true);
    expect(isValid(box!, "yes", [])).toBe(false);
    expect(isValid(list!, "high", ["Low", "High"])).toBe(true);
    expect(isValid(num!, 2.5, [])).toBe(false);
    expect(isValid(num!, 50, [])).toBe(true);
  });

  it("moves rule ranges when rows are inserted and deleted", () => {
    expect(shiftRects(parseSqref("B2:B9"), "row", 0, 2)).toEqual(parseSqref("B4:B11"));
    expect(shiftRects(parseSqref("B2:B9"), "row", 3, -2)).toEqual(parseSqref("B2:B7"));
    expect(shiftRects(parseSqref("B2:B3"), "row", 1, -2)).toEqual([]);
  });
});

describe("more functions", () => {
  const ev = (f: string) => evaluate(f, () => null);
  it("calculates text, date, finance and statistics functions", () => {
    expect(ev('TEXT(1234.5,"#,##0.00")')).toBe("1,234.50");
    expect(ev('CHOOSE(2,"a","b","c")')).toBe("b");
    expect(ev("EOMONTH(DATE(2024,1,15),1)")).toBe(45351);
    expect(ev('DATEDIF(DATE(2020,5,1),DATE(2024,4,30),"Y")')).toBe(3);
    expect(ev("NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,7))")).toBe(5);
    expect(Math.round((ev("PMT(0.05/12,60,20000)") as number) * 100) / 100).toBe(-377.42);
    expect(ev("MEDIAN(1,2,3,4)")).toBe(2.5);
    expect(ev("PERCENTILE.INC(1,0.5)")).toBe(1);
    expect(ev("CHAR(65)&UNICHAR(128578)")).toBe("A🙂");
    expect(ev('TEXTAFTER("name@example.com","@")')).toBe("example.com");
    expect(ev("ISEVEN(4)")).toBe(true);
  });
});
