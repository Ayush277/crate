import { describe, expect, it } from "vitest";
import type { BookModel } from "./book";
import { drawnFrom, madeChart } from "./file-charts";

const c = (v: string | number) => ({ v });
const book: BookModel = { source: "xlsx", sheets: [{ name: "Tea & co", merges: 0, rows: [[c("Month"), c("Cups")], [c("Jan"), c(3)], [c("Feb"), c(5)]] }] };
const chart = madeChart("Tea & co", { kind: "column", title: "Cups", r1: 1, r2: 2, headerRow: 0, labelCol: 0, series: [{ col: 1, name: "Cups", values: [] }], labels: [], colours: [], at: { r: 0, c: 3 } }, 0);

describe("charts on the sheet", () => {
  it("draws from the cells as they are now", () => {
    expect(drawnFrom(chart, book)).toEqual({ labels: ["Jan", "Feb"], series: [{ name: "Cups", values: [3, 5] }] });
  });
  it("follows rows added since the file was opened", () => {
    const s = book.sheets[0]!;
    const moved: BookModel = { ...book, sheets: [{ ...s, rows: [[null], ...s.rows], moved: [{ axis: "row", at: 0, count: 1 }] }] };
    expect(drawnFrom(chart, moved)?.series[0]!.values).toEqual([3, 5]);
  });
  it("has nothing to draw once its sheet is gone", () => {
    expect(drawnFrom(chart, { source: "xlsx", sheets: [{ name: "Other", merges: 0, rows: [] }] })).toBeNull();
  });
});
