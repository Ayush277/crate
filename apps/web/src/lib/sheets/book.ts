import Papa from "papaparse";
import * as XLSX from "xlsx";
import { decodeText } from "@crate/file-core";
import { parseDelimited } from "@/lib/viewers/parse";

/**
 * Crate's editable spreadsheet model, read and written with SheetJS Community Edition (and
 * PapaParse for CSV). Cells keep their value, formula, number format, comment and link; styles,
 * charts and the rest are not modelled, and the fidelity list says so before anything is saved.
 */

export type CellValue = string | number | boolean | null;

export interface Cell {
  v: CellValue;
  /** Formula without "=", kept as written. Crate doesn't recalculate formulas. */
  f?: string;
  /** Number format, e.g. "0.00" or "yyyy-mm-dd". */
  z?: string;
  /** Comments and hyperlink, carried through unchanged. */
  c?: unknown;
  l?: unknown;
}

export type Row = (Cell | null)[];

export interface SheetModel {
  name: string;
  rows: Row[];
  /** Count of merged ranges. Sorting is off on sheets that have any. */
  merges: number;
}

export type BookSource = "csv" | "tsv" | "xlsx" | "xls" | "ods";

export interface BookModel {
  source: BookSource;
  sheets: SheetModel[];
  /** CSV/TSV only. */
  delimiter?: string;
  /** CSV/TSV only: the file wasn't UTF-8 and will be saved as UTF-8. */
  reencoded?: boolean;
}

export interface Fidelity {
  /** Things found in this file that saving won't keep. */
  lost: string[];
  formulas: number;
}

export interface LoadedBook {
  model: BookModel;
  /** The parsed workbook, kept to carry sheet settings (merges, widths, names) into the save. */
  base: XLSX.WorkBook | null;
  fidelity: Fidelity;
}

export const SHEET_FORMATS: Record<string, BookSource> = { csv: "csv", tsv: "tsv", xlsx: "xlsx", xls: "xls", ods: "ods" };

/** What saving keeps, for the banner. */
export const KEPT = "values, formulas (not recalculated), number formats, merged cells, column widths and comments";

export function readBook(bytes: Uint8Array, source: BookSource): LoadedBook {
  if (source === "csv" || source === "tsv") {
    const d = decodeText(bytes, Number.MAX_SAFE_INTEGER);
    const t = parseDelimited(d.text, source === "tsv" ? "\t" : undefined);
    const rows: Row[] = t.rows.map((r) => r.map((v) => (v === "" ? null : { v })));
    return {
      model: { source, delimiter: t.delimiter, reencoded: d.encoding !== "utf-8", sheets: [{ name: source.toUpperCase(), rows, merges: 0 }] },
      base: null,
      fidelity: { lost: [], formulas: 0 },
    };
  }
  const wb = XLSX.read(bytes, { type: "array", cellNF: true, cellStyles: true, bookFiles: source === "xlsx", dense: false });
  let formulas = 0;
  const sheets: SheetModel[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name]!;
    const rows: Row[] = [];
    if (ws["!ref"]) {
      const range = XLSX.utils.decode_range(ws["!ref"]);
      // Positions are kept absolute (from A1) so merges, widths and formulas still line up on save.
      for (let r = 0; r <= range.e.r; r++) {
        const row: Row = [];
        for (let c = 0; c <= range.e.c; c++) {
          const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
          row[c] = cell ? toCell(cell) : null;
          if (cell?.f) formulas++;
        }
        rows.push(row);
      }
    }
    return { name, rows, merges: ws["!merges"]?.length ?? 0 };
  });
  return { model: { source, sheets }, base: wb, fidelity: { lost: scan(wb, source), formulas } };
}

function toCell(c: XLSX.CellObject): Cell | null {
  const v: CellValue = c.t === "e" ? (c.w ?? "#ERROR") : c.t === "z" ? null : c.v instanceof Date ? c.v.toISOString() : ((c.v as CellValue | undefined) ?? null);
  if (v === null && !c.f) return null;
  const out: Cell = { v };
  if (c.f) out.f = c.f;
  if (typeof c.z === "string" && c.z !== "General") out.z = c.z;
  if (c.c) out.c = c.c;
  if (c.l) out.l = c.l;
  return out;
}

/** Lists content SheetJS CE reads but can't write back, from the workbook's own parts. */
function scan(wb: XLSX.WorkBook, source: BookSource): string[] {
  const lost = ["Fonts, colours, fills and borders"];
  if (source !== "xlsx") {
    lost.push(source === "xls" ? "Charts, images and macros, if the file has any (Crate can't check .xls files for them)" : "Charts, images and macros, if the file has any (Crate can't check .ods files for them)");
    return lost;
  }
  const keys = ((wb as { keys?: string[] }).keys ?? []).map((k) => k.toLowerCase());
  const count = (re: RegExp) => keys.filter((k) => re.test(k)).length;
  const add = (n: number, one: string, many: string) => n > 0 && lost.push(n === 1 ? one : many.replace("#", String(n)));
  add(count(/^xl\/charts\/chart\d+\.xml$/), "1 chart", "# charts");
  add(count(/^xl\/media\//), "1 image", "# images");
  add(count(/^xl\/pivottables\/pivottable\d+\.xml$/), "1 pivot table", "# pivot tables");
  add(count(/^xl\/tables\/table\d+\.xml$/), "1 table style (the cells are kept)", "# table styles (the cells are kept)");
  if (keys.some((k) => k.endsWith("vbaproject.bin"))) lost.push("Macros");
  add(count(/^xl\/externallinks\//), "1 link to another workbook", "# links to other workbooks");
  const files = (wb as { files?: Record<string, { content?: Uint8Array | string }> }).files ?? {};
  let cf = false;
  let dv = false;
  for (const [k, f] of Object.entries(files)) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/i.test(k) || !f.content) continue;
    const xml = typeof f.content === "string" ? f.content : new TextDecoder().decode(f.content);
    cf ||= xml.includes("<conditionalFormatting");
    dv ||= xml.includes("<dataValidations");
  }
  if (cf) lost.push("Conditional formatting");
  if (dv) lost.push("Data validation (drop-down lists and input rules)");
  return lost;
}

/** Text shown in a cell. */
export function display(cell: Cell | null): string {
  if (!cell || cell.v === null) return "";
  if (typeof cell.v === "number" && cell.z) {
    try {
      return XLSX.SSF.format(cell.z, cell.v);
    } catch {
      return String(cell.v);
    }
  }
  if (typeof cell.v === "boolean") return cell.v ? "TRUE" : "FALSE";
  return String(cell.v);
}

/** Text put in the edit box: the raw value, never the formatted one. */
export function editText(cell: Cell | null): string {
  if (!cell || cell.v === null) return "";
  if (typeof cell.v === "number" && cell.z && XLSX.SSF.is_date(cell.z)) return XLSX.SSF.format("yyyy-mm-dd", cell.v);
  if (typeof cell.v === "boolean") return cell.v ? "TRUE" : "FALSE";
  return String(cell.v);
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Turns typed text into a cell. In workbooks, numbers and TRUE/FALSE become typed values and an
 * ISO date in a date-formatted cell becomes a date. CSV keeps exactly what was typed.
 * Typing replaces any formula: Crate can't evaluate formulas.
 */
export function parseInput(text: string, prev: Cell | null, source: BookSource): Cell | null {
  if (text === "") return prev?.c ? { v: null, c: prev.c } : null;
  const keep = { ...(prev?.c ? { c: prev.c } : {}), ...(prev?.l ? { l: prev.l } : {}) };
  if (source === "csv" || source === "tsv") return { v: text, ...keep };
  const z = prev?.z;
  const date = ISO_DATE.exec(text);
  if (date && z && XLSX.SSF.is_date(z)) {
    const serial = (Date.UTC(+date[1]!, +date[2]! - 1, +date[3]!) - Date.UTC(1899, 11, 30)) / 86_400_000;
    return { v: serial, z, ...keep };
  }
  if (NUMBER.test(text.trim())) return { v: Number(text), ...(z ? { z } : {}), ...keep };
  if (/^(true|false)$/i.test(text)) return { v: text.toUpperCase() === "TRUE", ...keep };
  return { v: text, ...keep };
}

/** Serialises the model in its own format. Settings from the original workbook are carried over. */
export function writeBook(model: BookModel, base: XLSX.WorkBook | null, bookType: BookSource = model.source): Uint8Array<ArrayBuffer> {
  if (bookType === "csv" || bookType === "tsv") {
    const sheet = model.sheets[0]!;
    const text = Papa.unparse(
      sheet.rows.map((r) => Array.from({ length: r.length }, (_, i) => display(r[i] ?? null))),
      { delimiter: bookType === "tsv" ? "\t" : (model.delimiter ?? ","), newline: "\n" },
    );
    return new TextEncoder().encode(text + "\n");
  }
  const wb = XLSX.utils.book_new();
  for (const sheet of model.sheets) {
    const ws: XLSX.WorkSheet = {};
    let maxC = 0;
    sheet.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (!cell) return;
        const out: XLSX.CellObject = cell.v === null ? { t: "z" } : typeof cell.v === "number" ? { t: "n", v: cell.v } : typeof cell.v === "boolean" ? { t: "b", v: cell.v } : { t: "s", v: cell.v };
        if (cell.f) out.f = cell.f;
        if (cell.z) out.z = cell.z;
        if (cell.c) out.c = cell.c as XLSX.Comments;
        if (cell.l) out.l = cell.l as XLSX.Hyperlink;
        ws[XLSX.utils.encode_cell({ r, c })] = out;
        maxC = Math.max(maxC, c);
      });
    });
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, sheet.rows.length - 1), c: maxC } });
    const old = base?.Sheets[sheet.name];
    if (old?.["!merges"] && sheet.merges) ws["!merges"] = old["!merges"];
    if (old?.["!cols"]) ws["!cols"] = old["!cols"];
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  if (base?.Workbook?.Names) wb.Workbook = { Names: base.Workbook.Names };
  if (base?.Props) wb.Props = base.Props;
  const out = XLSX.write(wb, { type: "array", bookType: bookType === "xls" ? "biff8" : bookType, compression: true }) as ArrayBuffer;
  return new Uint8Array(out);
}

export const mimeFor: Record<BookSource, string> = {
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
};

/** An empty workbook for "New spreadsheet". */
export function emptyBook(): Uint8Array<ArrayBuffer> {
  return writeBook({ source: "xlsx", sheets: [{ name: "Sheet1", rows: [[null]], merges: 0 }] }, null);
}

/** Pure row operations, used by the editor and its undo history. */
export function setCell(rows: Row[], r: number, c: number, cell: Cell | null): Row[] {
  const next = rows.slice();
  while (next.length <= r) next.push([]);
  const row = (next[r] ?? []).slice();
  while (row.length < c) row.push(null);
  row[c] = cell;
  next[r] = row;
  return next;
}

export function sortRows(rows: Row[], col: number, dir: 1 | -1, header: boolean): Row[] {
  const head = header ? rows.slice(0, 1) : [];
  const body = (header ? rows.slice(1) : rows.slice()).map((r, i) => ({ r, i }));
  const key = (row: Row) => row[col]?.v ?? null;
  body.sort((a, b) => {
    const x = key(a.r);
    const y = key(b.r);
    // Empty cells always sort last; ties keep their order.
    if (x === null || y === null) return x === y ? a.i - b.i : x === null ? 1 : -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir || a.i - b.i;
    return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" }) * dir || a.i - b.i;
  });
  return [...head, ...body.map((b) => b.r)];
}

export function insertRow(rows: Row[], at: number): Row[] {
  return [...rows.slice(0, at), [], ...rows.slice(at)];
}

export function deleteRow(rows: Row[], at: number): Row[] {
  return rows.filter((_, i) => i !== at);
}

export function insertColumn(rows: Row[], at: number): Row[] {
  return rows.map((r) => (r.length > at ? [...r.slice(0, at), null, ...r.slice(at)] : r));
}

export function deleteColumn(rows: Row[], at: number): Row[] {
  return rows.map((r) => (r.length > at ? [...r.slice(0, at), ...r.slice(at + 1)] : r));
}

export function columnCount(rows: Row[]): number {
  let n = 0;
  for (const r of rows) n = Math.max(n, r.length);
  return n;
}
