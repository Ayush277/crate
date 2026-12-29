/**
 * Bank and UPI statements, from a PDF, Excel or CSV file: each payment with its date, amount, and
 * whether the money went out or came in. No AI: the table's own headings and running balance say it.
 */
import { shopIn, sortInto, type Taught } from "./groups.ts";
import { tidyName } from "./message.ts";
import { dayIn, type Said } from "./say.ts";

/** A piece of text and where it sits across the page (or its column number, in a spreadsheet). */
export interface Bit {
  from: number;
  to: number;
  text: string;
}
export type Line = Bit[];

export const fromGrid = (rows: readonly (readonly string[])[]): Line[] => rows.map((r) => r.flatMap((text, i) => (text.trim() ? [{ from: i, to: i + 0.9, text: text.trim() }] : [])));

type Column = "date" | "what" | "out" | "in" | "amount" | "kind" | "balance" | "ref";
const HEADS: [Column, RegExp][] = [
  ["balance", /\bbal(?:ance)?\b/i],
  ["out", /\b(?:debits?|withdrawals?|withdrawn|paid out|money out|dr)\b/i],
  ["in", /\b(?:credits?|deposits?|deposited|paid in|money in|cr)\b/i],
  ["kind", /^(?:type|dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit)$/i],
  ["date", /\bdate\b/i],
  ["what", /\b(?:description|narration|particulars?|details?|remarks?|transaction details|paid to|to|payee|name)\b/i],
  ["ref", /\b(?:ref(?:erence)?|cheque|chq|utr|txn id|transaction id|no\.?)\b/i],
  ["amount", /\bamount\b/i],
];

const NUMBER = /^[(-]?\s*(?:₹|rs\.?|inr)?\s*[+-]?\s*\d[\d,]*(?:\.\d{1,2})?\s*\)?\s*(?:dr|cr)?\.?$/i;
export function amountOf(text: string): { paise: number; sign: -1 | 1 | 0 } | null {
  const t = text.trim();
  if (!NUMBER.test(t) || !/\d/.test(t)) return null;
  const n = Math.round(Number(t.replace(/[^\d.]/g, "").replace(/^\.+/, "")) * 100);
  if (!Number.isFinite(n)) return null;
  return { paise: n, sign: /dr\.?$/i.test(t) || /^[(-]/.test(t) ? -1 : /cr\.?$/i.test(t) || t.startsWith("+") ? 1 : 0 };
}

const BANKS = /^(?:upi|dr|cr|p2m|p2a|p2p|pay|paid|payment|payments|from|to|by|transfer|trf|tfr|txn|ref|neft|imps|rtgs|ach|ecs|nach|pos|mbk|ib|inb|oid|collect|na|null|phone|mb|web|hdfc|icic|icici|sbin|sbi|yesb|yes|utib|axis|kkbk|kotak|punb|pnb|barb|bob|cnrb|canara|ubin|idfb|idfc|indb|paytm|ptm|phonepe|gpay|okaxis|oksbi|okhdfcbank|okicici|ybl|ibl|axl|apl|bank|ltd)$/i;
/** Who was paid, out of "UPI/DR/436512345678/MCDONALDS/YESB/mcd.42@ybl/Payment". */
export function payee(description: string): string {
  const known = shopIn(description.replace(/[/@._-]+/g, " "));
  if (known) return known.name;
  if (/\batm\b|cash\s*w(?:ith)?d/i.test(description)) return "";
  const parts = description.split(/[/|:]+|\s-\s|-(?=[A-Z0-9])/).map((p) => p.trim());
  const good = parts.filter((p) => /\p{L}{3}/u.test(p) && !BANKS.test(p.replace(/\s+(?:upi|dr|cr)$/i, "")) && !p.includes("@") && !/^[A-Z]{4}0?[A-Z0-9]*\d/.test(p));
  return tidyName((good[0] ?? parts.find((p) => p.includes("@"))?.split("@")[0] ?? "").replace(/^(?:(?:upi|pos|neft|imps|paid|sent|received|transfer|to|by|from)\s+)+/i, "")).slice(0, 60);
}

export interface Paid extends Said {
  /** The words on the statement. */
  line: string;
}

export interface Statement {
  list: Paid[];
  /** Rows with a date and an amount that couldn't be told apart as in or out. */
  unsure: number;
}

/** The heading row, as columns with their places across the page. */
function headings(lines: readonly Line[]): { at: number; cols: (Bit & { is: Column })[] } | null {
  let best: { at: number; cols: (Bit & { is: Column })[] } | null = null;
  for (const [at, line] of lines.slice(0, 200).entries()) {
    const used = new Set<Column>();
    const cols = line.flatMap((b) => {
      if (b.text.length > 40) return [];
      const is = HEADS.find(([c, re]) => re.test(b.text) && !used.has(c))?.[0];
      if (!is) return [];
      used.add(is);
      return [{ ...b, is }];
    });
    if (used.has("date") && (used.has("out") || used.has("in") || used.has("amount")) && (!best || cols.length > best.cols.length)) best = { at, cols };
  }
  return best;
}

export function readStatement(lines: readonly Line[], today: string, taught: Taught = {}): Statement {
  const head = headings(lines);
  const body = head ? lines.slice(head.at + 1) : lines;
  // 03/14/2026 can only be month first; one such date settles it for the whole statement.
  const monthFirst = body.some((l) => l.some((b) => /^\d{1,2}[/-](1[3-9]|2\d|3[01])[/-]\d{2,4}$/.test(b.text)));
  const day = (t: string) => dayIn(monthFirst ? t.replace(/^(\d{1,2})([/-])(\d{1,2})/, "$3$2$1") : t, today).day;
  const near = (b: Bit): Column | null => {
    if (!head) return null;
    const ends = head.cols.map((c) => ({ c, d: Math.min(Math.abs(c.to - b.to), Math.abs((c.from + c.to) / 2 - (b.from + b.to) / 2), Math.abs(c.from - b.from)) }));
    return ends.sort((a, z) => a.d - z.d)[0]?.c.is ?? null;
  };

  interface Raw {
    date: string;
    words: string[];
    out: number;
    in: number;
    plain: number[];
    sign: -1 | 0 | 1;
    balance: number | null;
  }
  const raws: Raw[] = [];
  for (const line of body) {
    if (!line.length) continue;
    const text = line.map((b) => b.text).join(" ");
    if (/\b(?:opening|closing|brought forward|carried forward|b\/f|c\/f)\b.*\bbal|^(?:total|page)\b/i.test(text)) {
      const b = line.map((x) => amountOf(x.text)).filter((x) => x !== null);
      if (/opening|brought|b\/f/i.test(text) && b.length) raws.push({ date: "", words: [], out: 0, in: 0, plain: [], sign: 0, balance: b.at(-1)!.paise });
      continue;
    }
    const at = line.findIndex((b, i) => i < 3 && /\d/.test(b.text) && /^\W*(?:\d{4}-\d{2}-\d{2}|\d{1,2}[\s/.-]*(?:\d{1,2}|[A-Za-z]{3,9})[\s/.,-]*\d{2,4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})/.test(b.text) && day(b.text));
    const numbers = line.flatMap((b, i) => {
      const n = i === at ? null : amountOf(b.text);
      // A bare run of digits in the words is a reference, not money.
      return n && (/[.,]\d/.test(b.text) || !head || ["out", "in", "amount", "balance"].includes(near(b) ?? "")) && !(/^\d{9,}$/.test(b.text)) ? [{ b, ...n }] : [];
    });
    const words = line.filter((b, i) => i !== at && !numbers.some((n) => n.b === b) && !(day(b.text) && b.text.length < 14)).map((b) => b.text);
    if (at < 0) {
      // More of the last payment's words, on their own line.
      if (!numbers.length && raws.length && raws.at(-1)!.date && words.length && raws.at(-1)!.words.join(" ").length < 160) raws.at(-1)!.words.push(...words);
      continue;
    }
    if (!numbers.length) continue;
    const raw: Raw = { date: day(line[at]!.text)!, words, out: 0, in: 0, plain: [], sign: 0, balance: null };
    const kind = words.find((w) => /^(?:dr|cr|debit|credit|debited|credited)\.?$/i.test(w));
    if (kind) {
      raw.sign = /^d/i.test(kind) ? -1 : 1;
      raw.words = words.filter((w) => w !== kind);
    }
    for (const n of numbers) {
      const col = near(n.b);
      if (col === "out") raw.out = n.paise;
      else if (col === "in") raw.in = n.paise;
      else if (col === "balance" && numbers.length > 1) raw.balance = n.paise;
      else raw.plain.push(n.paise);
      if (n.sign && col !== "balance") raw.sign = n.sign;
    }
    if (!head && raw.plain.length > 1) raw.balance = raw.plain.pop()!;
    raws.push(raw);
  }

  // The running balance says which way each payment went, whatever the columns are called.
  const list: Paid[] = [];
  let unsure = 0;
  // Newest first is as common as oldest first.
  const dated = raws.filter((r) => r.date);
  const down = dated.length > 1 && dated[0]!.date > dated.at(-1)!.date;
  for (const [i, r] of raws.entries()) {
    if (!r.date) continue;
    let amount = r.out || r.in;
    let type: Said["type"] | null = r.out ? "Spent" : r.in ? "Received" : null;
    if (!type) {
      amount = r.plain[0] ?? 0;
      const before = (down ? raws[i + 1] : raws[i - 1])?.balance ?? null;
      if (r.sign) type = r.sign < 0 ? "Spent" : "Received";
      else if (before !== null && r.balance !== null && Math.abs(Math.abs(r.balance - before) - amount) < 2) type = r.balance < before ? "Spent" : "Received";
      else if (/\b(?:paid to|sent to|debited|purchase|withdrawal|transfer to)\b/i.test(r.words.join(" "))) type = "Spent";
      else if (/\b(?:received from|credited|refund|deposit|transfer from|salary)\b/i.test(r.words.join(" "))) type = "Received";
    }
    if (!amount) continue;
    if (!type) {
      unsure++;
      type = "Spent";
    }
    const line = r.words.join(" ").replace(/\s+/g, " ").trim();
    const shop = payee(line);
    const cash = /\batm\b|cash\s*w(?:ith)?d/i.test(line);
    const place = type === "Received" ? { category: /salary|\bsal\b/i.test(line) ? "Salary" : /refund|reversal|cashback/i.test(line) ? "Refund" : /\bint(?:erest)?\b/i.test(line) ? "Interest" : "Other", sub: "" } : cash ? { category: "Other", sub: "" } : sortInto(line.replace(/[/@._-]+/g, " "), shop, taught);
    list.push({ date: r.date, type, category: place.category, sub: place.sub, shop, amount, note: cash ? "Cash from an ATM" : shop ? "" : line.slice(0, 80), line });
  }
  return { list, unsure };
}

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
/** Which payments are in the diary already: the same amount, the same way, within two days. Each entry answers for one. */
export function alreadyIn<T extends Pick<Said, "date" | "type" | "amount">>(list: readonly T[], entries: readonly Pick<Said, "date" | "type" | "amount">[]): boolean[] {
  const left = [...entries];
  const found = Array<boolean>(list.length).fill(false);
  for (const reach of [0, 1, 2])
    for (const [i, p] of list.entries()) {
      if (found[i]) continue;
      const at = left.findIndex((e) => e.type === p.type && e.amount === p.amount && days(e.date, p.date) <= reach);
      if (at >= 0) {
        found[i] = true;
        left.splice(at, 1);
      }
    }
  return found;
}
