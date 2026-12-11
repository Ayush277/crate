import { describe, expect, it } from "vitest";
import type { Cell } from "./book";
import { continueSeries, fillSeries } from "./range";

const vals = (cells: Array<Cell | null>) => cells.map((c) => c?.f ?? c?.v ?? null);

describe("fill handle series", () => {
  it("continues numbers, dates, counted text and names", () => {
    expect(vals(continueSeries([{ v: 1 }, { v: 2 }], 3))).toEqual([3, 4, 5]);
    expect(vals(continueSeries([{ v: 10 }, { v: 8 }], 2))).toEqual([6, 4]);
    expect(vals(continueSeries([{ v: 0.1 }, { v: 0.2 }], 2))).toEqual([0.3, 0.4]);
    expect(vals(continueSeries([{ v: 5 }], 2))).toEqual([5, 5]);
    expect(vals(continueSeries([{ v: 46000, z: "yyyy-mm-dd" }], 2))).toEqual([46001, 46002]);
    expect(vals(continueSeries([{ v: "Item 9" }], 2))).toEqual(["Item 10", "Item 11"]);
    expect(vals(continueSeries([{ v: "Q01" }], 1))).toEqual(["Q02"]);
    expect(vals(continueSeries([{ v: "Fri" }], 3))).toEqual(["Sat", "Sun", "Mon"]);
    expect(vals(continueSeries([{ v: "JANUARY" }, { v: "MARCH" }], 2))).toEqual(["MAY", "JULY"]);
    expect(vals(continueSeries([{ v: "a" }, { v: "b" }], 3))).toEqual(["a", "b", "a"]);
  });

  it("moves formula references and keeps formats", () => {
    expect(vals(continueSeries([{ v: 3, f: "A1+B1" }], 2))).toEqual(["A2+B2", "A3+B3"]);
    const [c] = continueSeries([{ v: 1, z: "0.00", st: { b: true } }, { v: 2, z: "0.00", st: { b: true } }], 1);
    expect(c).toEqual({ v: 3, z: "0.00", st: { b: true } });
  });

  it("fills down and right on the sheet", () => {
    const sheet = [[{ v: 1 }, { v: "Mon" }], [{ v: 2 }, { v: "Tue" }]];
    const down = fillSeries(sheet, { rows: [0, 1], c1: 0, c2: 1 }, "down", 2);
    expect(down.map((r) => r.map((c) => c?.v))).toEqual([
      [1, "Mon"],
      [2, "Tue"],
      [3, "Wed"],
      [4, "Thu"],
    ]);
    const right = fillSeries([[{ v: 1, f: "A2" }]], { rows: [0], c1: 0, c2: 0 }, "right", 2);
    expect(right[0]!.map((c) => c?.f)).toEqual(["A2", "B2", "C2"]);
  });
});
