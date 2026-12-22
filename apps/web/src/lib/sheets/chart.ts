import { display, type Row } from "./book";
import type { Block } from "./range";

export const CHART_KINDS = ["column", "stacked", "bar", "stackedBar", "line", "area", "combo", "scatter", "radar", "pie", "doughnut"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];
export const CHART_NAMES: Record<ChartKind, string> = { column: "Column", stacked: "Stacked column", bar: "Bar", stackedBar: "Stacked bar", line: "Line", area: "Area", combo: "Columns and line", scatter: "Scatter", radar: "Radar", pie: "Pie", doughnut: "Doughnut" };

export interface ChartData {
  labels: string[];
  series: { name: string; values: (number | null)[]; col?: number }[];
  /** Where the data sits, to make an Excel chart from the same cells. */
  src?: { r1: number; r2: number; headerRow: number | null; labelCol: number | null; contiguous: boolean };
}

/**
 * Reads a selection the way Sheets' chart editor does: a first row of text is the series names,
 * a first column of text is the labels, and every other column with numbers is a series.
 */
export function chartData(sheet: Row[], b: Block): ChartData | null {
  const cell = (r: number, c: number) => sheet[r]?.[c] ?? null;
  const isText = (r: number, c: number) => {
    const v = cell(r, c)?.v;
    return typeof v === "string" && v.trim() !== "" && !Number.isFinite(Number(v));
  };
  const cols = Array.from({ length: b.c2 - b.c1 + 1 }, (_, i) => b.c1 + i);
  const [first, ...others] = b.rows;
  if (first === undefined) return null;
  const headed = cols.some((c) => isText(first, c)) && others.length > 0;
  const body = headed ? others : b.rows;
  const labelled = cols.length > 1 && body.some((r) => isText(r, b.c1));
  const valueCols = labelled ? cols.slice(1) : cols;
  const series = valueCols
    .map((c) => ({
      col: c,
      name: headed ? display(cell(first, c)) || `Series ${c - b.c1 + 1}` : `Series ${c - b.c1 + 1}`,
      values: body.map((r) => {
        const v = cell(r, c)?.v;
        return typeof v === "number" ? v : null;
      }),
    }))
    .filter((s) => s.values.some((v) => v !== null));
  if (!series.length) return null;
  const labels = body.map((r, i) => (labelled ? display(cell(r, b.c1)) : String(i + 1)));
  const contiguous = body.every((r, i) => i === 0 || r === body[i - 1]! + 1) && (!headed || body[0] === first + 1);
  const src = { r1: body[0]!, r2: body.at(-1)!, headerRow: headed ? first : null, labelCol: labelled ? b.c1 : null, contiguous };
  return { labels: labels.slice(0, 200), series: series.slice(0, 8).map((s) => ({ ...s, values: s.values.slice(0, 200) })), src };
}

/** Colours that stay apart in light and dark themes and for common colour-vision types. */
export const CHART_COLOURS = ["#2f6fed", "#e5732d", "#2a9d6f", "#c43d6f", "#8a5cd6", "#b8901f", "#2a9db8", "#6b7280"];

/** A "nice" axis maximum and step for the data. */
export function niceScale(min: number, max: number, ticks = 5): { lo: number; hi: number; step: number } {
  const lo0 = Math.min(0, min);
  const hi0 = Math.max(0, max);
  const span = hi0 - lo0 || 1;
  const raw = span / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  return { lo: Math.floor(lo0 / step) * step, hi: Math.ceil(hi0 / step) * step, step };
}
