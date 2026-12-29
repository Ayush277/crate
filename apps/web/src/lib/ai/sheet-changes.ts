import { z } from "zod";
import { columnCount, deleteRow, display, isDateCell, parseInput, recalcBook, setCell, shiftSheetRefs, type BookModel, type Cell, type Row } from "@/lib/sheets/book";
import { CHART_COLOURS, chartData } from "@/lib/sheets/chart";
import { colIndex, colLetters, moveFormula, supported } from "@/lib/sheets/formula";
import { formatBlock } from "@/lib/sheets/range";
import { styleBlock } from "@/lib/sheets/styles";
import { cellAt, type Spot } from "@/lib/spot";
import { filled, headerRow, plainNumber, tableBody as body, typedBook } from "@/lib/sheets/table";
import { findSheet, type Reading } from "./reading";

/** What an AI may ask for on a sheet. It names cells and formulas; Crate does every sum. */
export const sheetChange = z.union([
  z.object({ do: z.literal("set"), cell: z.string(), to: z.string() }),
  z.object({ do: z.literal("fill"), range: z.string(), formula: z.string() }),
  z.object({ do: z.literal("column"), sheet: z.string().optional(), header: z.string(), formula: z.string() }),
  z.object({ do: z.literal("summary"), sheet: z.string().optional(), name: z.string(), by: z.string(), period: z.enum(["day", "month", "year"]).nullish(), of: z.array(z.string()).max(8), work: z.enum(["sum", "count", "average"]).catch("sum") }),
  z.object({ do: z.literal("table"), name: z.string(), rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))).min(1).max(500) }),
  z.object({ do: z.literal("sort"), sheet: z.string().optional(), by: z.string(), order: z.enum(["up", "down"]).catch("up") }),
  z.object({ do: z.literal("remove_rows"), sheet: z.string().optional(), rows: z.array(z.number().int().positive()).min(1).max(500) }),
  z.object({ do: z.literal("numbers"), range: z.string() }),
  z.object({ do: z.literal("look"), range: z.string(), as: z.enum(["bold", "yellow", "red", "green", "money", "number", "percent", "date"]) }),
  z.object({ do: z.literal("chart"), range: z.string(), kind: z.enum(["column", "bar", "line", "pie", "area"]).catch("column"), title: z.string().catch("") }),
]);
export type SheetChange = z.infer<typeof sheetChange>;

export interface Shown {
  /** What it does, in a few words. */
  label: string;
  before?: string;
  after?: string;
  spot?: Spot;
}

const HEAD = { b: true, fill: "#E8EEFC" } as const;
const quote = (name: string) => (/^[A-Za-z_][\w.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
const list = (cells: (Cell | null)[]) => `${cells.slice(0, 4).map((c) => display(c) || "–").join(", ")}${cells.length > 4 ? "…" : ""}`;

function sheetAt(book: BookModel, name: string | undefined): number {
  const i = findSheet(book, name);
  if (i < 0) throw new Error(`There's no sheet called “${name}”.`);
  return i;
}
/** "Sheet1!B2:B9" as a sheet and a block. */
function place(book: BookModel, range: string) {
  const m = /^(?:(.+)!)?([^!]+)$/.exec(range.trim());
  const at = m ? cellAt(m[2]!) : null;
  if (!m || !at) throw new Error(`“${range}” isn't a place on the sheet.`);
  return { i: sheetAt(book, m[1]), ...at, cell: m[2]!.replace(/\$/g, "").toUpperCase() };
}
/** A column by its letter, or by its name in the header row. */
function columnOf(rows: Row[], name: string, head: number | null): number {
  const t = name.trim();
  const named = head === null ? -1 : (rows[head] ?? []).findIndex((c) => display(c).trim().toLowerCase() === t.toLowerCase());
  if (named >= 0) return named;
  if (/^[A-Z]{1,3}$/i.test(t) && colIndex(t) < columnCount(rows)) return colIndex(t);
  throw new Error(`There's no column called “${name}”.`);
}
/** Many cells at once, without copying the sheet for each. */
function setMany(rows: Row[], r1: number, r2: number, c1: number, c2: number, make: (r: number, c: number, prev: Cell | null) => Cell | null): Row[] {
  const next = rows.slice();
  for (let r = r1; r <= r2; r++) {
    while (next.length <= r) next.push([]);
    const row = (next[r] ?? []).slice();
    while (row.length <= c2) row.push(null);
    for (let c = c1; c <= c2; c++) row[c] = make(r, c, row[c] ?? null);
    next[r] = row;
  }
  return next;
}
/** The last row worth touching in a range like C2:C1048576. */
const lastOf = (rows: Row[], r2: number) => Math.min(r2, Math.max(0, rows.length - 1));
function checkFormula(f: string): string {
  const t = f.trim().replace(/^=/, "");
  if (!supported(t)) throw new Error(`Crate can't work out =${t.slice(0, 80)}.`);
  return t;
}
const typed = (text: string, prev: Cell | null, book: BookModel): Cell | null => {
  if (text.trim().startsWith("=")) checkFormula(text.trim());
  return parseInput(text.trim(), prev, book.source);
};
function newName(book: BookModel, wanted: string): string {
  const base = wanted.replace(/[[\]*?:/\\]/g, " ").trim().slice(0, 28) || "New sheet";
  const taken = new Set(book.sheets.map((s) => s.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}
const withRows = (book: BookModel, i: number, rows: Row[], more: Partial<BookModel["sheets"][number]> = {}): BookModel => ({ ...book, sheets: book.sheets.map((s, k) => (k === i ? { ...s, ...more, rows } : s)) });
const plainBook = (book: BookModel) => book.source === "csv" || book.source === "tsv";
const needBook = (book: BookModel, what: string) => {
  if (plainBook(book)) throw new Error(`A CSV file holds one plain table, so it can't have ${what}. Save it as an Excel file first.`);
};

const DAY = 86_400_000;
const EPOCH = Date.UTC(1899, 11, 30);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Totals for each group or month, as formulas on the original rows, so they stay right when the rows change. */
function summary(book: BookModel, c: Extract<SheetChange, { do: "summary" }>): { book: BookModel; shown: Shown } {
  needBook(book, "a second sheet");
  const i = sheetAt(book, c.sheet);
  const s = book.sheets[i]!;
  const head = headerRow(s.rows);
  const { from, to } = body(s.rows, head);
  const by = columnOf(s.rows, c.by, head);
  const of = c.work === "count" ? [] : c.of.map((x) => columnOf(s.rows, x, head));
  if (c.work !== "count" && !of.length) throw new Error("It didn't say which column to add up.");
  const q = quote(s.name);
  const ref = (col: number) => `${q}!$${colLetters(col)}$${from + 1}:$${colLetters(col)}$${to + 1}`;
  const name = (col: number) => (head === null ? "" : display(s.rows[head]?.[col] ?? null)) || `Column ${colLetters(col)}`;
  const cells = s.rows.slice(from, to + 1).map((r) => r[by] ?? null).filter((x): x is Cell => x !== null && x.v !== null && x.v !== "");
  const text = of.filter((col) => s.rows.slice(from, to + 1).some((r) => typeof r[col]?.v === "string" && plainNumber(r[col]!.v) !== null));
  if (text.length) throw new Error(`The numbers in “${name(text[0]!)}” are stored as text, so they can't be added up yet. Ask to turn them into numbers first.`);

  const groups: { label: Cell; when: (r: number) => string }[] = [];
  if (c.period) {
    if (!cells.every(isDateCell)) throw new Error(`Some of “${name(by)}” aren't real dates, so they can't be grouped by ${c.period}.`);
    const starts = new Set(cells.map((x) => {
      const d = new Date(EPOCH + Math.floor(Number(x.v)) * DAY);
      return c.period === "day" ? d.getTime() : Date.UTC(d.getUTCFullYear(), c.period === "month" ? d.getUTCMonth() : 0, 1);
    }));
    for (const t of [...starts].sort((a, b) => a - b)) {
      const d = new Date(t);
      const end = c.period === "day" ? new Date(t + DAY) : c.period === "month" ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)) : new Date(Date.UTC(d.getUTCFullYear() + 1, 0, 1));
      const at = (x: Date) => `DATE(${x.getUTCFullYear()},${x.getUTCMonth() + 1},${x.getUTCDate()})`;
      const label = c.period === "year" ? String(d.getUTCFullYear()) : `${c.period === "day" ? `${d.getUTCDate()} ` : ""}${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
      groups.push({ label: { v: label }, when: () => `${ref(by)},">="&${at(d)},${ref(by)},"<"&${at(end)}` });
    }
  } else {
    const seen = new Map<string, Cell>();
    for (const x of cells) seen.set(display(x).trim().toLowerCase(), x);
    for (const x of [...seen.values()].sort((a, b) => display(a).localeCompare(display(b), undefined, { numeric: true }))) groups.push({ label: { v: x.v, ...(x.z ? { z: x.z } : {}) }, when: (r) => `${ref(by)},$A$${r}` });
  }
  if (!groups.length) throw new Error(`“${name(by)}” has nothing in it.`);
  const fmt = (col: number) => s.rows.slice(from, to + 1).map((r) => r[col]?.z).find((x) => x && x !== "General");
  const word = c.work === "average" ? "Average" : "Total";
  const rows: Row[] = [[{ v: c.period ? { day: "Day", month: "Month", year: "Year" }[c.period] : name(by), st: HEAD }, ...(c.work === "count" ? [{ v: "How many", st: { ...HEAD, h: "right" as const } }] : of.map((col) => ({ v: /^(total|average|sum)\b/i.test(name(col)) ? name(col) : `${word} ${name(col)}`, st: { ...HEAD, h: "right" as const } })))]];
  groups.forEach((g, k) => {
    const r = k + 2;
    rows.push([g.label, ...(c.work === "count" ? [{ v: null, f: `COUNTIFS(${g.when(r)})` }] : of.map((col): Cell => ({ v: null, f: `${c.work === "average" ? "AVERAGEIFS" : "SUMIFS"}(${ref(col)},${g.when(r)})`, ...(fmt(col) ? { z: fmt(col)! } : {}) })))]);
  });
  if (c.work !== "average") rows.push([{ v: "Total", st: { b: true, bd: { t: { w: "thin" } } } }, ...Array.from({ length: rows[0]!.length - 1 }, (_, k): Cell => ({ v: null, f: `SUM(${colLetters(k + 1)}2:${colLetters(k + 1)}${groups.length + 1})`, ...(of[k] !== undefined && fmt(of[k]!) ? { z: fmt(of[k]!)! } : {}), st: { b: true, bd: { t: { w: "thin" } } } }))]);
  const sheet = newName(book, c.name);
  const next = recalcBook({ ...book, sheets: [...book.sheets, { name: sheet, rows, merges: 0 }] }, book.sheets.length);
  const done = next.sheets.at(-1)!.rows;
  return { book: next, shown: { label: `New sheet “${sheet}”`, after: done.slice(1).map((r) => `${display(r[0] ?? null)}: ${r.slice(1).map((x) => display(x)).join(", ")}`).slice(0, 14).join("\n"), spot: { cell: "A1", sheet } } };
}

/** Changes a CSV file can hold itself. Anything more needs an Excel copy. */
const PLAIN = (c: SheetChange) => (c.do === "set" && !c.to.trim().startsWith("=")) || c.do === "sort" || c.do === "remove_rows";
/** Old Excel and ODS files are never written over; CSV only when a plain table can hold the change. */
export const needsCopy = (formatId: string, lossy: boolean | undefined, changes: readonly SheetChange[]): boolean => (formatId === "xlsx" ? !!lossy : formatId === "csv" || formatId === "tsv" ? !changes.every(PLAIN) : true);
/** The workbook the changes go into, from the file as it was read. */
export const bookToChange = (r: Pick<Reading, "book" | "raw">, copy: boolean): BookModel => (copy ? { ...(r.raw ? typedBook(r.raw) : r.book!), source: "xlsx" } : (r.raw ?? r.book!));

/** Puts one change into the workbook, and says what it did. Throws in plain words when it can't. */
export function changeSheet(book: BookModel, c: SheetChange): { book: BookModel; shown: Shown } {
  const spot = (i: number, cell: string): Spot => ({ cell, sheet: book.sheets[i]!.name, ...(book.sheets.length > 1 ? {} : { only: true }) });
  switch (c.do) {
    case "set": {
      const p = place(book, c.cell);
      const s = book.sheets[p.i]!;
      const prev = s.rows[p.r]?.[p.c] ?? null;
      const cell = typed(c.to, prev, book);
      const next = recalcBook(withRows(book, p.i, setCell(s.rows, p.r, p.c, cell)), p.i);
      const now = next.sheets[p.i]!.rows[p.r]?.[p.c] ?? null;
      return { book: next, shown: { label: p.cell, before: display(prev), after: cell?.f ? `${display(now)}  (=${cell.f})` : display(now), spot: spot(p.i, p.cell) } };
    }
    case "fill": {
      needBook(book, "formulas");
      const p = place(book, c.range);
      const f = checkFormula(c.formula);
      const rows = setMany(book.sheets[p.i]!.rows, p.r, Math.min(p.r2, p.r + 50_000), p.c, p.c2, (r, col, prev) => ({ ...(prev ?? {}), v: null, f: moveFormula(f, r - p.r, col - p.c) }));
      const next = recalcBook(withRows(book, p.i, rows), p.i);
      return { book: next, shown: { label: `${p.cell}, ${p.r2 - p.r + 1} rows`, before: list(book.sheets[p.i]!.rows.slice(p.r, p.r2 + 1).map((r) => r[p.c] ?? null)), after: `${list(next.sheets[p.i]!.rows.slice(p.r, p.r2 + 1).map((r) => r[p.c] ?? null))}  (=${f})`, spot: spot(p.i, p.cell) } };
    }
    case "column": {
      needBook(book, "formulas");
      const i = sheetAt(book, c.sheet);
      const s = book.sheets[i]!;
      const head = headerRow(s.rows);
      const { from, to } = body(s.rows, head);
      const col = columnCount(s.rows);
      const f = checkFormula(c.formula);
      // Its formula is written for the first row under the header.
      const like = head === null ? null : (s.rows[head]?.[col - 1] ?? null);
      const named = head === null ? s.rows : setCell(s.rows, head, col, { v: c.header, ...(like?.st ? { st: like.st } : {}) });
      // It looks like the column it's worked out from: money stays money.
      const of = cellAt(/(?<![!\w])\$?[A-Z]{1,3}\$?\d+(?![\w(])/i.exec(f)?.[0] ?? "");
      const z = of ? s.rows[of.r]?.[of.c]?.z : undefined;
      const rows = setMany(named, from, to, col, col, (r) => (filled(s.rows[r]) ? { v: null, f: moveFormula(f, r - from, 0), ...(z ? { z } : {}) } : null));
      const next = recalcBook(withRows(book, i, rows), i);
      const L = colLetters(col);
      return { book: next, shown: { label: `New column “${c.header}” in ${L}`, after: `${list(next.sheets[i]!.rows.slice(from, to + 1).map((r) => r[col] ?? null))}  (=${f})`, spot: spot(i, `${L}${(head ?? 0) + 1}`) } };
    }
    case "summary":
      return summary(book, c);
    case "table": {
      needBook(book, "a second sheet");
      const rows = c.rows.map((r, y): Row => r.map((v) => (v === null || v === "" ? null : y === 0 ? { v, st: HEAD } : typeof v === "number" ? { v } : typed(v, null, book))));
      const name = newName(book, c.name);
      const next = recalcBook({ ...book, sheets: [...book.sheets, { name, rows, merges: 0 }] }, book.sheets.length);
      return { book: next, shown: { label: `New sheet “${name}”, ${rows.length} rows`, after: next.sheets.at(-1)!.rows.slice(0, 8).map((r) => r.map((x) => display(x)).join(" · ")).join("\n"), spot: { cell: "A1", sheet: name } } };
    }
    case "sort": {
      const i = sheetAt(book, c.sheet);
      const s = book.sheets[i]!;
      if (s.merges) throw new Error("This sheet has merged cells, so its rows can't be sorted.");
      const head = headerRow(s.rows);
      const { from, to } = body(s.rows, head);
      const col = columnOf(s.rows, c.by, head);
      const dir = c.order === "down" ? -1 : 1;
      const key = (r: number) => (plainBook(book) ? (plainNumber(s.rows[r]?.[col]?.v) ?? s.rows[r]?.[col]?.v) : s.rows[r]?.[col]?.v) ?? null;
      const order = Array.from({ length: to - from + 1 }, (_, k) => from + k).sort((a, b) => {
        const x = key(a);
        const y = key(b);
        if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" })) * dir || a - b;
      });
      const rows = s.rows.map((row, r) => (r < from || r > to ? row : (s.rows[order[r - from]!] ?? []).map((x) => (x?.f ? { ...x, f: moveFormula(x.f, r - order[r - from]!, 0) } : x))));
      const next = recalcBook(withRows(book, i, rows), i);
      const cells = (b: BookModel) => list(b.sheets[i]!.rows.slice(from, to + 1).map((r) => r[col] ?? null));
      return { book: next, shown: { label: `Sort ${to - from + 1} rows by “${head === null ? colLetters(col) : display(s.rows[head]?.[col] ?? null)}”`, before: cells(book), after: cells(next), spot: spot(i, `${colLetters(col)}${from + 1}`) } };
    }
    case "remove_rows": {
      const i = sheetAt(book, c.sheet);
      const s = book.sheets[i]!;
      if (s.merges) throw new Error("This sheet has merged cells, so rows can't be removed here.");
      const gone = [...new Set(c.rows)].filter((n) => n <= s.rows.length).sort((a, b) => b - a);
      if (!gone.length) throw new Error("Those rows aren't on the sheet.");
      const moves = gone.map((n) => ({ axis: "row" as const, at: n - 1, count: -1 }));
      const rows = gone.reduce((r, n) => deleteRow(r, n - 1), s.rows);
      const next = recalcBook(shiftSheetRefs(withRows(book, i, rows, s.src ? { moved: [...(s.moved ?? []), ...moves] } : {}), i, moves), i);
      const up = [...gone].reverse();
      return { book: next, shown: { label: gone.length === 1 ? `Remove row ${gone[0]}` : `Remove ${gone.length} rows`, before: up.slice(0, 8).map((n) => `${n}: ${(s.rows[n - 1] ?? []).map((x) => display(x)).filter(Boolean).join(" · ")}`).join("\n") + (gone.length > 8 ? "\n…" : ""), after: "", spot: spot(i, `A${up[0]}`) } };
    }
    case "numbers": {
      needBook(book, "numbers and text apart");
      const p = place(book, c.range);
      const s = book.sheets[p.i]!;
      let n = 0;
      const rows = setMany(s.rows, p.r, lastOf(s.rows, p.r2), p.c, p.c2, (_r, _c, prev) => {
        const v = typeof prev?.v === "string" && !prev.f ? plainNumber(prev.v) : null;
        if (v === null) return prev;
        n++;
        return { ...prev, v };
      });
      if (!n) throw new Error(`${p.cell} has no numbers stored as text.`);
      return { book: recalcBook(withRows(book, p.i, rows), p.i), shown: { label: `${p.cell}`, after: `${n} ${n === 1 ? "number" : "numbers"} stored as text can now be added up`, spot: spot(p.i, p.cell) } };
    }
    case "look": {
      const p = place(book, c.range);
      needBook(book, "colours or number formats");
      const rows = book.sheets[p.i]!.rows;
      const b = { rows: Array.from({ length: Math.max(1, lastOf(rows, p.r2) - p.r + 1) }, (_, k) => p.r + k), c1: p.c, c2: p.c2 };
      const fills = { yellow: "#FFF2B3", red: "#FFD6D1", green: "#D3F2DC" } as const;
      const z = { money: '"₹"#,##0.00', number: "#,##0.00", percent: "0.0%", date: "dd mmm yyyy" } as const;
      const next = c.as === "bold" ? styleBlock(rows, b, (st) => ({ ...st, b: true })) : c.as in fills ? styleBlock(rows, b, (st) => ({ ...st, fill: fills[c.as as keyof typeof fills] })) : formatBlock(rows, b, z[c.as as keyof typeof z]);
      return { book: withRows(book, p.i, next), shown: { label: p.cell, after: { bold: "Bold", yellow: "Marked yellow", red: "Marked red", green: "Marked green", money: "Shown as money", number: "Shown with two decimals", percent: "Shown as a percentage", date: "Shown as a date" }[c.as], spot: spot(p.i, p.cell) } };
    }
    case "chart": {
      needBook(book, "a chart");
      const p = place(book, c.range);
      const s = book.sheets[p.i]!;
      const d = chartData(s.rows, { rows: Array.from({ length: Math.max(1, lastOf(s.rows, p.r2) - p.r + 1) }, (_, k) => p.r + k), c1: p.c, c2: p.c2 });
      if (!d?.src) throw new Error(`There are no numbers in ${p.cell} to draw.`);
      const chart = { kind: c.kind, title: c.title, r1: d.src.r1, r2: d.src.r2, headerRow: d.src.headerRow, labelCol: d.src.labelCol, series: d.series.map((x) => ({ col: x.col!, name: x.name, values: x.values })), labels: d.labels, colours: CHART_COLOURS, at: { r: p.r, c: columnCount(s.rows) + 1 } };
      return { book: withRows(book, p.i, s.rows, { charts: [...(s.charts ?? []), chart] }), shown: { label: `New chart${c.title ? ` “${c.title}”` : ""}`, after: `${d.series.map((x) => x.name).join(", ")}, from ${p.cell}`, spot: spot(p.i, `${colLetters(columnCount(s.rows) + 1)}${p.r + 1}`) } };
    }
  }
}
