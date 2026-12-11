import { display, setCell, shiftRefs, type Cell, type Row } from "./book";
import { moveFormula } from "./formula";

/**
 * Operations on a block of cells, used by the sheet editor's selection. `rows` lists the sheet
 * rows in the block (they can skip rows hidden by a filter); columns run from c1 to c2.
 */
export interface Block {
  rows: number[];
  c1: number;
  c2: number;
}

const cols = (b: Block) => Array.from({ length: b.c2 - b.c1 + 1 }, (_, i) => b.c1 + i);

/** What Google Sheets shows bottom-right for a selection: sum, average, count and more. */
export function blockStats(sheet: Row[], b: Block) {
  let count = 0;
  const nums: number[] = [];
  for (const r of b.rows)
    for (const c of cols(b)) {
      const v = sheet[r]?.[c]?.v;
      if (v === null || v === undefined || v === "") continue;
      count++;
      if (typeof v === "number") nums.push(v);
    }
  const sum = nums.reduce((s, x) => s + x, 0);
  return {
    cells: b.rows.length * (b.c2 - b.c1 + 1),
    count,
    numbers: nums.length,
    sum,
    average: nums.length ? sum / nums.length : null,
    min: nums.length ? Math.min(...nums) : null,
    max: nums.length ? Math.max(...nums) : null,
  };
}

/** The block as tab-separated text, the way other spreadsheets paste it. */
export function blockText(sheet: Row[], b: Block): string {
  return b.rows.map((r) => cols(b).map((c) => display(sheet[r]?.[c] ?? null).replace(/[\t\n]/g, " ")).join("\t")).join("\n");
}

/** Copies a cell to another place, moving its relative references the way a paste does. */
function copyTo(cell: Cell | null, dr: number, dc: number, keepNote: Cell | null): Cell | null {
  if (!cell) return keepNote?.c ? { v: null, c: keepNote.c } : null;
  const out: Cell = { v: cell.v };
  if (cell.f) {
    out.f = moveFormula(cell.f, dr, dc);
    out.v = null;
  }
  if (cell.z) out.z = cell.z;
  if (keepNote?.c) out.c = keepNote.c;
  return out;
}

/** Ctrl+D: the top row of the block copied into every row below it. */
export function fillDown(sheet: Row[], b: Block): Row[] {
  const [top, ...rest] = b.rows;
  if (top === undefined) return sheet;
  let next = sheet;
  for (const r of rest) for (const c of cols(b)) next = setCell(next, r, c, copyTo(sheet[top]?.[c] ?? null, r - top, 0, next[r]?.[c] ?? null));
  return next;
}

/** Ctrl+R: the left column of the block copied into every column to its right. */
export function fillRight(sheet: Row[], b: Block): Row[] {
  let next = sheet;
  for (const r of b.rows) for (let c = b.c1 + 1; c <= b.c2; c++) next = setCell(next, r, c, copyTo(sheet[r]?.[b.c1] ?? null, 0, c - b.c1, next[r]?.[c] ?? null));
  return next;
}

/** Empties the block; notes stay, as in Sheets' Delete key. */
export function clearBlock(sheet: Row[], b: Block): Row[] {
  let next = sheet;
  for (const r of b.rows)
    for (const c of cols(b)) {
      const cell = next[r]?.[c];
      if (cell) next = setCell(next, r, c, cell.c ? { v: null, c: cell.c } : null);
    }
  return next;
}

/** Sets (or, with null, removes) the number format on every cell in the block. */
export function formatBlock(sheet: Row[], b: Block, z: string | null): Row[] {
  let next = sheet;
  for (const r of b.rows)
    for (const c of cols(b)) {
      const cell = next[r]?.[c];
      if (!cell || (cell.v === null && !cell.f)) continue;
      const { z: _old, ...rest } = cell;
      next = setCell(next, r, c, z ? { ...rest, z } : rest);
    }
  return next;
}

/** The format with one more (or one fewer) decimal place, e.g. "0" → "0.0", "#,##0.00" → "#,##0.0". */
export function bumpDecimals(z: string | undefined, by: 1 | -1): string {
  const base = !z || z === "General" ? "0" : z;
  const m = /^([^0#]*[#,]*0)(?:\.(0+))?(.*)$/.exec(base);
  if (!m) return by > 0 ? "0.0" : "0";
  const places = Math.max(0, Math.min(10, (m[2]?.length ?? 0) + by));
  return `${m[1]}${places ? `.${"0".repeat(places)}` : ""}${m[3]}`;
}

/** Number formats offered in the toolbar, as in Sheets' "123" menu. */
export const NUMBER_FORMATS: { label: string; z: string | null; sample: string }[] = [
  { label: "Automatic", z: null, sample: "1000.12" },
  { label: "Number", z: "#,##0.00", sample: "1,000.12" },
  { label: "Percent", z: "0.00%", sample: "10.12%" },
  { label: "Scientific", z: "0.00E+00", sample: "1.01E+03" },
  { label: "Rupees", z: '"₹"#,##0.00', sample: "₹1,000.12" },
  { label: "Dollars", z: '"$"#,##0.00', sample: "$1,000.12" },
  { label: "Euros", z: '"€"#,##0.00', sample: "€1,000.12" },
  { label: "Date", z: "yyyy-mm-dd", sample: "2026-09-26" },
  { label: "Time", z: "hh:mm:ss", sample: "15:59:00" },
  { label: "Date and time", z: "yyyy-mm-dd hh:mm", sample: "2026-09-26 15:59" },
];

/** Data → Remove duplicates: drops later rows that repeat an earlier one in the chosen columns. */
export function removeDuplicates(sheet: Row[], c1: number, c2: number, header: boolean): { rows: Row[]; removed: number } {
  const seen = new Set<string>();
  const out: Row[] = [];
  sheet.forEach((row, i) => {
    if (header && i === 0) return void out.push(row);
    const key = JSON.stringify(Array.from({ length: c2 - c1 + 1 }, (_, k) => display(row?.[c1 + k] ?? null).trim().toLowerCase()));
    const blank = Array.from({ length: c2 - c1 + 1 }, (_, k) => row?.[c1 + k]).every((c) => !c || c.v === null || c.v === "");
    if (!blank && seen.has(key)) return;
    seen.add(key);
    out.push(row);
  });
  return { rows: out, removed: sheet.length - out.length };
}

/** Data → Trim whitespace: strips leading, trailing and doubled spaces from text cells. */
export function trimBlock(sheet: Row[], b: Block): { rows: Row[]; changed: number } {
  let next = sheet;
  let changed = 0;
  for (const r of b.rows)
    for (const c of cols(b)) {
      const cell = next[r]?.[c];
      if (!cell || cell.f || typeof cell.v !== "string") continue;
      const t = cell.v.trim().replace(/\s{2,}/g, " ");
      if (t !== cell.v) {
        next = setCell(next, r, c, { ...cell, v: t });
        changed++;
      }
    }
  return { rows: next, changed };
}

/** Data → Split text to columns: one column split on a separator into the columns to its right. */
export function splitToColumns(sheet: Row[], col: number, sep: string, header: boolean): { rows: Row[]; width: number } {
  let width = 1;
  const parts = sheet.map((row, i) => {
    const cell = row?.[col];
    if ((header && i === 0) || !cell || cell.f || typeof cell.v !== "string") return null;
    const p = cell.v.split(sep).map((s) => s.trim());
    width = Math.max(width, p.length);
    return p;
  });
  if (width === 1) return { rows: sheet, width };
  // Formulas pointing right of the column follow their cells as they move over.
  const shifted = shiftRefs(sheet, "col", col + 1, width - 1);
  const rows = shifted.map((row, i) => {
    const p = parts[i];
    const base = [...(row ?? [])];
    // Room for the new pieces: everything right of the column moves over.
    base.splice(col + 1, 0, ...Array<Cell | null>(width - 1).fill(null));
    if (p) p.forEach((v, k) => (base[col + k] = v === "" ? null : { v: /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : v }));
    return base;
  });
  return { rows, width };
}
