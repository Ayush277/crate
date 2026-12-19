import { z } from "zod";
import { display, isDateCell, type BookModel, type CellValue, type Row, type SheetModel } from "./book";
import type { ChartData } from "./chart";

/**
 * Dashboards for spreadsheets. A dashboard is a set of widgets (KPI tiles, live charts and table
 * views) over the workbook's sheets, plus one filter that applies to every widget it can. Each sheet
 * is read as a table: row 1 holds the column names. Widgets name columns by their header, so they
 * keep working when columns move. Everything is worked out from the current cells, so widgets
 * update as the sheet changes.
 */

export const MAX_WIDGETS = 12;
export const MAX_PER_ROW = 4;

export const AGGS = ["sum", "average", "count", "countDistinct", "min", "max"] as const;
export type Agg = (typeof AGGS)[number];
export const AGG_LABELS: Record<Agg, string> = { sum: "Sum", average: "Average", count: "Count of rows", countDistinct: "Count of different values", min: "Smallest", max: "Largest" };

const base = { id: z.string(), title: z.string().max(120).catch(""), sheet: z.string(), span: z.number().int().min(1).max(MAX_PER_ROW).catch(1) };
const kpi = z.object({ ...base, type: z.literal("kpi"), column: z.string().nullable().catch(null), agg: z.enum(AGGS).catch("count"), target: z.number().nullable().catch(null), format: z.enum(["number", "currency", "percent"]).catch("number") });
const chart = z.object({ ...base, type: z.literal("chart"), kind: z.enum(["column", "bar", "line", "area", "pie", "doughnut"]).catch("column"), label: z.string(), values: z.array(z.string()).max(8).catch([]), agg: z.enum(AGGS).catch("sum") });
const table = z.object({ ...base, type: z.literal("table"), columns: z.array(z.string()).max(30).catch([]), sortBy: z.string().nullable().catch(null), dir: z.union([z.literal(1), z.literal(-1)]).catch(1), limit: z.number().int().min(1).max(500).catch(25), chips: z.string().nullable().optional().catch(null) });
const widget = z.discriminatedUnion("type", [kpi, chart, table]);
const filter = z.object({ column: z.string(), values: z.array(z.string()).max(200) });

export const dashboardSchema = z.object({
  widgets: z.array(widget.or(z.null()).catch(null)).transform((w) => w.filter((x): x is z.infer<typeof widget> => x !== null).slice(0, MAX_WIDGETS)).catch([]),
  filter: filter.nullable().catch(null),
});

export type Widget = z.infer<typeof widget>;
export type KpiWidget = z.infer<typeof kpi>;
export type ChartWidget = z.infer<typeof chart>;
export type TableWidget = z.infer<typeof table>;
export type Dashboard = z.infer<typeof dashboardSchema>;
export type DashboardFilter = z.infer<typeof filter>;

export const EMPTY_DASHBOARD: Dashboard = { widgets: [], filter: null };

/** A stored dashboard, or null when there is none. Anything unreadable is dropped, never thrown. */
export function readDashboard(raw: unknown): Dashboard | null {
  if (raw === undefined || raw === null) return null;
  const r = dashboardSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export interface Table {
  sheet: string;
  columns: string[];
  rows: CellValue[][];
}

/** A sheet as a table: the first row with any text is the header; blank rows are skipped. */
export function sheetTable(name: string, rows: Row[]): Table {
  const headerAt = rows.findIndex((r) => r.some((c) => display(c ?? null).trim() !== ""));
  if (headerAt < 0) return { sheet: name, columns: [], rows: [] };
  const header = rows[headerAt]!;
  const columns: string[] = [];
  const seen = new Map<string, number>();
  header.forEach((c, i) => {
    let n = display(c ?? null).trim() || `Column ${i + 1}`;
    const k = n.toLowerCase();
    const count = seen.get(k) ?? 0;
    seen.set(k, count + 1);
    if (count) n = `${n} (${count + 1})`;
    columns.push(n);
  });
  const body: CellValue[][] = [];
  for (const r of rows.slice(headerAt + 1)) {
    if (!r.some((c) => c && c.v !== null && c.v !== "")) continue;
    body.push(columns.map((_, i) => r[i]?.v ?? null));
  }
  return { sheet: name, columns, rows: body };
}

export function bookTables(book: BookModel): Table[] {
  return book.sheets.map((s) => sheetTable(s.name, s.rows));
}

const col = (t: Table, name: string | null) => (name === null ? -1 : t.columns.findIndex((c) => c.toLowerCase() === name.toLowerCase()));
const key = (v: CellValue) => (v === null ? "" : typeof v === "string" ? v.trim() : String(v));
const num = (v: CellValue): number | null => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(/[,\s]/g, ""))) ? Number(v.replace(/[,\s]/g, "")) : null);

/** Whether the filter applies to this table. Widgets on tables without the column show unfiltered. */
export function filterApplies(t: Table, f: DashboardFilter | null): boolean {
  return !!f && f.values.length > 0 && col(t, f.column) >= 0;
}

export function filteredRows(t: Table, f: DashboardFilter | null): CellValue[][] {
  if (!f || !filterApplies(t, f)) return t.rows;
  const c = col(t, f.column);
  const wanted = new Set(f.values.map((v) => v.toLowerCase()));
  return t.rows.filter((r) => wanted.has(key(r[c] ?? null).toLowerCase()));
}

/** Columns that a filter could use: text-like columns on any sheet, with at most 200 different values. */
export function filterColumns(tables: Table[]): string[] {
  const out = new Map<string, string>();
  for (const t of tables)
    t.columns.forEach((name, i) => {
      const values = new Set(t.rows.map((r) => key(r[i] ?? null)).filter(Boolean));
      const numeric = t.rows.every((r) => r[i] === null || r[i] === "" || num(r[i] ?? null) !== null);
      if (values.size > 0 && values.size <= 200 && !numeric && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), name);
    });
  return [...out.values()];
}

/** The filter column's values across every sheet that has it, with how many rows have each. */
export function filterOptions(tables: Table[], column: string): { value: string; count: number }[] {
  const counts = new Map<string, { value: string; count: number }>();
  for (const t of tables) {
    const c = col(t, column);
    if (c < 0) continue;
    for (const r of t.rows) {
      const v = key(r[c] ?? null);
      if (!v) continue;
      const k = v.toLowerCase();
      const hit = counts.get(k);
      if (hit) hit.count++;
      else counts.set(k, { value: v, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true })).slice(0, 200);
}

export function aggregate(values: CellValue[], agg: Agg): number | null {
  if (agg === "count") return values.length;
  if (agg === "countDistinct") return new Set(values.map((v) => key(v).toLowerCase()).filter(Boolean)).size;
  const nums = values.map(num).filter((n): n is number => n !== null);
  if (!nums.length) return null;
  if (agg === "sum") return nums.reduce((a, b) => a + b, 0);
  if (agg === "average") return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === "min") return Math.min(...nums);
  return Math.max(...nums);
}

export type Result<T> = { ok: true; value: T; filtered: boolean } | { ok: false; problem: string };

const findTable = (tables: Table[], sheet: string) => tables.find((t) => t.sheet.toLowerCase() === sheet.toLowerCase());

export function kpiValue(tables: Table[], w: KpiWidget, f: DashboardFilter | null): Result<number | null> {
  const t = findTable(tables, w.sheet);
  if (!t) return { ok: false, problem: `There's no sheet called “${w.sheet}” any more.` };
  const rows = filteredRows(t, f);
  if (w.agg === "count") return { ok: true, value: rows.length, filtered: filterApplies(t, f) };
  const c = col(t, w.column);
  if (c < 0) return { ok: false, problem: w.column ? `“${w.sheet}” has no column called “${w.column}”.` : "Choose a column." };
  return { ok: true, value: aggregate(rows.map((r) => r[c] ?? null), w.agg), filtered: filterApplies(t, f) };
}

/** Rows grouped by the label column, each value column combined with the widget's aggregate. At most 50 groups. */
export function chartValue(tables: Table[], w: ChartWidget, f: DashboardFilter | null): Result<ChartData> {
  const t = findTable(tables, w.sheet);
  if (!t) return { ok: false, problem: `There's no sheet called “${w.sheet}” any more.` };
  const lc = col(t, w.label);
  if (lc < 0) return { ok: false, problem: `“${w.sheet}” has no column called “${w.label}”.` };
  const vcs = w.agg === "count" ? [lc] : w.values.map((v) => col(t, v));
  if (!vcs.length || vcs.some((c) => c < 0)) return { ok: false, problem: w.values.length ? `A value column is missing from “${w.sheet}”.` : "Choose at least one value column." };
  const groups = new Map<string, { label: string; rows: CellValue[][] }>();
  for (const r of filteredRows(t, f)) {
    const label = key(r[lc] ?? null) || "(blank)";
    const k = label.toLowerCase();
    const g = groups.get(k);
    if (g) g.rows.push(r);
    else if (groups.size < 50) groups.set(k, { label, rows: [r] });
  }
  const list = [...groups.values()];
  const series = vcs.map((c, i) => ({
    name: w.agg === "count" ? "Rows" : `${AGG_LABELS[w.agg]} of ${w.values[i]}`,
    values: list.map((g) => aggregate(g.rows.map((r) => r[c] ?? null), w.agg)),
  }));
  if (!list.length || !series.some((s) => s.values.some((v) => v !== null))) return { ok: false, problem: "No numbers to chart for this selection." };
  return { ok: true, value: { labels: list.map((g) => g.label), series }, filtered: filterApplies(t, f) };
}

/** Status chips for a table widget: each value of the chips column with its row count, after the global filter. */
export function chipCounts(tables: Table[], w: TableWidget, f: DashboardFilter | null): { value: string; count: number }[] | null {
  const t = findTable(tables, w.sheet);
  const c = t ? col(t, w.chips ?? null) : -1;
  if (!t || c < 0) return null;
  const counts = new Map<string, { value: string; count: number }>();
  for (const r of filteredRows(t, f)) {
    const v = key(r[c] ?? null) || "(blank)";
    const hit = counts.get(v.toLowerCase());
    if (hit) hit.count++;
    else counts.set(v.toLowerCase(), { value: v, count: 1 });
  }
  return [...counts.values()].slice(0, 12);
}

export function tableValue(tables: Table[], w: TableWidget, f: DashboardFilter | null, sortOverride?: { by: string; dir: 1 | -1 }, chip?: string | null): Result<{ columns: string[]; rows: CellValue[][]; total: number }> {
  const t = findTable(tables, w.sheet);
  if (!t) return { ok: false, problem: `There's no sheet called “${w.sheet}” any more.` };
  const names = (w.columns.length ? w.columns : t.columns).filter((n) => col(t, n) >= 0);
  if (!names.length) return { ok: false, problem: `None of the chosen columns are in “${w.sheet}” now.` };
  const idx = names.map((n) => col(t, n));
  let rows = filteredRows(t, f);
  const cc = col(t, w.chips ?? null);
  if (chip && cc >= 0) rows = rows.filter((r) => (key(r[cc] ?? null) || "(blank)").toLowerCase() === chip.toLowerCase());
  const sort = sortOverride ?? (w.sortBy ? { by: w.sortBy, dir: w.dir } : null);
  const sc = sort ? col(t, sort.by) : -1;
  if (sort && sc >= 0)
    rows = rows.slice().sort((a, b) => {
      const x = a[sc] ?? null;
      const y = b[sc] ?? null;
      if (x === null || x === "") return 1;
      if (y === null || y === "") return -1;
      const nx = num(x);
      const ny = num(y);
      const d = nx !== null && ny !== null ? nx - ny : key(x).localeCompare(key(y), undefined, { numeric: true });
      return d * sort.dir;
    });
  return { ok: true, value: { columns: names, rows: rows.slice(0, w.limit).map((r) => idx.map((i) => r[i] ?? null)), total: rows.length }, filtered: filterApplies(t, f) };
}

let counter = 0;
export const widgetId = () => `w${Date.now().toString(36)}${(counter++).toString(36)}`;

const labelColumns = (t: Table) =>
  t.columns.filter((_, i) => {
    const vals = new Set(t.rows.map((r) => key(r[i] ?? null).toLowerCase()).filter(Boolean));
    return vals.size >= 2 && vals.size <= Math.max(12, t.rows.length / 3) && t.rows.some((r) => typeof r[i] === "string");
  });

/** Numbers that name, place or date something: adding them up says nothing. */
const NAMES_THINGS = /(^|[^a-z])(s\.? ?no|sr|serial|sl|id|ids|roll|reg|registration|enrol\w*|phone|mobile|tel|telephone|contact|pin|pincode|zip|postal|postcode|code|year|month|day|week|date|time|rank|position|index|number|no|num|nr|batch|semester|sem|lat|latitude|lon|lng|longitude|row)([^a-z]|$)/i;
const COUNTS_THINGS = /(^|[^a-z])(number|no\.?|num) of /i;
/** Numbers that make sense on average, not added up. */
const AVERAGES = /(^|[^a-z])(rate|ratio|percent|percentage|pct|average|avg|mean|marks?|scores?|grade|gpa|cgpa|sgpa|age|price|temperature|temp|rating|height|weight|speed|attendance)([^a-z]|$)|%/i;

/** How a column's numbers combine into one figure, or null when no single figure means anything. */
export function measure(sheet: SheetModel, t: Table, i: number): "sum" | "average" | null {
  const values = t.rows.map((r) => num(r[i] ?? null)).filter((n): n is number => n !== null);
  if (!t.rows.length || values.length < t.rows.length * 0.6) return null;
  const name = t.columns[i]!.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  if (NAMES_THINGS.test(name) && !COUNTS_THINGS.test(name)) return null;
  const cells = sheet.rows.map((r) => r[i] ?? null);
  if (cells.some(isDateCell)) return null;
  if (AVERAGES.test(name) || cells.some((c) => typeof c?.v === "number" && c.z?.includes("%"))) return "average";
  if (values.length > 2 && values.every(Number.isInteger)) {
    // 1, 2, 3… is a serial; long whole numbers that never repeat are ids or phone numbers.
    if (values.slice(1).filter((v, j) => v === values[j]! + 1).length >= (values.length - 1) * 0.8) return null;
    if (values.every((v) => v >= 1e7) && new Set(values).size === values.length && new Set(values.map((v) => String(v).length)).size === 1) return null;
  }
  return "sum";
}

const measures = (book: BookModel, t: Table) => {
  const sheet = book.sheets.find((s) => s.name === t.sheet);
  return sheet ? t.columns.flatMap((name, i) => ((m) => (m ? [{ name, agg: m, percent: sheet.rows.some((r) => typeof r[i]?.v === "number" && !!r[i]?.z?.includes("%")) }] : []))(measure(sheet, t, i))) : [];
};

const titled = (agg: "sum" | "average", name: string) => (agg === "average" ? `Average ${name}` : /^total\b/i.test(name) ? name : `Total ${name}`);

/**
 * A starting dashboard from the first sheet that looks like a table: how many rows, a figure for each
 * column where one means something, a chart and the rows. Serial numbers, ids, dates and phone numbers
 * are never added up; with nothing to measure, it counts groups instead.
 */
export function suggestDashboard(book: BookModel): Dashboard {
  const t = bookTables(book).find((x) => x.rows.length > 0 && x.columns.length > 1);
  if (!t) return EMPTY_DASHBOARD;
  const nums = measures(book, t);
  const labels = labelColumns(t);
  const first = nums[0];
  const kpiOf = (title: string, column: string | null, agg: Agg, format: KpiWidget["format"] = "number"): Widget => ({ id: widgetId(), type: "kpi", title, sheet: t.sheet, span: 1, column, agg, target: null, format });
  const widgets: Widget[] = [kpiOf("Rows", null, "count")];
  for (const n of nums.slice(0, 3)) widgets.push(kpiOf(titled(n.agg, n.name), n.name, n.agg, n.percent ? "percent" : "number"));
  if (!first) for (const l of labels.slice(0, 3)) widgets.push(kpiOf(`Different ${l}`, l, "countDistinct"));
  if (labels[0]) widgets.push({ id: widgetId(), type: "chart", title: first ? `${titled(first.agg, first.name)} by ${labels[0]}` : `Rows by ${labels[0]}`, sheet: t.sheet, span: 2, kind: first ? "column" : "doughnut", label: labels[0], values: first ? [first.name] : [], agg: first ? first.agg : "count" });
  widgets.push({ id: widgetId(), type: "table", title: t.sheet, sheet: t.sheet, span: labels[0] ? 2 : 4, columns: t.columns.slice(0, 6), sortBy: null, dir: 1, limit: 10, chips: labels.find((l) => /status|stage|state/i.test(l)) ?? null });
  return { widgets: widgets.slice(0, MAX_WIDGETS), filter: null };
}

/** Columns a saved dashboard adds up although the sum means nothing (days, ids, dates…), from older suggestions. */
export function oddTotals(book: BookModel, d: Dashboard): string[] {
  const tables = bookTables(book);
  const odd = new Set<string>();
  for (const w of d.widgets) {
    if (w.type === "table" || w.agg !== "sum") continue;
    const t = findTable(tables, w.sheet);
    const sheet = book.sheets.find((s) => s.name === t?.sheet);
    if (!t || !sheet) continue;
    for (const name of w.type === "kpi" ? [w.column] : w.values) {
      const i = col(t, name);
      if (i >= 0 && t.rows.length && measure(sheet, t, i) === null) odd.add(t.columns[i]!);
    }
  }
  return [...odd];
}

/** Moves a widget earlier or later. */
export function moveWidget(d: Dashboard, id: string, to: number): Dashboard {
  const from = d.widgets.findIndex((w) => w.id === id);
  if (from < 0) return d;
  const widgets = d.widgets.slice();
  const [w] = widgets.splice(from, 1);
  widgets.splice(Math.max(0, Math.min(widgets.length, to)), 0, w!);
  return { ...d, widgets };
}

export function formatKpi(v: number | null, format: KpiWidget["format"]): string {
  if (v === null) return "—";
  if (format === "percent") return `${(v * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  if (format === "currency") return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const abs = Math.abs(v);
  return v.toLocaleString(undefined, { maximumFractionDigits: abs >= 100 ? 0 : abs >= 1 ? 2 : 4 });
}

