import { columnCount, display, isDateCell, type BookModel, type Cell, type Row, type SheetModel } from "@/lib/sheets/book";
import { colIndex, colLetters, moveFormula } from "@/lib/sheets/formula";
import { columnKinds, filled, headerRow, plainNumber, tableBody } from "@/lib/sheets/table";
import type { Finding } from "./finding";
import { distance } from "./lines";

/** Mistakes in a spreadsheet that Crate can find by itself: it reads the cells and formulas, no AI. */

const has = (c: Cell | null | undefined): c is Cell => !!c && c.v !== null && c.v !== "";
const num = (c: Cell | null | undefined): number | null => (c && typeof c.v === "number" ? c.v : null);
const at = (r: number, c: number) => `${colLetters(c)}${r + 1}`;
/** B4, B7 and 3 more. */
const list = (xs: readonly string[]) => (xs.length <= 4 ? xs.join(", ").replace(/, ([^,]*)$/, " and $1") : `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more`);
const RANGE = /^(?:SUM|SUBTOTAL)\((?:\d+,)?\$?([A-Z]{1,3})\$?(\d+):\$?([A-Z]{1,3})\$?(\d+)\)$/i;
/** The same formula written in another row reads the same once it's moved back up. */
const shape = (f: string, r: number) => {
  try {
    return moveFormula(f, 1000 - r, 0);
  } catch {
    return f;
  }
};

function oneSheet(s: SheetModel, only: boolean): Finding[] {
  const out: Finding[] = [];
  const { rows } = s;
  const add = (level: Finding["level"], title: string, note: string, cell?: string) => out.push({ level, title, note, by: "crate", ...(cell ? { spot: { sheet: s.name, cell, ...(only ? { only: true as const } : {}) } } : {}) });
  const head = headerRow(rows);
  const { from, to } = tableBody(rows as Row[], head);
  const cols = Math.min(60, columnCount(rows as Row[]));
  const kinds = columnKinds(rows as Row[], head);
  const name = (c: number) => kinds[c]?.name || `column ${colLetters(c)}`;
  const body = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i).filter((r) => filled(rows[r]));

  // Errors such as #REF! and #DIV/0!.
  const errors: string[] = [];
  rows.forEach((row, r) => row.forEach((c, i) => typeof c?.v === "string" && /^#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!|CYCLE!)/.test(c.v) && errors.push(at(r, i))));
  if (errors.length) add("wrong", errors.length === 1 ? "A cell shows an error" : `${errors.length} cells show errors`, `${list(errors)}: ${display(rows[Number(/\d+/.exec(errors[0]!)![0]) - 1]![colIndex(errors[0]!.replace(/\d+/, ""))] ?? null)}.`, errors[0]);

  // A total that leaves rows out.
  rows.forEach((row, r) =>
    row.forEach((c, i) => {
      const m = c?.f ? RANGE.exec(c.f.replace(/\s/g, "")) : null;
      if (!m || m[1]!.toUpperCase() !== m[3]!.toUpperCase() || colIndex(m[1]!) !== i) return;
      const [a, b] = [Number(m[2]) - 1, Number(m[4]) - 1];
      const missed: number[] = [];
      if (b < r) for (let k = b + 1; k < r && (num(rows[k]?.[i]) !== null || !filled(rows[k])); k++) if (num(rows[k]?.[i]) !== null && !/^SUM|^SUBTOTAL/i.test(rows[k]![i]!.f ?? "")) missed.push(k);
      for (let k = a - 1; k > (head ?? -1) && num(rows[k]?.[i]) !== null && !/^SUM|^SUBTOTAL/i.test(rows[k]![i]!.f ?? ""); k--) missed.unshift(k);
      if (missed.length) add("wrong", "This total leaves rows out", `${at(r, i)} adds ${m[1]}${a + 1} to ${m[3]}${b + 1}, so it misses ${list(missed.map((k) => `${at(k, i)} (${display(rows[k]![i]!)})`))}.`, at(r, i));
    }),
  );

  for (let c = 0; c < cols; c++) {
    const cells = body.map((r) => ({ r, c: rows[r]![c] ?? null }));
    const full = cells.filter((x) => has(x.c));
    if (!full.length) continue;
    // Formulas: a typed number among them, or one that isn't like the others.
    const made = full.filter((x) => x.c!.f);
    if (made.length >= 3 && made.length >= full.length * 0.6) {
      const typed = full.filter((x) => !x.c!.f && typeof x.c!.v === "number");
      if (typed.length && typed.length <= 5) add("wrong", "A typed number among formulas", `${list(typed.map((x) => at(x.r, c)))} in “${name(c)}” was typed in, while the rows around it are worked out. It won't change when the others do.`, at(typed[0]!.r, c));
      const count = new Map<string, typeof made>();
      for (const x of made) {
        const k = shape(x.c!.f!, x.r);
        count.set(k, [...(count.get(k) ?? []), x]);
      }
      const groups = [...count.values()].sort((a, b) => b.length - a.length);
      const odd = groups.slice(1).flat();
      if (groups[0]!.length >= made.length * 0.75 && odd.length) add("look", "One formula isn't like the others", `${at(odd[0]!.r, c)} is =${odd[0]!.c!.f}, while the rest of “${name(c)}” is like =${groups[0]![0]!.c!.f}.`, at(odd[0]!.r, c));
    }
    const numbers = full.filter((x) => typeof x.c!.v === "number" && !isDateCell(x.c!));
    const words = full.filter((x) => typeof x.c!.v === "string");
    const asText = words.filter((x) => plainNumber(x.c!.v) !== null && !/^0\d/.test(String(x.c!.v).trim()));
    if (numbers.length && asText.length && numbers.length + asText.length >= full.length * 0.8) add("wrong", "Numbers stored as text", `${list(asText.map((x) => at(x.r, c)))} in “${name(c)}” ${asText.length === 1 ? "is text, so it isn't" : "are text, so they aren't"} counted in totals.`, at(asText[0]!.r, c));
    const dates = full.filter((x) => isDateCell(x.c!));
    if (dates.length >= 4 && dates.length < full.length && dates.length >= full.length * 0.7) {
      const not = full.filter((x) => !isDateCell(x.c!));
      add("look", "Not a date", `${list(not.map((x) => `${at(x.r, c)} (${display(x.c!).slice(0, 24)})`))} in “${name(c)}”, where the rest are dates.`, at(not[0]!.r, c));
    }
    if (dates.length >= 5) {
      const sorted = dates.map((x) => x.c!.v as number).sort((a, b) => a - b);
      const mid = sorted[Math.floor(sorted.length / 2)]!;
      const far = dates.filter((x) => Math.abs((x.c!.v as number) - mid) > 365 * 5);
      if (far.length && far.length <= 3) add("look", "A date far from the others", `${list(far.map((x) => `${at(x.r, c)} (${display(x.c!)})`))} in “${name(c)}”. Is the year right?`, at(far[0]!.r, c));
    }
    // Gaps in a column that's otherwise full.
    const gaps = cells.filter((x) => !has(x.c));
    if (body.length >= 5 && gaps.length && gaps.length <= Math.max(1, body.length * 0.15)) add("look", gaps.length === 1 ? "A value is missing" : `${gaps.length} values are missing`, `${list(gaps.map((x) => at(x.r, c)))} in “${name(c)}”.`, at(gaps[0]!.r, c));
    // One much bigger than the rest, such as a slipped decimal point.
    if (numbers.length >= 8 && !made.length) {
      const sorted = numbers.map((x) => Math.abs(x.c!.v as number)).sort((a, b) => a - b);
      const usual = sorted[Math.floor(sorted.length * 0.85)]!;
      const huge = numbers.filter((x) => usual > 0 && Math.abs(x.c!.v as number) >= usual * 10);
      if (huge.length && huge.length <= 2) add("look", "Much bigger than the rest", `${list(huge.map((x) => `${at(x.r, c)} (${display(x.c!)})`))} in “${name(c)}”. Is a digit or a decimal point wrong?`, at(huge[0]!.r, c));
      const below = numbers.filter((x) => (x.c!.v as number) < 0);
      if (below.length && below.length <= 2 && numbers.length >= 10) add("look", "Below zero", `${list(below.map((x) => at(x.r, c)))} in “${name(c)}”, where the rest are above.`, at(below[0]!.r, c));
    }
    // One name spelled two ways.
    if (words.length >= 4 && words.length >= full.length * 0.8) {
      const seen = new Map<string, number[]>();
      for (const x of words) seen.set(String(x.c!.v), [...(seen.get(String(x.c!.v)) ?? []), x.r]);
      if (seen.size <= Math.max(40, body.length * 0.6)) {
        const all = [...seen];
        const tidy = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
        const told = new Set<string>();
        for (const [a, ra] of all)
          for (const [b, rb] of all) {
            if (a === b || told.has(a) || told.has(b) || ra.length < rb.length || (ra.length === rb.length && a > b)) continue;
            const [x, y] = [tidy(a), tidy(b)];
            const same = x === y;
            const near = !same && ra.length > rb.length && x.length >= 6 && !/\d/.test(x + y) && x[0] === y[0] && distance(x, y, 1) === 1;
            if (!same && !near) continue;
            told.add(b);
            add("look", "One name, two spellings?", `“${b.trim()}”${b !== b.trim() ? " (with a space at its end)" : ""} in ${list(rb.map((r) => at(r, c)))}, “${a.trim()}” in ${list(ra.map((r) => at(r, c)))}. They're counted apart.`, at(rb[0]!, c));
          }
      }
    }
  }

  // Quantity × price that isn't the total, where nearly every other row is.
  const typed = kinds.filter((k) => k.kind === "number" && !body.some((r) => rows[r]![k.c]?.f)).slice(0, 7);
  const inputs = kinds.filter((k) => k.kind === "number").slice(0, 9);
  for (const z of typed) {
    for (const x of inputs)
      for (const y of inputs) {
        if (x.c >= y.c || x.c === z.c || y.c === z.c) continue;
        const rowsOf = body.flatMap((r) => ((a, b, t) => (a !== null && b !== null && t !== null && Math.abs(a) > 1 && Math.abs(b) > 1 ? [{ r, a, b, t }] : []))(num(rows[r]![x.c]), num(rows[r]![y.c]), num(rows[r]![z.c])));
        const off = rowsOf.filter((w) => Math.abs(w.a * w.b - w.t) > Math.max(1, Math.abs(w.t) * 0.005));
        if (rowsOf.length >= 4 && off.length && off.length <= rowsOf.length * 0.25) add("wrong", "This row doesn't multiply out", `${at(off[0]!.r, z.c)} says ${display(rows[off[0]!.r]![z.c]!)}, but “${x.name}” × “${y.name}” is ${(off[0]!.a * off[0]!.b).toLocaleString("en-IN")}.${off.length > 1 ? ` ${off.length - 1} more like it.` : ""}`, at(off[0]!.r, z.c));
      }
  }

  // The same row twice.
  const seen = new Map<string, number>();
  const twice: [number, number][] = [];
  for (const r of body) {
    const words = rows[r]!.map((c) => (has(c) ? String(c.v).trim() : ""));
    if (words.filter(Boolean).length < 2) continue;
    while (!words.at(-1)) words.pop();
    const key = JSON.stringify(words);
    const was = seen.get(key);
    if (was === undefined) seen.set(key, r);
    else twice.push([was, r]);
  }
  if (twice.length) add("look", twice.length === 1 ? "The same row twice" : `${twice.length} rows are there twice`, `${list(twice.map(([a, b]) => `row ${b + 1} is the same as row ${a + 1}`))}.`, `${at(twice[0]![1], 0)}:${at(twice[0]![1], Math.max(0, cols - 1))}`);
  return out;
}

export function checkBook(book: BookModel): Finding[] {
  return book.sheets.flatMap((s) => oneSheet(s, book.sheets.length === 1)).slice(0, 80);
}
