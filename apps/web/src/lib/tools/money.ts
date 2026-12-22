/** The expense tracker's data: an ordinary CSV file, so it opens in Excel and in Crate's own spreadsheet editor. */
import Papa from "papaparse";

export interface Entry {
  /** yyyy-mm-dd */
  date: string;
  type: "Spent" | "Received";
  category: string;
  /** In paise (or cents), so sums are exact. */
  amount: number;
  note: string;
  /** The entry's row in the file. */
  row: number;
}

export const MONEY_HEAD = ["Date", "Type", "Category", "Amount", "Note"];
export const CATEGORIES = { Spent: ["Food", "Travel", "Groceries", "Bills", "Rent", "Shopping", "Health", "Study", "Fun", "Other"], Received: ["Salary", "Pocket money", "Freelance", "Refund", "Other"] } as const;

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

export function readMoney(text: string): { entries: Entry[]; skipped: number } {
  const rows = rowsOf(text);
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const at = (name: string) => head.indexOf(name);
  const [d, t, c, a, n] = [at("date"), at("type"), at("category"), at("amount"), at("note")];
  const entries: Entry[] = [];
  let skipped = 0;
  for (const [row, r] of rows.entries()) {
    if (!row || !r.some((x) => x.trim())) continue;
    const date = (r[d] ?? "").trim();
    const amount = toPaise(r[a] ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || amount === null) skipped++;
    else entries.push({ date, type: /^(received|income)/i.test((r[t] ?? "").trim()) ? "Received" : "Spent", category: (r[c] ?? "").trim() || "Other", amount, note: (r[n] ?? "").trim().replace(/^'(?=[=+\-@])/, ""), row });
  }
  return { entries, skipped };
}

export const isMoney = (text: string) => {
  const head = (rowsOf(text)[0] ?? []).map((h) => h.trim().toLowerCase());
  return ["date", "type", "category", "amount", "note"].every((h) => head.includes(h));
};

/** A note starting with = + - or @ would run as a formula in a spreadsheet, so it's written as text. */
const inert = (s: string) => (/^[=+\-@\t]/.test(s) ? `'${s}` : s);

export function addMoney(text: string, e: Omit<Entry, "row">): string {
  const base = text.trim() ? text.replace(/\s*$/, "\n") : `${MONEY_HEAD.join(",")}\n`;
  const head = (rowsOf(base)[0] ?? []).map((h) => h.trim().toLowerCase());
  const values: Record<string, string> = { date: e.date, type: e.type, category: inert(e.category), amount: plain(e.amount), note: inert(e.note) };
  return `${base}${Papa.unparse([head.map((h) => values[h] ?? "")], { newline: "\n" })}\n`;
}

/** Takes one entry out, unless the file changed and that row is something else now. */
export function removeMoney(text: string, e: Entry): string {
  const now = readMoney(text).entries.find((x) => x.row === e.row);
  if (!now || now.date !== e.date || now.amount !== e.amount || now.category !== e.category) throw new Error("The file changed since this list was made. Try again.");
  return `${Papa.unparse(rowsOf(text).filter((r, i) => i !== e.row && r.some((x) => x.trim())), { newline: "\n" })}\n`;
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
