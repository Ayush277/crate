import { columnCount, display, isDateCell, type BookModel, type Cell, type Row } from "./book";

/** Finding the table in a sheet: its header, its numbers and dates, and where it ends. */

/** "₹1,200.50", "1 200" or "(300)" as a number, when that's all the text is. */
export function plainNumber(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/^(?:₹|rs\.?|inr|\$|€|£)\s*/i, "").replace(/\s*(?:\/-|cr|dr)$/i, "").replace(/(?<=\d)[, ](?=\d)/g, "");
  const neg = /^\((.+)\)$/.exec(t);
  const n = neg ? `-${neg[1]}` : t;
  return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : null;
}
/** Long or zero-led digits are phone, account and bill numbers: text, never something to add up. */
const isCode = (v: string) => /^\s*(?:0\d+|\+?\d{11,})\s*$/.test(v);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const EPOCH = Date.UTC(1899, 11, 30);
const serial = (y: number, m: number, d: number): number | null => {
  const at = new Date(Date.UTC(y < 100 ? 2000 + y : y, m - 1, d));
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === d && at.getUTCFullYear() > 1900 && at.getUTCFullYear() < 2200 ? (at.getTime() - EPOCH) / 86_400_000 : null;
};
/** A written date as a sheet's day number. `us` reads 03/04 as March 4th. */
export function plainDate(v: unknown, us = false): number | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ][\d:.]+Z?)?$/.exec(t);
  if (m) return serial(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:,?\s+[\d:]+(?:\s*[ap]m)?)?$/i.exec(t);
  if (m) return us ? serial(+m[3]!, +m[1]!, +m[2]!) : serial(+m[3]!, +m[2]!, +m[1]!);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]([a-z]{3,9})\.?,?[\s-](\d{4}|\d{2})$/i.exec(t);
  if (m && MONTHS.includes(m[2]!.slice(0, 3).toLowerCase())) return serial(+m[3]!, MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1, +m[1]!);
  m = /^([a-z]{3,9})\.?\s(\d{1,2})(?:st|nd|rd|th)?,?\s(\d{4})$/i.exec(t);
  if (m && MONTHS.includes(m[1]!.slice(0, 3).toLowerCase())) return serial(+m[3]!, MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1, +m[2]!);
  return null;
}

/** The row with the column names: the first of the top rows that's mostly words, or null. */
export function headerRow(rows: readonly Row[]): number | null {
  const cols = columnCount(rows as Row[]);
  for (let r = 0; r < Math.min(12, rows.length - 1); r++) {
    const words = (rows[r] ?? []).filter((c) => typeof c?.v === "string" && c.v.trim() && plainNumber(c.v) === null && plainDate(c.v) === null).length;
    if (words >= Math.max(1, Math.min(2, cols)) && words >= Math.ceil(cols * 0.5)) return r;
  }
  return null;
}

export const filled = (row: Row | undefined): boolean => !!row?.some((c) => c && c.v !== null && c.v !== "");
const isTotal = (row: Row | undefined) => /^(grand |sub ?)?total\b/i.test(row?.map((c) => (typeof c?.v === "string" ? c.v.trim() : "")).find(Boolean) ?? "");
/** The rows of the table under its header, without a total row at the end. */
export function tableBody(rows: Row[], head: number | null): { from: number; to: number } {
  let to = rows.length - 1;
  while (to > (head ?? -1) && !filled(rows[to])) to--;
  while (to > (head ?? -1) + 1 && isTotal(rows[to])) to--;
  return { from: (head ?? -1) + 1, to };
}

/** A CSV as a workbook: columns of numbers and dates become real ones, so they can be added up. */
export function typedBook(book: BookModel): BookModel {
  return {
    ...book,
    source: "xlsx",
    sheets: book.sheets.map((s) => {
      const head = headerRow(s.rows);
      const rows = s.rows.map((r) => r.slice());
      for (let c = 0; c < columnCount(rows); c++) {
        const cells = rows.slice((head ?? -1) + 1).map((r) => r[c]?.v).filter((v): v is string => typeof v === "string" && !!v.trim());
        if (!cells.length) continue;
        const us = cells.some((v) => /^\d{1,2}[-/.](1[3-9]|2\d|3[01])[-/.]\d{2,4}/.test(v.trim())) && !cells.some((v) => /^(1[3-9]|2\d|3[01])[-/.]\d{1,2}[-/.]\d{2,4}/.test(v.trim()));
        const share = (f: (v: string) => unknown) => cells.filter((v) => f(v) !== null).length / cells.length;
        const make = share((v) => plainDate(v, us)) >= 0.8 ? (v: string): Partial<Cell> | null => ((d) => (d === null ? null : { v: d, z: "dd mmm yyyy" }))(plainDate(v, us)) : !cells.some(isCode) && share(plainNumber) >= 0.8 ? (v: string) => ((n) => (n === null ? null : { v: n, ...(/^\s*(₹|rs|inr)/i.test(v) ? { z: '"₹"#,##0.00' } : /\.\d/.test(v) ? { z: "#,##0.00" } : {}) }))(plainNumber(v)) : null;
        if (!make) continue;
        for (let r = (head ?? -1) + 1; r < rows.length; r++) {
          const cell = rows[r]![c];
          const to = typeof cell?.v === "string" && cell.v.trim() ? make(cell.v) : null;
          if (to) rows[r]![c] = { ...cell, ...to } as Cell;
        }
      }
      return { ...s, name: "Data", rows };
    }),
  };
}

/** What each column is, for choosing the money one or the date one. */
export function columnKinds(rows: Row[], head: number | null): { c: number; name: string; kind: "number" | "date" | "text" | "empty" }[] {
  const { from, to } = tableBody(rows, head);
  return Array.from({ length: columnCount(rows) }, (_, c) => {
    const cells = rows.slice(from, to + 1).map((r) => r[c] ?? null).filter((x): x is Cell => x !== null && x.v !== null && x.v !== "");
    const most = (f: (x: Cell) => boolean) => cells.filter(f).length >= cells.length * 0.8;
    return { c, name: head === null ? "" : display(rows[head]?.[c] ?? null).trim(), kind: !cells.length ? "empty" : most(isDateCell) ? "date" : most((x) => typeof x.v === "number") ? "number" : "text" };
  });
}
