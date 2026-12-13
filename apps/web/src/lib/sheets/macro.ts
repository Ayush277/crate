import { z } from "zod";
import type { Cell, CellValue, Row } from "./book";

/**
 * Spreadsheet macros: a few lines of JavaScript that receive the sheet's values and return them
 * changed. A macro runs in a sandboxed frame with no network, no storage and no access to Crate,
 * and only ever sees the values of the one sheet you run it on. What it returns is checked and
 * applied as a single undo step. Kept on this device; macros inside Excel files (VBA) never run.
 */

export const MACROS_KEY = "crate.macros.v1";
export const MACRO_TIMEOUT_MS = 5000;
export const MAX_MACRO_ROWS = 100_000;
export const MAX_MACRO_COLS = 2000;
const MAX_CODE = 20_000;

export const macroSchema = z.object({ id: z.string(), name: z.string().min(1).max(80), code: z.string().max(MAX_CODE), updatedAt: z.number().catch(0) });
export type Macro = z.infer<typeof macroSchema>;

const starter = (id: string, name: string, code: string): Macro => ({ id: `starter-${id}`, name, code, updatedAt: 0 });

export const STARTER_MACROS: Macro[] = [
  starter("trim", "Trim spaces", `// Removes spaces at the start and end of every text cell.\nreturn rows.map((row) => row.map((v) => (typeof v === "string" ? v.trim() : v)));`),
  starter("dedupe", "Remove duplicate rows", `// Keeps the first of any rows that are exactly the same (the header row is always kept).\nconst seen = new Set();\nreturn rows.filter((row, i) => {\n  if (i === 0) return true;\n  const key = JSON.stringify(row);\n  if (seen.has(key)) return false;\n  seen.add(key);\n  return true;\n});`),
  starter("fill-down", "Fill blanks from above", `// Fills empty cells with the value above them, in every column.\nconst last = [];\nreturn rows.map((row, i) => row.map((v, c) => {\n  if (v === null || v === "") return i === 0 ? v : (last[c] ?? v);\n  last[c] = v;\n  return v;\n}));`),
  starter("upper", "Uppercase the selected column", `// info.column is the column of the selected cell (0 = A). Row 1 is treated as the header.\nreturn rows.map((row, i) => row.map((v, c) => (i > 0 && c === info.column && typeof v === "string" ? v.toUpperCase() : v)));`),
  starter("number", "Turn number-like text into numbers", `// "1,200" and " 42 " become numbers; other text is left alone.\nreturn rows.map((row) => row.map((v) => {\n  if (typeof v !== "string") return v;\n  const n = Number(v.replace(/,/g, "").trim());\n  return v.trim() !== "" && Number.isFinite(n) ? n : v;\n}));`),
];

const list = z.array(macroSchema.or(z.null()).catch(null)).transform((l) => l.filter((m): m is Macro => m !== null).slice(0, 100));
export function readMacros(raw: string | null): Macro[] {
  if (raw === null) return STARTER_MACROS;
  try {
    const r = list.safeParse(JSON.parse(raw));
    return r.success ? r.data : STARTER_MACROS;
  } catch {
    return STARTER_MACROS;
  }
}

const value = z.union([z.string().max(32_767), z.number(), z.boolean(), z.null()]).catch(null);
const result = z
  .array(z.array(z.unknown()).max(MAX_MACRO_COLS))
  .max(MAX_MACRO_ROWS)
  .transform((rows) => rows.map((r) => r.map((v) => (v === undefined ? null : typeof v === "number" && !Number.isFinite(v) ? null : value.parse(v)))));

/** What the macro returned, as cell values, or why it can't be used. */
export function checkResult(out: unknown): { ok: true; rows: CellValue[][] } | { ok: false; message: string } {
  const r = result.safeParse(out);
  if (r.success) return { ok: true, rows: r.data };
  return { ok: false, message: `A macro must return rows: a list of up to ${MAX_MACRO_ROWS.toLocaleString()} lists of values (text, numbers, true/false or null), each up to ${MAX_MACRO_COLS} long.` };
}

export const valuesOf = (rows: readonly Row[]): CellValue[][] => rows.map((r) => r.map((c) => c?.v ?? null));

/**
 * The sheet after a macro. Cells whose value didn't change keep everything (formulas, styles);
 * changed cells keep their style and number format but become plain values.
 */
export function applyValues(rows: readonly Row[], next: CellValue[][]): { rows: Row[]; changed: number; added: number; removed: number } {
  let changed = 0;
  const out: Row[] = next.map((vals, r) => {
    const old = rows[r] ?? [];
    const width = Math.max(vals.length, old.length);
    const row: Row = [];
    for (let c = 0; c < width; c++) {
      const cell = old[c] ?? null;
      const v = c < vals.length ? vals[c]! : null;
      if ((cell?.v ?? null) === v) {
        row.push(cell);
        continue;
      }
      changed++;
      if (v === null || v === "") row.push(cell?.st || cell?.z ? ({ v: null, ...(cell.st ? { st: cell.st } : {}), ...(cell.z ? { z: cell.z } : {}) } as Cell) : null);
      else row.push({ v, ...(cell?.st ? { st: cell.st } : {}), ...(cell?.z ? { z: cell.z } : {}) } as Cell);
    }
    while (row.length && row.at(-1) === null) row.pop();
    return row;
  });
  return { rows: out, changed, added: Math.max(0, next.length - rows.length), removed: Math.max(0, rows.length - next.length) };
}

/** JavaScript can't contain "</script" inside an inline script tag. */
const inline = (code: string) => code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

const CSP = "default-src 'none'; script-src 'unsafe-inline'";

/** The sandbox page that runs one macro when it's sent the sheet's values. */
export function macroDocument(id: string, code: string): string {
  const runner = `(() => {
  const id = ${JSON.stringify(id)};
  const send = (type, payload) => parent.postMessage({ crate: id, type, payload }, "*");
  const logs = [];
  const show = (v) => { try { return typeof v === "string" ? v : JSON.stringify(v); } catch { return String(v); } };
  console.log = (...a) => { if (logs.length < 200) logs.push(a.map(show).join(" ").slice(0, 500)); };
  addEventListener("message", async (e) => {
    if (e.source !== parent || !e.data || e.data.crate !== id) return;
    const rows = e.data.rows;
    const info = Object.freeze(e.data.info);
    try {
      const out = await (async function (rows, info) {
${inline(code)}
      })(rows, info);
      send("done", { rows: out === undefined ? rows : out, logs });
    } catch (err) {
      send("error", { message: String((err && err.message) || err), logs });
    }
  });
  send("ready");
})();`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"></head><body><script>${runner}</script></body></html>`;
}
