/**
 * Reads money out of plain words: "I ate a burger, 390 rupees", "Monday petrol 500, Tuesday groceries
 * 1,200", "got salary 50000". No AI: numbers, days and a list of words, so it's instant and offline.
 */
import { groupIn, INCOME, shopIn, sortInto, type Taught } from "./groups.ts";

export interface Said {
  /** yyyy-mm-dd */
  date: string;
  type: "Spent" | "Received";
  category: string;
  sub: string;
  shop: string;
  /** In paise, so sums are exact. */
  amount: number;
  note: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayBefore = (today: string, n: number) => {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  return keyOf(new Date(y, m - 1, d - n));
};

// ---- Numbers said as words ----------------------------------------------------------------------

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, bees: 20, pachees: 25, tees: 30, chalis: 40, pachas: 50, pachaas: 50, saath: 60, sattar: 70, assi: 80, nabbe: 90, dhai: 2.5, dedh: 1.5,
};
const TENFOLD: Record<string, number> = { hundred: 100, sau: 100, thousand: 1000, hazaar: 1000, hazar: 1000, hajar: 1000, k: 1000, lakh: 100_000, lac: 100_000, lakhs: 100_000, crore: 10_000_000, सौ: 100, हज़ार: 1000, हजार: 1000, लाख: 100_000 };
const ALWAYS = new Set(["do", "char", "che", "teen", "das", "saat", "saath"]); // Everyday words too, so they need "sau" or "hazaar" after them.

/** "five hundred" becomes "500", "1.5 lakh" becomes "150000", "2k" becomes "2000". Other words stay. */
export function digits(text: string): string {
  const deva = text.replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966));
  const parts = deva.replace(/(\d)\s*k\b/gi, "$1 k").split(/(\s+|,(?!\d)|[;:!?()])/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (/^\s*$/.test(parts[i]!)) {
      out.push(parts[i]!);
      continue;
    }
    let total = 0;
    let now = 0;
    let used = 0;
    let last = i - 1;
    let scaled = false;
    for (let j = i; j < parts.length; j++) {
      const p = parts[j]!;
      if (/^\s*$/.test(p)) continue;
      const w = p.toLowerCase().replace(/-/g, " ").trim();
      const bits = w.split(" ");
      const ones = bits.every((b) => b in ONES) ? bits.reduce((n, b) => n + ONES[b]!, 0) : null;
      const num = /^(?:₹|rs\.?|inr)?\d[\d,]*(?:\.\d+)?$/.test(w) ? Number(w.replace(/[^\d.]/g, "")) : null;
      if (w in TENFOLD) {
        if (!used) break;
        const by = TENFOLD[w]!;
        if (by === 100) now = (now || 1) * 100;
        else {
          total += (now || 1) * by;
          now = 0;
        }
        scaled = true;
      } else if (ones !== null && (now === 0 || now % 100 === 0 || (now % 10 === 0 && ones < 10 && now < 100))) now += ones;
      else if (num !== null && !used) now = num;
      else if (w === "and" && used && scaled && parts.slice(j + 1).find((x) => x.trim()) && (parts.slice(j + 1).find((x) => x.trim()) ?? "").toLowerCase() in ONES) continue;
      else break;
      used++;
      last = j;
    }
    const first = parts[i]!.toLowerCase();
    const plain = used === 1 && /\d/.test(first);
    if (used && !plain && (scaled || (used >= 1 && first in ONES && !ALWAYS.has(first) && total + now >= 5))) {
      out.push(String(Math.round((total + now) * 100) / 100));
      i = last;
    } else out.push(parts[i]!);
  }
  return out.join("");
}

// ---- Days ---------------------------------------------------------------------------------------

const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEK_HI = ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/** A day named in the words, always today or before: spending has already happened. Returns the text without it. */
export function dayIn(text: string, today: string): { day: string | null; rest: string } {
  let day: string | null = null;
  let rest = ` ${text} `;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => string | null) => {
    if (day) return;
    const m = rest.match(re);
    if (!m) return;
    const d = fn(m);
    if (!d) return;
    day = d;
    rest = rest.replace(m[0], " ");
  };
  const [ty, tm] = today.split("-").map(Number) as [number, number, number];
  const dated = (d: number, m: number, y?: number): string | null => {
    if (d < 1 || d > 31 || m < 1 || m > 12) return null;
    let year = y ?? ty;
    if (year < 100) year += 2000;
    const at = new Date(year, m - 1, d);
    if (at.getMonth() !== m - 1) return null;
    const key = keyOf(at);
    return y === undefined && key > today ? keyOf(new Date(year - 1, m - 1, d)) : key;
  };
  take(/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => dated(Number(m[3]), Number(m[2]), Number(m[1])));
  take(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/, (m) => dated(Number(m[1]), Number(m[2]), Number(m[3])));
  take(new RegExp(`(?:\\bon\\s+)?(?<![\\d,.])(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+(?:of\\s+)?${MONTH}\\b(?:[\\s,-]+(20\\d{2}|\\d{2})(?!\\d))?`, "i"), (m) => dated(Number(m[1]), MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1, m[3] ? Number(m[3]) : undefined));
  take(new RegExp(`(?:\\bon\\s+)?\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?(?!\\d|[,.]\\d)`, "i"), (m) => dated(Number(m[2]), MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1, m[3] ? Number(m[3]) : undefined));
  take(/(?:\bon\s+)(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i, (m) => {
    const d = Number(m[1]);
    const here = dated(d, tm, ty);
    return here && here > today ? dated(d, tm === 1 ? 12 : tm - 1, tm === 1 ? ty - 1 : ty) : here;
  });
  take(/\b(\d{1,2})\s+days?\s+(?:ago|back|pehle)\b/i, (m) => dayBefore(today, Number(m[1])));
  take(/\b(?:the\s+)?day before yesterday\b|\bparso(?:n)?\b|परसों/i, () => dayBefore(today, 2));
  take(/\b(?:yesterday|last night|kal)\b|कल/i, () => dayBefore(today, 1));
  take(/\b(?:today|tonight|this (?:morning|afternoon|evening)|just now|aaj)\b|आज/i, () => today);
  const back = (dow: number) => {
    const [y, m, d] = today.split("-").map(Number) as [number, number, number];
    return dayBefore(today, (new Date(y, m - 1, d).getDay() - dow + 7) % 7);
  };
  take(/\b(?:on\s+|last\s+)?(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\b(?!\w)/i, (m) => back(WEEK.findIndex((w) => w.startsWith(m[1]!.toLowerCase().slice(0, 3)))));
  for (const [i, w] of WEEK_HI.entries()) take(new RegExp(`${w}(?:\\s*को)?`), () => back(i));
  return { day, rest: rest.replace(/\s+/g, " ").trim() };
}

// ---- Lines --------------------------------------------------------------------------------------

const CUR = "(?:₹|rs\\.?|inr|rupees?|rupaye?|rupay|bucks|रुपये|रुपए|रुपया|रु\\.?|/-)";
const NUM = "\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?";
const AMOUNT = new RegExp(`(?:(₹|\\b(?:rs\\.?|inr)|रु\\.?)\\s*)?(?<![\\w.])(${NUM})(?![\\d%])(?:\\s*(${CUR})(?![\\w]))?`, "gi");
const GOT = /\b(got|received|receive|earned|credited|refund(?:ed)?|salary|income|mila|mile|sold|cashback)\b|मिला|मिले|वेतन|सैलरी/i;
/** Words that only hold the sentence together. */
const FILLER = /\b(i|i've|we|my|me|a|an|the|for|of|on|at|to|in|from|with|and|then|also|just|paid|pay|spent|spend|spending|gave|given|bought|buy|had|ate|eat|drank|took|got|get|ordered|did|was|were|is|it|cost|costs|worth|around|about|total|rupees?|rs|inr|via|using|by|upi|cash|card|gpay|paytm|phonepe|ko|ka|ki|ke|se|me|mein|pe|par|liya|liye|diya|diye|khaya|kharida|kharch|kiya|hua|hai|maine|aur|phir)\b\.?/giu;
const FILLER_HI = /(?:^|\s)(मैंने|ने|को|का|की|के|से|में|पर|लिया|लिए|दिया|दिए|खाया|खरीदा|खरीदी|खर्च|किया|हुआ|है|और|फिर)(?=\s|$)/g;

const paise = (s: string) => Math.round(Number(s.replace(/,/g, "")) * 100);

interface Bit {
  text: string;
  amount: number;
}

/** One clause as (words, amount) pairs. */
function bitsOf(clause: string): Bit[] {
  const found = [...clause.matchAll(AMOUNT)].map((m) => ({ at: m.index, end: m.index + m[0].length, value: paise(m[2]!), marked: !!(m[1] || m[3]), raw: m[0] }));
  let real = found.some((f) => f.marked) ? found.filter((f) => f.marked) : found;
  if (real.length > 1) {
    // "2 burgers 390": a small number right before a thing counts it, when the price comes later.
    real = real.filter((f, i) => {
      const before = clause.slice(i ? real[i - 1]!.end : 0, f.at).replace(FILLER, " ").trim();
      const after = /^\s*\p{L}/u.test(clause.slice(f.end));
      return !(i < real.length - 1 && after && !before && f.value <= 2000);
    });
  }
  // A time or a count isn't money: "5 pm", "2 litres".
  real = real.filter((f) => f.marked || !/^\s*(?:am|pm|kg|kgs|g|gm|litres?|liters?|l|ml|km|kms|hours?|hrs?|minutes?|mins?|people|persons?|days?|pieces?|pcs|baje|बजे|:)(?![\p{L}])/iu.test(clause.slice(f.end)));
  if (!real.length) return [];
  if (real.length === 1) return [{ text: `${clause.slice(0, real[0]!.at)} ${clause.slice(real[0]!.end)}`, amount: real[0]!.value }];
  const lead = clause.slice(0, real[0]!.at).replace(FILLER, " ").replace(FILLER_HI, " ").trim();
  return real.map((f, i) => ({ text: lead ? clause.slice(i ? real[i - 1]!.end : 0, f.at) : clause.slice(f.end, real[i + 1]?.at ?? undefined), amount: f.value }));
}

const FIRST = new RegExp(`^(?:${FILLER.source}|मैंने|का|की|के|में|पर)(?=\\s|$)\\s*`, "iu");
const LAST = new RegExp(`\\s+(?:${FILLER.source}|को|लिया|लिए|दिया|दिए|खाया|खरीदा|खरीदी|खर्च|किया|हुआ|है)$`, "iu");
/** The words that say what it was, without the ones around them: "I ate a burger" is "burger", "auto to college" stays whole. */
function tidy(s: string): string {
  let t = s.replace(/(^|\s)[-–—:;,.]+(?=\s|$)/g, " ").replace(/\s+/g, " ").replace(/^[\s,.:;'’-]+|[\s,.:;-]+$/g, "").trim();
  for (let i = 0; i < 12; i++) {
    const next = ` ${t}`.replace(LAST, "").trim().replace(FIRST, "").replace(/^[\s,.:;'’-]+|[\s,.:;-]+$/g, "").trim();
    if (next === t) break;
    t = next;
  }
  return t;
}
const capital = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** The shop: one Crate knows, or a name said after "at" or "from". */
function shopOf(text: string): string {
  const known = shopIn(text);
  if (known) return known.name;
  const m = /\b(?:at|from)\s+((?:[\p{Lu}][\p{L}\p{N}&'’.-]*)(?:\s+[\p{Lu}][\p{L}\p{N}&'’.-]*){0,3})/u.exec(text);
  return m && !groupIn(m[1]!) ? m[1]!.trim() : "";
}

function incomeKind(text: string): string {
  const t = text.toLowerCase();
  if (/salary|वेतन|सैलरी|stipend/.test(t)) return "Salary";
  if (/refund|cashback|returned/.test(t)) return "Refund";
  if (/pocket/.test(t)) return "Pocket money";
  if (/freelance|client|project/.test(t)) return "Freelance";
  if (/interest/.test(t)) return "Interest";
  if (/sold|sale/.test(t)) return "Sales";
  return INCOME.find((k) => t.includes(k.toLowerCase())) ?? "Other";
}

/** Every spending in what was said or typed. Empty when there's no amount in it. */
export function readSpending(input: string, today: string, taught: Taught = {}): Said[] {
  const text = digits(input).replace(/\s+/g, " ").trim();
  if (!text) return [];
  // A comma inside a number isn't a break; one after it is.
  const clauses = text.split(/\s*(?:;|\n|,(?!\d{2,3}(?!\d))|\.(?=\s+\p{L})|\s(?:and then|then|plus|and|aur|phir|और|फिर)\s)\s*/iu).filter(Boolean);
  const out: Said[] = [];
  let day = today;
  let waiting = "";
  let got: boolean | null = null;
  for (const clause of clauses) {
    const d = dayIn(clause, today);
    if (d.day) day = d.day;
    const bits = bitsOf(d.rest);
    if (!bits.length) {
      waiting = `${waiting} ${d.rest}`.trim();
      // "I ate a burger at McDonald's, 390 rupees": the words come first. After an amount they belong to it: "390, a burger".
      continue;
    }
    for (const b of bits) {
      const words = waiting ? `${tidy(waiting)}, ${b.text}` : b.text;
      waiting = "";
      if (b.amount <= 0 || b.amount > 1e13) continue;
      if (GOT.test(words)) got = !/\bgot\b/i.test(words) || !groupIn(words) || /\b(salary|refund|cashback)\b/i.test(words);
      else if (/\b(spent|paid|bought|ate|gave)\b/i.test(words) || got === null) got = false;
      const type = got ? "Received" : "Spent";
      const shop = type === "Spent" ? shopOf(words) : "";
      const note = capital(tidy(shop ? words.replace(new RegExp(`\\b(?:at|from)\\s+${shop.replace(/'s$/, "").replace(/[^\p{L}\p{N}]/gu, ".?")}(?:'?s)?`, "iu"), " ") : words));
      const place = type === "Received" ? { category: incomeKind(words), sub: "" } : sortInto(words, shop, taught);
      out.push({ date: day, type, category: place.category, sub: place.sub, shop, amount: b.amount, note: note && note.toLowerCase() !== shop.toLowerCase() ? note.slice(0, 120) : "" });
    }
  }
  // "390 rupees, a burger": the words that came last belong to the only amount.
  if (waiting && out.length === 1 && !out[0]!.note) {
    const e = out[0]!;
    const shop = e.shop || shopOf(waiting);
    const place = e.type === "Spent" ? sortInto(waiting, shop, taught) : { category: incomeKind(waiting), sub: "" };
    out[0] = { ...e, shop, ...place, note: capital(tidy(waiting)).slice(0, 120) };
  }
  return out;
}

/** Whether a line is about money at all: it has an amount, and either a currency, or a word that costs money and little else. */
export function soundsLikeMoney(input: string, today: string): boolean {
  if (/\?\s*$/.test(input) || /https?:\/\//i.test(input)) return false;
  const text = digits(input);
  const said = readSpending(input, today);
  if (!said.length) return false;
  if (new RegExp(`(?:₹|\\b(?:rs\\.?|inr)|रु\\.?)\\s*\\d|\\d\\s*(?:${CUR})(?!\\w)`, "i").test(text)) return true;
  if (/\b(spent|paid|bought|kharch|salary)\b|खर्च/i.test(text)) return true;
  if (/\b(call|meet|remind|email|submit|send|tomorrow|at \d{1,2}(?::\d\d)?\s*(?:am|pm)?|every|deadline)\b/i.test(text)) return false;
  return said.every((s) => s.category !== "Other" || s.shop) && text.split(" ").length <= 14 * said.length;
}
