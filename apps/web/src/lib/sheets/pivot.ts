import type { Cell, Row } from "./book";
import { colLetters } from "./formula";

export type PivotFn = "SUM" | "COUNT" | "AVERAGE" | "MIN" | "MAX";
export interface PivotSpec {
  /** Column whose values become the rows of the summary. */
  group: number;
  /** Optional column whose values become the summary's columns. */
  split: number | null;
  /** Column to calculate; ignored for COUNT. */
  value: number;
  fn: PivotFn;
}

const IFS: Record<PivotFn, string> = { SUM: "SUMIFS", COUNT: "COUNTIFS", AVERAGE: "AVERAGEIFS", MIN: "MINIFS", MAX: "MAXIFS" };
const PLAIN: Record<PivotFn, string> = { SUM: "SUM", COUNT: "COUNTA", AVERAGE: "AVERAGE", MIN: "MIN", MAX: "MAX" };
const BOLD = { b: true } as const;

const distinct = (rows: Row[], c: number) => {
  const seen = new Map<string, Cell["v"]>();
  for (const r of rows.slice(1)) {
    const v = r[c]?.v;
    if (v === null || v === undefined || v === "") continue;
    const k = typeof v === "string" ? v.trim().toLowerCase() : String(v);
    if (!seen.has(k)) seen.set(k, v);
  }
  return [...seen.values()].sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true })));
};

/**
 * A pivot summary as live formulas (SUMIFS, COUNTIFS…) pointing at the source sheet, so it stays
 * up to date in Crate, Excel and Sheets alike. Row 1 of the source is its header.
 */
export function buildPivot(sheetName: string, rows: Row[], spec: PivotSpec): Row[] {
  const q = /^[A-Za-z_][\w.]*$/.test(sheetName) ? sheetName : `'${sheetName.replace(/'/g, "''")}'`;
  const last = Math.max(2, rows.length);
  const col = (c: number) => `${q}!$${colLetters(c)}$2:$${colLetters(c)}$${last}`;
  const head = (c: number) => String(rows[0]?.[c]?.v ?? `Column ${colLetters(c)}`);
  const groups = distinct(rows, spec.group);
  const splits = spec.split === null ? [null] : distinct(rows, spec.split);
  const target = spec.fn === "COUNT" ? col(spec.group) : col(spec.value);
  const title = `${spec.fn === "COUNT" ? "Count" : `${spec.fn[0]}${spec.fn.slice(1).toLowerCase()} of ${head(spec.value)}`}`;
  const out: Row[] = [];
  out.push([{ v: head(spec.group), st: { ...BOLD, fill: "#E8EEFC" } }, ...splits.map((s): Cell => ({ v: s === null ? title : s, st: { ...BOLD, fill: "#E8EEFC", h: "right" } }))]);
  groups.forEach((g, i) => {
    const r = i + 2;
    out.push([
      { v: g },
      ...splits.map((s, j): Cell => {
        const crit = [`${col(spec.group)},$A${r}`, ...(s === null ? [] : [`${col(spec.split!)},${colLetters(j + 1)}$1`])];
        const f = spec.fn === "COUNT" ? `COUNTIFS(${crit.join(",")})` : `${IFS[spec.fn]}(${target},${crit.join(",")})`;
        return { v: null, f };
      }),
    ]);
  });
  out.push([
    { v: "Grand total", st: { ...BOLD, bd: { t: { w: "thin" } } } },
    ...splits.map((s, j): Cell => ({
      v: null,
      f: s === null ? `${PLAIN[spec.fn]}(${target})` : spec.fn === "COUNT" ? `COUNTIFS(${col(spec.split!)},${colLetters(j + 1)}$1)` : `${IFS[spec.fn]}(${target},${col(spec.split!)},${colLetters(j + 1)}$1)`,
      st: { ...BOLD, bd: { t: { w: "thin" } } },
    })),
  ]);
  return out;
}
