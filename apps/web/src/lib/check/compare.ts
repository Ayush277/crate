import { columnCount, display, type BookModel, type Row } from "@/lib/sheets/book";
import { colLetters } from "@/lib/sheets/formula";
import { headerRow } from "@/lib/sheets/table";
import type { DiffPart } from "@/lib/ai/blocks";
import type { Line } from "@/lib/ai/reading";
import type { Spot } from "@/lib/spot";
import { datesIn } from "./lines";

/** What's different between two versions of a file, however their lines happen to break. No AI. */
export interface Change {
  kind: "amount" | "date" | "words" | "added" | "removed";
  parts: DiffPart[];
  /** Where it is in each version. */
  before?: Spot;
  after?: Spot;
  /** For sheets: the column's name and the cell. */
  label?: string;
}

// ---------- lining two lists up ----------

/** Pairs of places that match, in order: rare runs first, then everything between them. */
export function lineUp(a: readonly string[], b: readonly string[], run = 4): [number, number][] {
  const out: [number, number][] = [];
  const small = (a0: number, a1: number, b0: number, b1: number) => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]);
    const end: [number, number][] = [];
    while (a1 > a0 && b1 > b0 && a[a1 - 1] === b[b1 - 1]) end.push([--a1, --b1]);
    const [n, m] = [a1 - a0, b1 - b0];
    if (n && m && n * m <= 4_000_000) {
      const w = m + 1;
      const t = new Uint16Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[a0 + i] === b[b0 + j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
      let [i, j] = [0, 0];
      while (i < n && j < m) {
        if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]);
        else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) i++;
        else j++;
      }
    }
    out.push(...end.reverse());
  };
  const once = (xs: readonly string[]) => {
    const m = new Map<string, number>();
    for (let i = 0; i + run <= xs.length; i++) {
      const k = xs.slice(i, i + run).join("\n");
      m.set(k, m.has(k) ? -1 : i);
    }
    return m;
  };
  const [ma, mb] = [once(a), once(b)];
  const pairs = [...ma].flatMap(([k, i]): [number, number][] => {
    const j = mb.get(k);
    return i >= 0 && j !== undefined && j >= 0 ? [[i, j]] : [];
  });
  // The longest run of anchors that go forward in both.
  const tails: number[] = [];
  const back = new Array<number>(pairs.length).fill(-1);
  pairs.forEach(([, j], k) => {
    let [lo, hi] = [0, tails.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]!]![1] < j) lo = mid + 1;
      else hi = mid;
    }
    if (lo) back[k] = tails[lo - 1]!;
    tails[lo] = k;
  });
  const anchors: [number, number][] = [];
  for (let k = tails.at(-1) ?? -1; k >= 0; k = back[k]!) anchors.push(pairs[k]!);
  let [i0, j0] = [0, 0];
  for (const [i, j] of anchors.reverse()) {
    if (i < i0 || j < j0) continue;
    small(i0, i, j0, j);
    out.push([i, j]);
    [i0, j0] = [i + 1, j + 1];
  }
  small(i0, a.length, j0, b.length);
  return out;
}

// ---------- words ----------

interface Token {
  text: string;
  key: string;
  line: Line;
  /** The last word of a sentence. */
  stop: boolean;
}
const tokens = (lines: readonly Line[]): Token[] =>
  lines.flatMap((line, i) =>
    line.text
      .split(/\s+/)
      .filter(Boolean)
      .map((text, k, all) => ({
        text,
        key: text.toLowerCase().normalize("NFKC").replace(/(\d),(?=\d)/g, "$1").replace(/^[^\p{L}\p{N}₹$€£%]+|[^\p{L}\p{N}%]+$/gu, ""),
        line,
        stop: /[.!?।]["”')]*$/.test(text) || (k === all.length - 1 && (lines[i + 1]?.text.trim() === "" || /^#/.test(line.text))),
      }))
      .filter((t) => t.key),
  );
const join = (ts: readonly Token[]) => ts.map((t) => t.text).join(" ");
const spotAt = (ts: readonly Token[]): Spot | undefined => {
  const l = ts[0]?.line;
  if (!l) return undefined;
  const same = ts.filter((t) => t.line === l);
  const words = join(same);
  return { ...(l.page ? { page: l.page } : {}), text: words.length > 3 && l.text.includes(words) ? words : l.text.slice(0, 400) };
};
const AMOUNT = /₹|\brs\b|\binr\b|[$€£]|%|\d{1,3}(?:,\d{2,3})+|\d{3,}/i;

export function compareLines(before: readonly Line[], after: readonly Line[]): Change[] {
  const [a, b] = [tokens(before), tokens(after)];
  const same = lineUp(a.map((t) => t.key), b.map((t) => t.key));
  const hunks: { a: [number, number]; b: [number, number] }[] = [];
  let [i, j] = [0, 0];
  for (const [x, y] of [...same, [a.length, b.length] as const]) {
    if (x > i || y > j) {
      const last = hunks.at(-1);
      // A word or two in common between two changes is still one change.
      if (last && i - last.a[1] <= 2 && j - last.b[1] <= 2 && !a.slice(last.a[1], i).some((t) => t.stop)) [last.a[1], last.b[1]] = [x, y];
      else hunks.push({ a: [i, x], b: [j, y] });
    }
    [i, j] = [x + 1, y + 1];
  }
  // Changes in one sentence are shown together, so neither side reads as something it never said.
  const groups: (typeof hunks)[] = [];
  for (const h of hunks) {
    const last = groups.at(-1)?.at(-1);
    const between = last ? b.slice(last.b[1], h.b[0]) : [];
    const closed = last && (a.slice(last.a[0], last.a[1]).at(-1)?.stop || b.slice(last.b[0], last.b[1]).at(-1)?.stop);
    if (last && !closed && between.length <= 16 && groups.at(-1)!.length < 8 && !between.some((t) => t.stop)) groups.at(-1)!.push(h);
    else groups.push([h]);
  }
  return groups.slice(0, 400).map((g): Change => {
    const [first, last] = [g[0]!, g.at(-1)!];
    const out = g.flatMap((h) => a.slice(...h.a));
    const into = g.flatMap((h) => b.slice(...h.b));
    const [ts, start, end] = into.length ? [b, first.b[0], last.b[1]] : [a, first.a[0], last.a[1]];
    // A few words on each side, within the sentence, so the change can be understood.
    let from = start;
    while (from > 0 && start - from < 9 && !ts[from - 1]!.stop) from--;
    let to = end;
    while (to < ts.length && to - end < 9 && !(to > start && ts[to - 1]!.stop)) to++;
    const parts: DiffPart[] = [{ kind: "same", text: from < start ? `${join(ts.slice(from, start))} ` : "" }];
    g.forEach((h, k) => {
      if (k) parts.push({ kind: "same", text: ` ${join(b.slice(g[k - 1]!.b[1], h.b[0]))} ` });
      parts.push({ kind: "out", text: join(a.slice(...h.a)) }, { kind: "in", text: join(b.slice(...h.b)) });
    });
    parts.push({ kind: "same", text: to > end ? ` ${join(ts.slice(end, to))}` : "" });
    const kinds = g.map((h): Change["kind"] => {
      const [o, n] = [join(a.slice(...h.a)), join(b.slice(...h.b))];
      const around = `${join(a.slice(Math.max(0, h.a[0] - 2), h.a[1] + 2))} | ${join(b.slice(Math.max(0, h.b[0] - 2), h.b[1] + 2))}`;
      return /\d/.test(o + n) && datesIn(around).length ? "date" : /\d/.test(o + n) && AMOUNT.test(`${o} ${n}`) ? "amount" : !o ? "added" : !n ? "removed" : "words";
    });
    // A whole sentence that came or went is that, whatever numbers are in it.
    const kind = !out.length && into.length > 3 ? "added" : !into.length && out.length > 3 ? "removed" : kinds.find((k) => k === "amount") ?? kinds.find((k) => k === "date") ?? (new Set(kinds).size === 1 ? kinds[0]! : "words");
    const [sa, sb] = [spotAt(out.length ? a.slice(first.a[0], last.a[1]) : []), spotAt(into.length ? b.slice(first.b[0], last.b[1]) : [])];
    return { kind, parts: parts.filter((p) => p.text.trim()), ...(sa ? { before: sa } : {}), ...(sb ? { after: sb } : {}) };
  });
}

// ---------- sheets ----------

const rowKey = (r: Row) => r.map((c) => display(c)).join("\u241f").replace(/\u241f+$/, "");
export function compareBooks(a: BookModel, b: BookModel): Change[] {
  const out: Change[] = [];
  const pair = (name: string, i: number) => b.sheets.find((s) => s.name === name) ?? (a.sheets.length === 1 && b.sheets.length === 1 ? b.sheets[i] : undefined);
  const used = new Set<string>();
  a.sheets.forEach((s, si) => {
    const t = pair(s.name, si);
    if (!t) return void out.push({ kind: "removed", parts: [{ kind: "out", text: `The sheet “${s.name}”` }] });
    used.add(t.name);
    const [ka, kb] = [s.rows.map(rowKey), t.rows.map(rowKey)];
    const same = lineUp(ka, kb, 1);
    const cols = Math.max(columnCount(s.rows), columnCount(t.rows));
    const head = headerRow(t.rows);
    const name = (c: number) => (head === null ? "" : display(t.rows[head]?.[c] ?? null).trim()) || `Column ${colLetters(c)}`;
    const rowName = (r: Row | undefined) => r?.map((c) => (typeof c?.v === "string" ? c.v.trim() : "")).find(Boolean)?.slice(0, 40) ?? "";
    const whole = (r: Row) => r.map((c) => display(c)).filter(Boolean).join(" · ").slice(0, 200);
    let [i, j] = [0, 0];
    for (const [x, y] of [...same, [ka.length, kb.length] as const]) {
      const [gone, came] = [ka.slice(i, x).flatMap((k, n) => (k ? [i + n] : [])), kb.slice(j, y).flatMap((k, n) => (k ? [j + n] : []))];
      // Rows between two that match: pair the ones most alike, the rest came or went.
      const left = new Set(came);
      const single: number[] = [];
      for (const r of gone) {
        const best = [...left].map((q) => ({ q, n: Array.from({ length: cols }, (_, c) => (display(s.rows[r]![c] ?? null) && display(s.rows[r]![c] ?? null) === display(t.rows[q]![c] ?? null) ? 1 : 0) as number).reduce((m, v) => m + v, 0) })).sort((p, q) => q.n - p.n)[0];
        if (best && (best.n > 0 || (gone.length === 1 && came.length === 1))) {
          left.delete(best.q);
          for (let c = 0; c < cols; c++) {
            const [old, now] = [s.rows[r]![c] ?? null, t.rows[best.q]![c] ?? null];
            const [o, w] = [display(old), display(now)];
            if (o === w) continue;
            const num = typeof (now?.v ?? old?.v) === "number";
            const isDate = /[dy]/i.test((now?.z ?? old?.z ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, ""));
            const who = rowName(t.rows[best.q]);
            out.push({ kind: isDate && num ? "date" : num ? "amount" : !o ? "added" : !w ? "removed" : "words", label: [name(c), who && who !== w ? who : ""].filter(Boolean).join(", "), parts: ([{ kind: "out", text: o }, { kind: "in", text: w }] as DiffPart[]).filter((p) => p.text), before: { sheet: s.name, cell: `${colLetters(c)}${r + 1}` }, after: { sheet: t.name, cell: `${colLetters(c)}${best.q + 1}` } });
          }
        } else single.push(r);
      }
      const end = colLetters(Math.max(0, cols - 1));
      for (const r of single) out.push({ kind: "removed", label: "Row taken out", parts: [{ kind: "out", text: whole(s.rows[r]!) }], before: { sheet: s.name, cell: `A${r + 1}:${end}${r + 1}` } });
      for (const r of left) out.push({ kind: "added", label: "New row", parts: [{ kind: "in", text: whole(t.rows[r]!) }], after: { sheet: t.name, cell: `A${r + 1}:${end}${r + 1}` } });
      [i, j] = [x + 1, y + 1];
    }
  });
  for (const t of b.sheets) if (!used.has(t.name) && !(a.sheets.length === 1 && b.sheets.length === 1)) out.push({ kind: "added", parts: [{ kind: "in", text: `The sheet “${t.name}”` }], after: { sheet: t.name, cell: "A1" } });
  return out.slice(0, 600);
}

export const changeWords = (c: Change): string => `${c.label ? `${c.label}: ` : ""}${c.parts.map((p) => (p.kind === "out" ? `[was: ${p.text}]` : p.kind === "in" ? `[now: ${p.text}]` : p.text)).join(" ")}`;
