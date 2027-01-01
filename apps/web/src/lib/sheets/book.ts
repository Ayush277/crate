import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { hasDrawings, keepDrawings, type NewChart } from "./keep-drawings";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { decodeText } from "@crate/file-core";
import { parseDelimited } from "@/lib/viewers/parse";
import { evaluate, shiftFormula, Unsupported } from "./formula";
import { applyExtras, patchXlsx, readExtras } from "./ooxml";
import type { CellStyle, CfRule, Validation } from "./styles";
import { canKeep, fixedSheets, saveInPlace, storedFormula, unseenSheets } from "./xlsx-keep";

/**
 * Crate's editable spreadsheet model, read and written with SheetJS Community Edition (and
 * PapaParse for CSV). Cells keep their value, formula, number format, comment, link and (in .xlsx,
 * through ooxml.ts) their formatting. Charts, images and the rest are not modelled, and the
 * fidelity list says so before anything is saved.
 */

export type CellValue = string | number | boolean | null;

export interface Cell {
  v: CellValue;
  /** Formula without "=". Crate recalculates the ones its engine supports (see formula.ts). */
  f?: string;
  /** Number format, e.g. "0.00" or "yyyy-mm-dd". */
  z?: string;
  /** Comments and hyperlink, carried through unchanged. */
  c?: unknown;
  l?: unknown;
  /** Font, colours, borders and alignment (workbooks only). */
  st?: CellStyle;
}

export type Row = (Cell | null)[];

export interface SheetModel {
  name: string;
  rows: Row[];
  /** Count of merged ranges. Sorting is off on sheets that have any. */
  merges: number;
  /** The sheet's name in the original file, when it has been renamed (to carry its settings over). */
  origin?: string;
  /** Conditional formatting rules, in priority order. */
  cf?: CfRule[];
  /** Drop-down lists, checkboxes and input rules. */
  dv?: Validation[];
  /** Charts made in Crate, written into the file as Excel charts when it's saved. */
  charts?: NewChart[];
  /** Frozen rows and columns, as saved in the file. */
  freeze?: { rows: number; cols: number };
  /** The file this sheet was opened from (a mark of its bytes), so it can be saved back into it. */
  src?: string;
  /** Column widths in letters, for a sheet made here. */
  widths?: number[];
  /** Rows and columns added or removed since it was opened, in order. */
  moved?: { axis: "row" | "col"; at: number; count: number }[];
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
  /** What would be lost if the file were written afresh instead, in another format. */
  rewrite?: string[];
  /** Sheets whose rows and columns can't be added or removed, and what stands in the way. */
  fixed?: Record<string, string>;
  /** Sheets that hold only a chart or a macro: not listed, and kept in the file. */
  unseen?: string[];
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
export const KEPT = "values, formulas, number formats, fonts, colours, borders, alignment, conditional formatting, drop-down lists, frozen panes, merged cells, column widths and notes (comments)";
/** .xls and .ods are saved by SheetJS alone, which can't write formatting. */
export const KEPT_PLAIN = "values, formulas, number formats, merged cells, column widths and notes (comments)";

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
  const read: SheetModel[] = wb.SheetNames.map((name) => {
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
  const sheets = formulas ? fillResults(read, source) : read;
  if (source !== "xlsx") return { model: { source, sheets }, base: wb, fidelity: { lost: scan(wb, source), formulas } };
  ORIGINALS.set(wb, bytes);
  const extras = readExtras(bytes);
  const rewrite = [...scan(wb, source), ...extras.dropped.map((d) => d[0]!.toUpperCase() + d.slice(1))];
  const files = unzipSync(bytes);
  const styled = applyExtras(sheets, extras);
  if (!canKeep(files)) return { model: { source, sheets: styled }, base: wb, fidelity: { lost: rewrite, formulas } };
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i]!, 0x01000193);
  const src = `${(hash >>> 0).toString(36)}-${bytes.length}`;
  const unseen = unseenSheets(files);
  const own = styled.filter((s) => !unseen.includes(s.name)).map((s) => ({ ...s, src }));
  OPENED.set(wb, { src, sheets: own });
  return { model: { source, sheets: own }, base: wb, fidelity: { lost: [], rewrite, fixed: fixedSheets(files), unseen, formulas } };
}

/** A formula saved without its result. */
const unsolved = (c: Cell | null | undefined) => !!c?.f && (c.v === null || (typeof c.v === "number" && Number.isNaN(c.v)));

/**
 * Billing apps, exports and scripts often save formulas without results and leave the sums to Excel.
 * Those cells are worked out here, or they'd look empty. Results the file does carry are left alone.
 */
function fillResults(sheets: SheetModel[], source: BookSource): SheetModel[] {
  const open = sheets.flatMap((s, i) => (s.rows.some((r) => r.some(unsolved)) ? [i] : []));
  if (!open.length) return sheets;
  // Unsolved cells read as empty while the others are worked out.
  const clean = sheets.map((s, i) => (open.includes(i) ? { ...s, rows: s.rows.map((r) => (r.some(unsolved) ? r.map((c) => (unsolved(c) ? { ...c!, v: null } : c)) : r)) } : s));
  const solved = open.reduce((b, i) => recalcBook(b, i), { source, sheets: clean } as BookModel);
  return sheets.map((s, i) => (open.includes(i) ? { ...s, rows: s.rows.map((r, y) => (r.some(unsolved) ? r.map((c, x) => (unsolved(c) ? solved.sheets[i]!.rows[y]![x]! : c)) : r)) } : s));
}

function toCell(c: XLSX.CellObject): Cell | null {
  // Some apps save a formula without its result and call it an error: it is worked out instead.
  const v: CellValue = c.t === "e" ? (c.w ?? (c.f && c.v === undefined ? null : "#ERROR")) : c.t === "z" ? null : c.v instanceof Date ? c.v.toISOString() : ((c.v as CellValue | undefined) ?? null);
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
  const lost = source === "xlsx" ? [] : ["Fonts, colours, fills and borders"];
  if (source !== "xlsx") {
    lost.push(source === "xls" ? "Charts, images and macros, if the file has any (Crate can't check .xls files for them)" : "Charts, images and macros, if the file has any (Crate can't check .ods files for them)");
    return lost;
  }
  const keys = ((wb as { keys?: string[] }).keys ?? []).map((k) => k.toLowerCase());
  const count = (re: RegExp) => keys.filter((k) => re.test(k)).length;
  const add = (n: number, one: string, many: string) => n > 0 && lost.push(n === 1 ? one : many.replace("#", String(n)));
  // Charts, pictures and shapes on sheets are carried over on save (keep-drawings.ts); whole chart sheets aren't.
  add(count(/^xl\/chartsheets\/sheet\d+\.xml$/), "1 chart sheet", "# chart sheets");
  add(count(/^xl\/pivottables\/pivottable\d+\.xml$/), "1 pivot table", "# pivot tables");
  add(count(/^xl\/tables\/table\d+\.xml$/), "1 table style (the cells are kept)", "# table styles (the cells are kept)");
  if (keys.some((k) => k.endsWith("vbaproject.bin"))) lost.push("Macros");
  add(count(/^xl\/externallinks\//), "1 link to another workbook", "# links to other workbooks");
  const files = (wb as { files?: Record<string, { content?: Uint8Array | string }> }).files ?? {};
  const read = (k: string) => {
    const f = files[k];
    return !f?.content ? "" : typeof f.content === "string" ? f.content : new TextDecoder().decode(f.content);
  };
  let heights = false;
  let hidden = false;
  let locked = false;
  let tabs = false;
  for (const k of Object.keys(files)) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/i.test(k)) continue;
    const x = read(k);
    heights ||= /customHeight="(1|true)"/.test(x);
    hidden ||= /<row\b[^>]*\bhidden="(1|true)"/.test(x);
    locked ||= x.includes("<sheetProtection");
    tabs ||= x.includes("<tabColor");
  }
  const styles = read("xl/styles.xml");
  if (/textRotation="[1-9]|indent="[1-9]/.test(styles)) lost.push("Text rotation and indents");
  if (/<r>\s*<rPr>/.test(read("xl/sharedStrings.xml"))) lost.push("Mixed formatting inside one cell (each cell keeps one style)");
  if (heights) lost.push("Custom row heights");
  if (hidden) lost.push("Hidden rows");
  if (locked) lost.push("Sheet protection");
  if (tabs) lost.push("Sheet tab colours");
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

const WEB = /^(https?:\/\/|www\.)[^\s<>"]+$/i;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;

/** Where a cell leads: its own hyperlink, a literal HYPERLINK formula, or an address typed as text. Only web and mail links. */
export function cellLink(cell: Cell | null): string | null {
  if (!cell) return null;
  const own = (cell.l as { Target?: unknown } | undefined)?.Target;
  const formula = cell.f ? /^HYPERLINK\(\s*"([^"]+)"/i.exec(cell.f)?.[1] : undefined;
  const text = typeof cell.v === "string" ? cell.v.trim() : "";
  const to = (typeof own === "string" && own) || formula || (WEB.test(text) || EMAIL.test(text) ? text : "");
  if (/^(https?:\/\/|mailto:)/i.test(to)) return to;
  if (/^www\./i.test(to)) return `https://${to}`;
  return EMAIL.test(to) ? `mailto:${to}` : null;
}

/** Whether a number is shown as a date. */
export const isDateCell = (cell: Cell | null): boolean => typeof cell?.v === "number" && !!cell.z && XLSX.SSF.is_date(cell.z);

/** Text put in the edit box: the formula, or the raw value, never the formatted one. */
export function editText(cell: Cell | null): string {
  if (cell?.f) return `=${cell.f}`;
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
 * Text starting with "=" becomes a formula in workbooks; `recalc` fills in its result.
 * Typing anything else replaces a formula.
 */
export function parseInput(text: string, prev: Cell | null, source: BookSource): Cell | null {
  if (text === "") return prev?.c || prev?.st ? { v: null, ...(prev.c ? { c: prev.c } : {}), ...(prev.st ? { st: prev.st } : {}) } : null;
  const keep = { ...(prev?.c ? { c: prev.c } : {}), ...(prev?.l ? { l: prev.l } : {}), ...(prev?.st ? { st: prev.st } : {}) };
  if (source === "csv" || source === "tsv") return { v: text, ...keep };
  const z = prev?.z;
  if (text.length > 1 && text.startsWith("=")) return { v: prev?.f === text.slice(1) ? prev.v : null, f: text.slice(1), ...(z ? { z } : {}), ...keep };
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
/** Each workbook's original bytes, so saving can carry over what SheetJS doesn't write. */
const ORIGINALS = new WeakMap<XLSX.WorkBook, Uint8Array>();
/** The sheets as they were opened, to tell which cells changed. */
const OPENED = new WeakMap<XLSX.WorkBook, { src: string; sheets: SheetModel[] }>();

export function writeBook(model: BookModel, base: XLSX.WorkBook | null, bookType: BookSource = model.source): Uint8Array<ArrayBuffer> {
  if (bookType === "csv" || bookType === "tsv") {
    const sheet = model.sheets[0]!;
    const text = Papa.unparse(
      sheet.rows.map((r) => Array.from({ length: r.length }, (_, i) => display(r[i] ?? null))),
      { delimiter: bookType === "tsv" ? "\t" : (model.delimiter ?? ","), newline: "\n" },
    );
    return new TextEncoder().encode(text + "\n");
  }
  const opened = base ? OPENED.get(base) : undefined;
  if (bookType === "xlsx" && opened && model.sheets.some((s) => s.src)) {
    const saved = saveInPlace(ORIGINALS.get(base!)!, opened.sheets, model, opened.src);
    if (!model.sheets.some((s) => s.charts?.length)) return saved as Uint8Array<ArrayBuffer>;
    const withCharts = keepDrawings({}, saved, model.sheets);
    if (!withCharts) throw new Error("The new chart couldn't be added to this file.");
    return withCharts as Uint8Array<ArrayBuffer>;
  }
  const wb = XLSX.utils.book_new();
  for (const sheet of model.sheets) {
    const ws: XLSX.WorkSheet = {};
    let maxC = 0;
    sheet.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (!cell) return;
        const out: XLSX.CellObject = cell.v === null ? { t: "z" } : typeof cell.v === "number" ? { t: "n", v: cell.v } : typeof cell.v === "boolean" ? { t: "b", v: cell.v } : { t: "s", v: cell.v };
        if (cell.f) out.f = bookType === "xlsx" ? storedFormula(cell.f) : cell.f;
        if (cell.z) out.z = cell.z;
        if (cell.c) out.c = cell.c as XLSX.Comments;
        if (cell.l) out.l = cell.l as XLSX.Hyperlink;
        ws[XLSX.utils.encode_cell({ r, c })] = out;
        maxC = Math.max(maxC, c);
      });
    });
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, sheet.rows.length - 1), c: maxC } });
    const old = base?.Sheets[sheet.origin ?? sheet.name];
    if (old?.["!merges"] && sheet.merges) ws["!merges"] = old["!merges"];
    if (old?.["!cols"]) ws["!cols"] = old["!cols"];
    else if (sheet.widths) ws["!cols"] = sheet.widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  if (base?.Workbook?.Names) wb.Workbook = { Names: base.Workbook.Names };
  if (base?.Props) wb.Props = base.Props;
  const out = new Uint8Array(XLSX.write(wb, { type: "array", bookType: bookType === "xls" ? "biff8" : bookType, compression: true }) as ArrayBuffer);
  if (bookType !== "xlsx") return out;
  const patched = patchXlsx(out, model.sheets);
  const original = base ? ORIGINALS.get(base) : undefined;
  const files = original ? unzipSync(original) : {};
  const drawn = hasDrawings(files) || model.sheets.some((s) => s.charts?.length) ? (keepDrawings(files, patched, model.sheets) ?? patched) : patched;
  // Rebuilt from an .xlsm: marked as one again, or Excel would refuse the file for not matching its name.
  return (original && isMacroBook(original) ? macroBook(drawn, true) : drawn) as Uint8Array<ArrayBuffer>;
}

const PLAIN_BOOK = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const MACRO_BOOK = "application/vnd.ms-excel.sheet.macroEnabled.main+xml";
const TYPES = "[Content_Types].xml";

export function isMacroBook(bytes: Uint8Array): boolean {
  const types = unzipSync(bytes, { filter: (f) => f.name === TYPES })[TYPES];
  return types ? strFromU8(types).includes(MACRO_BOOK) : false;
}

/** Marks a workbook as one that may hold macros (.xlsm), or takes the macros out so it's a plain .xlsx. */
export function macroBook(bytes: Uint8Array, on: boolean): Uint8Array<ArrayBuffer> {
  const files = unzipSync(bytes);
  let types = strFromU8(files[TYPES]!);
  if (on) types = types.replace(PLAIN_BOOK, MACRO_BOOK);
  else {
    types = types.replace(MACRO_BOOK, PLAIN_BOOK).replace(/<Override\b[^>]*(?:vbaProject|vbaData)[^>]*\/>/gi, "");
    for (const name of Object.keys(files)) if (/vba(Project|Data)/i.test(name)) delete files[name];
    for (const name of Object.keys(files).filter((n) => /^xl\/_rels\/.*\.rels$/.test(n))) files[name] = strToU8(strFromU8(files[name]!).replace(/<Relationship\b[^>]*vbaProject[^>]*\/>/gi, ""));
  }
  files[TYPES] = strToU8(types);
  return zipSync(files) as Uint8Array<ArrayBuffer>;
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
  const shifted = shiftRefs(rows, "row", at, 1);
  return [...shifted.slice(0, at), [], ...shifted.slice(at)];
}

export function deleteRow(rows: Row[], at: number): Row[] {
  return shiftRefs(rows, "row", at, -1).filter((_, i) => i !== at);
}

export function insertColumn(rows: Row[], at: number): Row[] {
  return shiftRefs(rows, "col", at, 1).map((r) => (r.length > at ? [...r.slice(0, at), null, ...r.slice(at)] : r));
}

export function deleteColumn(rows: Row[], at: number): Row[] {
  return shiftRefs(rows, "col", at, -1).map((r) => (r.length > at ? [...r.slice(0, at), ...r.slice(at + 1)] : r));
}

export function columnCount(rows: Row[]): number {
  let n = 0;
  for (const r of rows) n = Math.max(n, r.length);
  return n;
}

/**
 * Recalculates every formula on the sheet that the engine supports, in dependency order.
 * Formulas it can't calculate keep their last result, and other cells read that result.
 * Rows that don't change keep their identity.
 */
export function recalc(rows: Row[], other?: (sheet: string) => Row[] | undefined, self?: string): Row[] {
  const memo = new Map<number, CellValue | { err: string }>();
  const busy = new Set<number>();
  const results = new Map<number, CellValue>();
  const key = (r: number, c: number) => r * 20_000 + c;
  const get = (r: number, c: number, sheet?: string): CellValue | { err: string } => {
    if (sheet !== undefined && sheet.toLowerCase() !== self?.toLowerCase()) {
      if (!other) throw new Unsupported("References to other sheets aren't calculated here");
      const src = other(sheet);
      if (!src) return { err: "#REF!" };
      return src[r]?.[c]?.v ?? null;
    }
    const cell = rows[r]?.[c];
    if (!cell) return null;
    if (!cell.f) return cell.v;
    const k = key(r, c);
    const hit = memo.get(k);
    if (hit !== undefined) return hit;
    if (busy.has(k)) return { err: "#CYCLE!" };
    busy.add(k);
    let out: CellValue | { err: string };
    try {
      out = evaluate(cell.f, get as never);
      results.set(k, typeof out === "object" && out !== null ? out.err : out);
    } catch (e) {
      if (!(e instanceof Unsupported)) throw e;
      out = cell.v;
    }
    busy.delete(k);
    memo.set(k, out);
    return out;
  };
  let changed = false;
  const next = rows.map((row, r) => {
    let copy: Row | null = null;
    row.forEach((cell, c) => {
      if (!cell?.f) return;
      get(r, c);
      const k = key(r, c);
      if (!results.has(k)) return;
      const v = results.get(k)!;
      if (v === cell.v) return;
      copy ??= row.slice();
      copy[c] = { ...cell, v };
    });
    if (copy) changed = true;
    return copy ?? row;
  });
  return changed ? next : rows;
}

/**
 * Recalculates a workbook after a change on sheet `first`: that sheet, then the others, so formulas
 * that read another sheet (Sheet2!A1, 'My sheet'!B2:B9) see the new values. Passes repeat until
 * nothing changes, so chains across sheets (Sheet3 reads Sheet2, which reads Sheet1) settle in any
 * sheet order; a loop between sheets stops after a bounded number of passes.
 */
export function recalcBook(book: BookModel, first: number): BookModel {
  const sheets = book.sheets.slice();
  const other = (name: string) => sheets.find((s) => s.name.toLowerCase() === name.toLowerCase())?.rows;
  const order = [first, ...sheets.map((_, i) => i).filter((i) => i !== first)];
  const linked = new Set(sheets.flatMap((s, i) => (s.rows.some((r) => r.some((c) => c?.f?.includes("!"))) ? [i] : [])));
  let changed = false;
  for (let pass = 0, dirty = true; dirty && pass <= sheets.length; pass++) {
    dirty = false;
    for (const i of order) {
      const s = sheets[i];
      if (!s || !(linked.has(i) || (pass === 0 && i === first))) continue;
      const rows = recalc(s.rows, other, s.name);
      if (rows !== s.rows) {
        sheets[i] = { ...s, rows };
        changed = dirty = true;
      }
    }
  }
  return changed ? { ...book, sheets } : book;
}

/**
 * After rows or columns were inserted or deleted on sheet `index` (its own formulas already moved),
 * moves references to that sheet written with its name, on every sheet: Sheet1!A5 becomes Sheet1!A6.
 */
export function shiftSheetRefs(book: BookModel, index: number, moves: { axis: "row" | "col"; at: number; count: number }[]): BookModel {
  const name = book.sheets[index]?.name;
  if (!name || !moves.length) return book;
  let changed = false;
  const sheets = book.sheets.map((s) => {
    if (!s.rows.some((r) => r.some((c) => c?.f?.includes("!")))) return s;
    const rows = s.rows.map((row) => {
      if (!row.some((c) => c?.f?.includes("!"))) return row;
      return row.map((c) => {
        if (!c?.f?.includes("!")) return c;
        const f = moves.reduce((acc, m) => shiftFormula(acc, m.axis, m.at, m.count, { sheet: name, plain: false }), c.f);
        if (f === c.f) return c;
        changed = true;
        return { ...c, f };
      });
    });
    return { ...s, rows };
  });
  return changed ? { ...book, sheets } : book;
}

/** Moves formula references after inserting (count > 0) or deleting (count < 0) rows or columns. */
export function shiftRefs(rows: Row[], axis: "row" | "col", at: number, count: number): Row[] {
  return rows.map((row) => {
    if (!row.some((c) => c?.f)) return row;
    return row.map((c) => (c?.f ? { ...c, f: shiftFormula(c.f, axis, at, count) } : c));
  });
}

/** A cell's note (Excel comment) as plain text, or "" when there is none. */
export function noteText(cell: Cell | null): string {
  const c = cell?.c;
  if (!Array.isArray(c)) return "";
  return c
    .map((x: unknown) => (typeof x === "object" && x !== null && "t" in x ? String((x as { t: unknown }).t ?? "") : ""))
    .filter(Boolean)
    .join("\n");
}

/** Sets or removes a cell's note. An empty cell with no note left is removed. */
export function withNote(cell: Cell | null, text: string): Cell | null {
  const t = text.trim();
  const base: Cell = cell ? { ...cell } : { v: null };
  if (t) base.c = Object.assign([{ a: "Crate", t }], { hidden: true });
  else delete base.c;
  return base.v === null && !base.f && !base.c && !base.l && !base.st ? null : base;
}

const BAD_SHEET = /[\\/?*[\]:]/;

/** Why a sheet name can't be used, or null when it can. Excel's rules: 1–31 characters, unique, none of \ / ? * [ ] : */
export function sheetNameProblem(name: string, others: string[]): string | null {
  const n = name.trim();
  if (!n) return "Give the sheet a name.";
  if (n.length > 31) return "Sheet names can be at most 31 characters.";
  if (BAD_SHEET.test(n)) return "Sheet names can't contain \\ / ? * [ ] or :";
  if (n.startsWith("'") || n.endsWith("'")) return "Sheet names can't start or end with an apostrophe.";
  if (others.some((o) => o.toLowerCase() === n.toLowerCase())) return "Another sheet already has that name.";
  return null;
}
