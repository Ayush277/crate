import { colLetters } from "@/lib/sheets/formula";
import { display, type BookModel, type Cell } from "@/lib/sheets/book";

/**
 * Differences between two versions of a file: line or paragraph changes for text and documents
 * (with word-level detail inside a changed paragraph), and cell changes for spreadsheets.
 */

export type LineOp = { t: "same" | "add" | "del"; text: string };

/** Longest-common-subsequence work is capped; past it, the changed middle is shown as removed then added. */
const MAX_CELLS = 4_000_000;

export function diffSeq(a: readonly string[], b: readonly string[]): LineOp[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const head: LineOp[] = a.slice(0, start).map((text) => ({ t: "same", text }));
  const tail: LineOp[] = a.slice(endA).map((text) => ({ t: "same", text }));
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  let mid: LineOp[];
  if (!x.length) mid = y.map((text) => ({ t: "add", text }));
  else if (!y.length) mid = x.map((text) => ({ t: "del", text }));
  else if (x.length * y.length > MAX_CELLS) mid = [...x.map((text): LineOp => ({ t: "del", text })), ...y.map((text): LineOp => ({ t: "add", text }))];
  else {
    const n = x.length;
    const m = y.length;
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
    mid = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (x[i] === y[j]) {
        mid.push({ t: "same", text: x[i]! });
        i++;
        j++;
      } else if (L[i + 1]![j]! >= L[i]![j + 1]!) mid.push({ t: "del", text: x[i++]! });
      else mid.push({ t: "add", text: y[j++]! });
    }
    while (i < n) mid.push({ t: "del", text: x[i++]! });
    while (j < m) mid.push({ t: "add", text: y[j++]! });
  }
  return [...head, ...mid, ...tail];
}

export type Row = { t: "same"; text: string } | { t: "add"; text: string } | { t: "del"; text: string } | { t: "change"; before: string; after: string; words: LineOp[] };

/** Pairs a removed paragraph with the added one right after it as a change, with a word-level diff. */
export function diffRows(a: readonly string[], b: readonly string[]): Row[] {
  const ops = diffSeq(a, b);
  const out: Row[] = [];
  for (let i = 0; i < ops.length; i++) {
    const dels: string[] = [];
    const adds: string[] = [];
    while (ops[i]?.t === "del") dels.push(ops[i++]!.text);
    while (ops[i]?.t === "add") adds.push(ops[i++]!.text);
    const pairs = Math.min(dels.length, adds.length);
    for (let k = 0; k < pairs; k++) out.push({ t: "change", before: dels[k]!, after: adds[k]!, words: diffSeq(tokens(dels[k]!), tokens(adds[k]!)) });
    for (const d of dels.slice(pairs)) out.push({ t: "del", text: d });
    for (const a2 of adds.slice(pairs)) out.push({ t: "add", text: a2 });
    if (i < ops.length) out.push(ops[i] as Row);
  }
  return out;
}

const tokens = (s: string) => s.split(/(\s+)/).filter(Boolean);

export function summarize(rows: readonly Row[]): { added: number; removed: number; changed: number } {
  return { added: rows.filter((r) => r.t === "add").length, removed: rows.filter((r) => r.t === "del").length, changed: rows.filter((r) => r.t === "change").length };
}

export interface CellChange {
  sheet: string;
  ref: string;
  before: string;
  after: string;
}

const cellText = (c: Cell | null | undefined) => (c?.f ? `=${c.f} → ${display(c)}` : display(c ?? null));

/** Changed cells, and sheets added or removed, in reading order. At most `limit` changes are listed. */
export function diffBooks(a: BookModel, b: BookModel, limit = 1000): { changes: CellChange[]; total: number; sheetsAdded: string[]; sheetsRemoved: string[] } {
  const byName = (m: BookModel) => new Map(m.sheets.map((s) => [s.name.toLowerCase(), s]));
  const A = byName(a);
  const B = byName(b);
  const changes: CellChange[] = [];
  let total = 0;
  for (const sb of b.sheets) {
    const sa = A.get(sb.name.toLowerCase());
    if (!sa) continue;
    const rows = Math.max(sa.rows.length, sb.rows.length);
    for (let r = 0; r < rows; r++) {
      const ra = sa.rows[r] ?? [];
      const rb = sb.rows[r] ?? [];
      const cols = Math.max(ra.length, rb.length);
      for (let c = 0; c < cols; c++) {
        const before = cellText(ra[c]);
        const after = cellText(rb[c]);
        if (before === after) continue;
        total++;
        if (changes.length < limit) changes.push({ sheet: sb.name, ref: `${colLetters(c)}${r + 1}`, before, after });
      }
    }
  }
  return { changes, total, sheetsAdded: b.sheets.filter((s) => !A.has(s.name.toLowerCase())).map((s) => s.name), sheetsRemoved: a.sheets.filter((s) => !B.has(s.name.toLowerCase())).map((s) => s.name) };
}
