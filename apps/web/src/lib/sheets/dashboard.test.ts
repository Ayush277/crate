import { describe, expect, it } from "vitest";
import type { BookModel, Row } from "./book";
import { bookTables, chartValue, chipCounts, filterColumns, filterOptions, kpiValue, moveWidget, oddTotals, readDashboard, suggestDashboard, tableValue, type ChartWidget, type KpiWidget, type TableWidget } from "./dashboard";

const rows = (data: (string | number | null)[][]): Row[] => data.map((r) => r.map((v) => (v === null ? null : { v })));
const book: BookModel = {
  source: "xlsx",
  sheets: [
    {
      name: "Sales",
      merges: 0,
      rows: rows([
        ["Region", "Rep", "Amount"],
        ["North", "Ana", 100],
        ["South", "Ben", 50],
        ["North", "Cy", 25],
        [null, null, null],
        ["East", "Di", "40"],
      ]),
    },
    { name: "Targets", merges: 0, rows: rows([["Quarter", "Goal"], ["Q1", 500]]) },
  ],
};
const tables = bookTables(book);
const kpi = (over: Partial<KpiWidget>): KpiWidget => ({ id: "k", type: "kpi", title: "", sheet: "Sales", span: 1, column: "Amount", agg: "sum", target: null, format: "number", ...over });

describe("dashboards", () => {
  it("reads sheets as tables, skipping blank rows and reading numbers stored as text", () => {
    expect(tables[0]!.rows).toHaveLength(4);
    expect(kpiValue(tables, kpi({}), null)).toEqual({ ok: true, value: 215, filtered: false });
    expect(kpiValue(tables, kpi({ agg: "count", column: null }), null)).toMatchObject({ value: 4 });
    expect(kpiValue(tables, kpi({ agg: "countDistinct", column: "Region" }), null)).toMatchObject({ value: 3 });
  });

  it("applies the global filter only where the column exists, and says so", () => {
    const f = { column: "region", values: ["north"] };
    expect(kpiValue(tables, kpi({}), f)).toEqual({ ok: true, value: 125, filtered: true });
    expect(kpiValue(tables, kpi({ sheet: "Targets", column: "Goal" }), f)).toEqual({ ok: true, value: 500, filtered: false });
    expect(filterColumns(tables)).toEqual(["Region", "Rep", "Quarter"]);
    expect(filterOptions(tables, "Region")).toEqual([{ value: "East", count: 1 }, { value: "North", count: 2 }, { value: "South", count: 1 }]);
  });

  it("groups charts by a column and explains missing columns", () => {
    const w: ChartWidget = { id: "c", type: "chart", title: "", sheet: "Sales", span: 2, kind: "column", label: "Region", values: ["Amount"], agg: "sum" };
    const r = chartValue(tables, w, null);
    expect(r.ok && r.value).toEqual({ labels: ["North", "South", "East"], series: [{ name: "Sum of Amount", values: [125, 50, 40] }] });
    expect(chartValue(tables, { ...w, label: "Gone" }, null)).toEqual({ ok: false, problem: "“Sales” has no column called “Gone”." });
    expect(kpiValue(tables, kpi({ sheet: "Nope" }), null).ok).toBe(false);
  });

  it("sorts and limits table views", () => {
    const w: TableWidget = { id: "t", type: "table", title: "", sheet: "Sales", span: 2, columns: ["Rep", "Amount"], sortBy: "Amount", dir: -1, limit: 2 };
    const r = tableValue(tables, w, null);
    expect(r.ok && r.value).toEqual({ columns: ["Rep", "Amount"], rows: [["Ana", 100], ["Ben", 50]], total: 4 });
  });

  it("counts status chips and filters a table by one", () => {
    const w: TableWidget = { id: "t", type: "table", title: "", sheet: "Sales", span: 2, columns: ["Rep"], sortBy: null, dir: 1, limit: 10, chips: "Region" };
    expect(chipCounts(tables, w, null)).toEqual([{ value: "North", count: 2 }, { value: "South", count: 1 }, { value: "East", count: 1 }]);
    const r = tableValue(tables, w, null, undefined, "north");
    expect(r.ok && r.value.rows).toEqual([["Ana"], ["Cy"]]);
    expect(chipCounts(tables, { ...w, chips: null }, null)).toBeNull();
  });

  it("suggests a starting dashboard, reorders widgets and survives bad stored data", () => {
    const d = suggestDashboard(book);
    expect(d.widgets.map((w) => w.type)).toEqual(["kpi", "kpi", "chart", "table"]);
    const moved = moveWidget(d, d.widgets[3]!.id, 0);
    expect(moved.widgets[0]!.type).toBe("table");
    expect(readDashboard(undefined)).toBeNull();
    expect(readDashboard({ widgets: [{ type: "mystery" }, d.widgets[0]], filter: "x" })).toEqual({ widgets: [d.widgets[0]], filter: null });
    expect(readDashboard(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it("never adds up days, serials, ids, dates or phone numbers", () => {
    const rows = [
      ["S.No", "Day", "Topic", "Roll No", "Phone", "Due", "Marks", "Hours"],
      ...Array.from({ length: 12 }, (_, i) => [i + 1, (i % 6) + 1, i % 2 ? "Maths" : "Physics", 23010 + i * 7, 9800000000 + i * 913, 46000 + i * 3, 60 + i, 2]),
    ].map((r, ri) => r.map((v, c) => (ri && c === 5 ? { v, z: "yyyy-mm-dd" } : { v })));
    const plan: BookModel = { source: "xlsx", sheets: [{ name: "Plan", rows, merges: 0 }] };
    const d = suggestDashboard(plan);
    expect(d.widgets.filter((w) => w.type === "kpi").map((w) => w.title)).toEqual(["Rows", "Average Marks", "Total Hours"]);
    expect(oddTotals(plan, d)).toEqual([]);
    const old = { ...d, widgets: [{ id: "x", type: "kpi" as const, title: "Total Day", sheet: "Plan", span: 1, column: "Day", agg: "sum" as const, target: null, format: "number" as const }] };
    expect(oddTotals(plan, old)).toEqual(["Day"]);
  });

  it("counts groups when there is nothing to measure", () => {
    const rows = [["Day", "Subject"], [1, "Maths"], [2, "Art"], [3, "Maths"]].map((r) => r.map((v) => ({ v })));
    const d = suggestDashboard({ source: "csv", sheets: [{ name: "CSV", rows, merges: 0 }] });
    expect(d.widgets.map((w) => w.title)).toEqual(["Rows", "Different Subject", "Rows by Subject", "CSV"]);
  });
});
