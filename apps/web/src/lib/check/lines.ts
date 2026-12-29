import { findDates } from "@/lib/dates/find";
import type { Line } from "@/lib/ai/reading";
import type { Finding } from "./finding";
import { aadhaarOk, gstinOk, ifscOk, panOk } from "./ids";
import { NUMBER_WORD, wordsToNumber } from "./number-words";

/** Mistakes in a document that can be found without AI: Crate only says what it can be sure of, or asks for a look. */

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const month = (m: string) => "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m.slice(0, 3).toLowerCase()) / 3;
const LONG_DATE = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTHS})\\.?,?\\s+(\\d{4})|(${MONTHS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`, "gi");
const SHORT_DATE = /(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4})(?![\d/-])/g;
const say = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

interface Dated {
  text: string;
  at: number;
  d: number;
  m: number;
  y: number;
  /** Written as numbers, day first, unless that can't be. */
  ok: boolean;
}
export function datesIn(text: string): Dated[] {
  const out: Dated[] = [];
  const add = (t: string, at: number, d: number, m: number, y: number) => {
    const real = new Date(y, m, d);
    out.push({ text: t, at, d, m, y, ok: m >= 0 && m < 12 && real.getDate() === d && real.getMonth() === m });
  };
  for (const x of text.matchAll(LONG_DATE)) add(x[0], x.index, Number(x[1] ?? x[5]), month((x[2] ?? x[4])!), Number(x[3] ?? x[6]));
  for (const x of text.matchAll(SHORT_DATE)) {
    const [a, b, y] = [Number(x[1]), Number(x[3]), Number(x[4])];
    if (b > 12 && a <= 12) add(x[0], x.index, b, a - 1, y);
    else add(x[0], x.index, a, b - 1, y);
  }
  return out.sort((a, b) => a.at - b.at);
}

const BLANKS: [RegExp, string][] = [
  [/\blorem ipsum\b/i, "Sample text is still in here."],
  [/\{\{[^}]{1,60}\}\}|<<[^>]{1,60}>>|«[^»]{1,60}»/, "A blank for a name or a value wasn't filled in."],
  [/\[(?:your|insert|enter|add|client|customer|company|employee|name|date|address|amount|title|city|recipient|sender|phone|email|position|number)\b[^\]]{0,50}\]/i, "A blank wasn't filled in."],
  [/\((?:your|insert|enter)\s[^)]{2,50}\)/i, "A blank wasn't filled in."],
  [/\b(?:TBD|TBC|TODO|FIXME|XXX+)\b/, "Something was left to do here."],
  [/\bdd\s?[/-]\s?mm\s?[/-]\s?yy(?:yy)?\b/i, "The date wasn't filled in."],
];
const MAIL_SLIPS: Record<string, string> = { "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmai.com": "gmail.com", "gmail.con": "gmail.com", "gmail.co": "gmail.com", "gmal.com": "gmail.com", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "hotmial.com": "hotmail.com", "outlok.com": "outlook.com", "rediffmal.com": "rediffmail.com" };
const TWICE_IS_FINE = new Set(["had", "that", "bye", "ha", "no", "very", "so", "do", "is", "is,", "ji", "long", "many"]);

export function distance(a: string, b: string, most = 3): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

const COMMON = new Set("the and for with from this that date dear sir madam bank road street house flat india limited private company department office state city tax invoice total amount account number phone mobile email address subject reference january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday new page part section clause schedule annexure terms conditions".split(" "));
/** Names of two or three words, with how often and where they first come. */
function names(lines: readonly Line[]) {
  const seen = new Map<string, { n: number; line: Line }>();
  for (const l of lines)
    // Every two words side by side, so "Call Mira Joshi" still gives Mira Joshi.
    for (const m of l.text.matchAll(/(?<![\p{L}])(?=(\p{Lu}\p{Ll}{2,}\s\p{Lu}\p{Ll}{2,})(?![\p{L}]))/gu)) {
      const name = m[1]!;
      if (name.split(" ").some((w) => COMMON.has(w.toLowerCase()))) continue;
      const had = seen.get(name);
      if (had) had.n++;
      else seen.set(name, { n: 1, line: l });
    }
  return seen;
}

const AMOUNT = /(?:₹|\brs\.?|\binr|\brupees)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*\/-)?/i;
const lastAmount = (t: string): number | null => {
  const all = [...t.matchAll(/(?<![\d/.-])(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d{2,})(?![\d/%-])/g)];
  const end = all.at(-1);
  return end && t.slice(end.index + end[0].length).replace(/[\s/.\-)₹|]|rs|inr/gi, "") === "" ? Number(end[1]!.replace(/,/g, "")) : null;
};

export function checkLines(lines: readonly Line[], today: string): Finding[] {
  const out: Finding[] = [];
  const add = (level: Finding["level"], title: string, note: string, l?: Line, text?: string) => out.push({ level, title, note, by: "crate", ...(l ? { spot: { ...(l.page ? { page: l.page } : {}), text: text ?? l.text.slice(0, 300) } } : {}) });

  for (const l of lines) {
    const t = l.text;
    const dates = datesIn(t);
    for (const d of dates) {
      if (!d.ok) {
        add("wrong", "This date doesn't exist", `“${d.text.trim()}” isn't a day in the calendar.`, l, d.text.trim());
        continue;
      }
      const real = new Date(d.y, d.m, d.d);
      const around = new RegExp(`\\b(${DAYS.map((x) => `${x}|${x.slice(0, 3)}`).join("|")})\\b[,.]?\\s*(?:the\\s+)?$`, "i").exec(t.slice(Math.max(0, d.at - 18), d.at)) ?? new RegExp(`^\\s*[,(]?\\s*(${DAYS.join("|")})\\b`, "i").exec(t.slice(d.at + d.text.length, d.at + d.text.length + 14));
      const right = DAYS[real.getDay()]!;
      if (around && !right.startsWith(around[1]!.toLowerCase().slice(0, 3))) add("wrong", "The weekday and the date don't match", `${say(real)} is a ${right[0]!.toUpperCase()}${right.slice(1)}, not a ${around[1]}.`, l, d.text.trim());
    }
    for (let i = 1; i < dates.length; i++) {
      const [a, b] = [dates[i - 1]!, dates[i]!];
      const between = t.slice(a.at + a.text.length, b.at);
      if (a.ok && b.ok && /^\s*(?:to|till|until|up to|–|—|-)\s*$/i.test(between) && new Date(a.y, a.m, a.d) > new Date(b.y, b.m, b.d)) add("wrong", "It ends before it starts", `“${a.text.trim()} ${between.trim()} ${b.text.trim()}”: the second date is earlier.`, l, t.slice(a.at, b.at + b.text.length));
    }

    // Eighteen thousand five hundred beside 18,000.
    for (const m of t.matchAll(new RegExp(`((?:rupees\\s+)?${NUMBER_WORD}(?:[\\s,-]+(?:and\\s+)?${NUMBER_WORD})+)`, "gi"))) {
      const said = wordsToNumber(m[1]!);
      if (!said || said < 20) continue;
      const near = [t.slice(Math.max(0, m.index - 40), m.index), t.slice(m.index + m[0].length, m.index + m[0].length + 40)];
      const beside = [/[\s(:=,-]*$/.test(near[0]!) ? [...near[0]!.matchAll(new RegExp(AMOUNT, "gi"))].at(-1)?.[1] : undefined, /^\s*(?:only)?\s*[(\-/:]\s*/i.test(near[1]!) ? AMOUNT.exec(near[1]!)?.[1] : undefined].filter((x): x is string => !!x).map((x) => Number(x.replace(/,/g, "")));
      if (beside.length && beside.every((n) => Math.floor(n) !== said)) add("wrong", "The amount in words is different", `The figures say ${beside[0]!.toLocaleString("en-IN")}, the words say ${said.toLocaleString("en-IN")}.`, l);
    }

    for (const [re, why] of BLANKS) {
      const m = re.exec(t);
      if (m) {
        add("wrong", "Left to fill in", `“${m[0]}”. ${why}`, l, m[0]);
        break;
      }
    }
    for (const m of t.matchAll(/(?<![\p{L}'’-])([a-z]{2,})\s+\1(?![\p{L}'’-])/giu)) if (!TWICE_IS_FINE.has(m[1]!.toLowerCase())) add("look", "The same word twice", `“${m[0]}”`, l, m[0]);

    for (const m of t.toUpperCase().matchAll(/\b\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}\b/g)) if (!gstinOk(m[0])) add("wrong", "This GST number can't be right", `${m[0]} fails its own check letter, so a letter or digit is wrong.`, l, t.slice(m.index, m.index + 15));
    for (const m of t.matchAll(/\bPAN\b[^A-Za-z0-9]{0,12}(?:(?:no|number|card)\b[^A-Za-z0-9]{0,6})?([A-Z0-9]{8,12})\b/gi)) if (!panOk(m[1]!.toUpperCase())) add("wrong", "This PAN can't be right", `${m[1]} doesn't have the shape of a PAN: five letters, four digits, a letter.`, l, m[1]);
    for (const m of t.matchAll(/\bIFSC\b[^A-Za-z0-9]{0,12}(?:code\b[^A-Za-z0-9]{0,6})?([A-Z0-9]{8,13})\b/gi)) if (!ifscOk(m[1]!.toUpperCase())) add("wrong", "This IFSC code can't be right", `${m[1]} doesn't have the shape of an IFSC: four letters, a zero, six more.`, l, m[1]);
    for (const m of t.matchAll(/\b[Aa]adhaa?r\b\D{0,24}(\d{4}\s?\d{4}\s?\d{4})\b/g)) if (!aadhaarOk(m[1]!)) add("wrong", "This Aadhaar number can't be right", `${m[1]} fails its own check digit.`, l, m[1]);
    for (const m of t.matchAll(/[\w.+-]+@([\w-]+(?:\.[\w-]+)*)/g)) {
      const at = m[1]!.toLowerCase();
      if (MAIL_SLIPS[at]) add("wrong", "This email address looks misspelled", `${m[0]}: did you mean ${MAIL_SLIPS[at]}?`, l, m[0]);
      else if (!at.includes(".")) add("wrong", "This email address isn't complete", `${m[0]} has no .com or .in at the end.`, l, m[0]);
    }
  }

  // Subtotal and tax against the total, and the rows above a total.
  const money = lines.map((l) => ({ l, n: lastAmount(l.text) }));
  money.forEach(({ l, n }, i) => {
    if (n === null || !/^\W*(?:grand\s+|net\s+)?total\b(?!\s*(?:qty|quantity|items?|tax|gst|days?|marks?|pages?|hours?))/i.test(l.text)) return;
    let j = i - 1;
    const parts: number[] = [];
    let sub: number | null = null;
    while (j >= 0 && i - j <= 8) {
      const x = money[j]!;
      if (x.n === null) break;
      if (/sub\s*-?\s*total|taxable|before tax/i.test(x.l.text)) {
        sub = x.n;
        break;
      }
      if (!/\b(?:[csi]?gst|tax|vat|cess|round|discount|delivery|shipping|charges?|less)\b/i.test(x.l.text)) break;
      parts.push(/discount|less/i.test(x.l.text) ? -Math.abs(x.n) : x.n);
      j--;
    }
    if (sub !== null) {
      const sum = parts.reduce((a, b) => a + b, sub);
      if (Math.abs(sum - n) > 1.01) add("wrong", "The total doesn't add up", `Crate adds the lines above to ${sum.toLocaleString("en-IN")}, but the total says ${n.toLocaleString("en-IN")}.`, l);
    }
  });

  const people = [...names(lines)];
  const told = new Set<string>();
  for (const [a, x] of people)
    for (const [b, y] of people) {
      if (a === b || x.n < y.n || (x.n === y.n && a > b) || told.has(b)) continue;
      const [p, q] = [a.split(" "), b.split(" ")];
      if (p.length !== q.length) continue;
      const off = p.map((w, i) => (w === q[i] ? 0 : distance(w, q[i]!, 2)));
      const bad = off.filter(Boolean);
      const i = off.findIndex(Boolean);
      if (bad.length !== 1 || bad[0]! > 2 || Math.min(p[i]!.length, q[i]!.length) < 4 || p[i]![0] !== q[i]![0]) continue;
      told.add(b);
      add("look", "One name, two spellings?", `“${b}” here, but “${a}” elsewhere.`, y.line, b);
    }

  const pages = [lines.map((l) => l.text).join("\n")];
  for (const d of findDates(pages)) {
    if (d.day >= today || !["Payment due", "Last date"].includes(d.what)) continue;
    const l = lines.find((x) => datesIn(x.text).some((z) => z.ok && `${z.y}-${String(z.m + 1).padStart(2, "0")}-${String(z.d).padStart(2, "0")}` === d.day));
    if (l) add("look", "This date has passed", `${d.what}: ${say(new Date(`${d.day}T00:00:00`))}.`, l);
  }
  const attached = lines.find((l) => /\b(?:(?:please\s+)?find\s+(?:the\s+)?(?:attached|enclosed)|(?:is|are)\s+(?:attached|enclosed)|I(?:'ve| have) attached|enclosed herewith|attached herewith)\b/i.test(l.text));
  if (attached) add("tip", "It says something is attached", "Remember to attach it.", attached);
  return out.slice(0, 80);
}
