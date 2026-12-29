/** The expense tracker's data: an ordinary CSV file, so it opens in Excel and in Crate's own spreadsheet editor. */
import Papa from "papaparse";

export interface Entry {
  /** yyyy-mm-dd */
  date: string;
  type: "Spent" | "Received";
  category: string;
  /** The smaller group inside the category, or "". */
  sub: string;
  /** In paise (or cents), so sums are exact. */
  amount: number;
  shop: string;
  note: string;
  /** How it came in: typed, spoken, a photo, a message or a statement. */
  source: string;
  /** The library file it was read from, by id. */
  bill: string;
  /** The entry's row in the file. */
  row: number;
}
export type NewEntry = Omit<Entry, "row">;

export const MONEY_HEAD = ["Date", "Type", "Category", "Subcategory", "Amount", "Shop", "Note", "Source", "Bill"];

export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "1,250.50" as 125050. Null when it isn't an amount above zero. */
export function toPaise(s: string): number | null {
  const t = s.replace(/[,\s₹$€£]/g, "");
  if (!/^\d{1,10}(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null;
  const [a = "0", b = ""] = t.split(".");
  const n = Number(a || "0") * 100 + Number(b.padEnd(2, "0"));
  return n > 0 ? n : null;
}
export const plain = (paise: number) => `${Math.trunc(paise / 100)}${paise % 100 ? `.${String(paise % 100).padStart(2, "0")}` : ""}`;

const rowsOf = (text: string) => Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: false }).data;
const headOf = (rows: string[][]) => (rows[0] ?? []).map((h) => h.trim().toLowerCase());
const write = (rows: string[][]) => `${Papa.unparse(rows, { newline: "\n" })}\n`;
const unquote = (s: string) => s.trim().replace(/^'(?=[=+\-@])/, "");

export function readMoney(text: string): { entries: Entry[]; skipped: number } {
  const rows = rowsOf(text);
  const head = headOf(rows);
  const cell = (r: string[], name: string) => r[head.indexOf(name)] ?? "";
  const entries: Entry[] = [];
  let skipped = 0;
  for (const [row, r] of rows.entries()) {
    if (!row || !r.some((x) => x.trim())) continue;
    const date = cell(r, "date").trim();
    const amount = toPaise(cell(r, "amount"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || amount === null) skipped++;
    else
      entries.push({
        date,
        type: /^(received|income)/i.test(cell(r, "type").trim()) ? "Received" : "Spent",
        category: unquote(cell(r, "category")) || "Other",
        sub: unquote(cell(r, "subcategory")),
        amount,
        shop: unquote(cell(r, "shop")),
        note: unquote(cell(r, "note")),
        source: unquote(cell(r, "source")),
        bill: cell(r, "bill").trim(),
        row,
      });
  }
  return { entries, skipped };
}

export const isMoney = (text: string) => {
  const head = headOf(rowsOf(text));
  return ["date", "type", "category", "amount", "note"].every((h) => head.includes(h));
};

/** Text starting with = + - or @ would run as a formula in a spreadsheet, so it's written as text. */
const inert = (s: string) => (/^[=+\-@\t]/.test(s) ? `'${s}` : s);
const cells = (e: NewEntry): Record<string, string> => ({ date: e.date, type: e.type, category: inert(e.category), subcategory: inert(e.sub), amount: plain(e.amount), shop: inert(e.shop), note: inert(e.note), source: inert(e.source), bill: e.bill });

/** The rows with every column Crate uses. Files from before a column existed gain it at the end; a person's own columns stay. */
function whole(text: string): { head: string[]; rows: string[][] } {
  if (!text.trim()) return { head: MONEY_HEAD.map((h) => h.toLowerCase()), rows: [MONEY_HEAD] };
  const rows = rowsOf(text).filter((r, i) => !i || r.some((x) => x.trim()));
  const has = headOf(rows);
  rows[0] = [...rows[0]!, ...MONEY_HEAD.filter((h) => !has.includes(h.toLowerCase()))];
  return { head: headOf(rows), rows: rows.map((r) => [...r, ...Array<string>(Math.max(0, rows[0]!.length - r.length)).fill("")]) };
}

export function addMoney(text: string, ...list: NewEntry[]): string {
  const { head, rows } = whole(text);
  return write([...rows, ...list.map((e) => head.map((h) => cells(e)[h] ?? ""))]);
}

const same = (a: Entry, b: Entry) => a.date === b.date && a.amount === b.amount && a.category === b.category && a.note === b.note && a.shop === b.shop;
/** Finds the entry again in the file as it is now: rows move when others are added or taken out. */
function rowOf(text: string, e: Entry): number {
  const { entries } = readMoney(text);
  const now = entries.find((x) => x.row === e.row && same(x, e)) ?? entries.find((x) => same(x, e));
  if (!now) throw new Error("That entry changed since this list was made. Try again.");
  return now.row;
}

export function removeMoney(text: string, e: Entry): string {
  const at = rowOf(text, e);
  return write(rowsOf(text).filter((r, i) => i !== at && r.some((x) => x.trim())));
}

export function changeMoney(text: string, e: Entry, patch: Partial<NewEntry>): string {
  const at = rowOf(text, e);
  const target = rowsOf(text)
    .slice(1, at)
    .filter((r) => r.some((x) => x.trim())).length;
  const { head, rows } = whole(text);
  const next = cells({ ...e, ...patch });
  rows[target + 1] = rows[target + 1]!.map((old, i) => next[head[i]!] ?? old);
  return write(rows);
}

export const sum = (list: readonly Entry[], type: Entry["type"]) => list.reduce((n, e) => n + (e.type === type ? e.amount : 0), 0);

export function byCategory(list: readonly Entry[], type: Entry["type"]): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const e of list) if (e.type === type) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
  return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

/** "2026-12" moved by some months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const n = y * 12 + m - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}
