/** Answers "how much did I spend on food last week?" straight from the entries: exact, instant, and no AI. */
import type { Entry } from "../tools/money.ts";
import { GROUPS, groupIn, shopIn, wordsOf } from "./groups.ts";
import { daysIn, plusDays, rangeOf } from "./month.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function periodIn(q: string, today: string): { range: [string, string]; words: string } {
  const month = (y: number, m: number): [string, string] => [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(daysIn(`${y}-${pad(m)}`))}`];
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  if (/\b(?:today|aaj)\b|आज/i.test(q)) return { range: [today, today], words: "today" };
  if (/\byesterday\b/i.test(q)) return { range: [plusDays(today, -1), plusDays(today, -1)], words: "yesterday" };
  if (/\blast week\b/i.test(q)) return { range: rangeOf("week", plusDays(today, -7)), words: "last week" };
  if (/\bweek\b|\bhafte\b/i.test(q)) return { range: rangeOf("week", today), words: "this week" };
  if (/\b(?:last|previous|pichhle|pichle) (?:month|mahine)\b/i.test(q)) return { range: m === 1 ? month(y - 1, 12) : month(y, m - 1), words: "last month" };
  const last = /\blast (\d{1,3}) days\b/i.exec(q);
  if (last) return { range: [plusDays(today, 1 - Number(last[1])), today], words: `in the last ${last[1]} days` };
  if (/\blast year\b/i.test(q)) return { range: [`${y - 1}-01-01`, `${y - 1}-12-31`], words: "last year" };
  if (/\b(?:this )?year\b|\bsaal\b/i.test(q)) return { range: [`${y}-01-01`, `${y}-12-31`], words: "this year" };
  if (/\b(?:ever|in all|all time|total so far)\b/i.test(q)) return { range: ["0000", "9999"], words: "in all" };
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b(?:\s+(20\d\d))?/i.exec(q);
  if (named) {
    const n = MONTHS.indexOf(named[1]!.toLowerCase()) + 1;
    const year = named[2] ? Number(named[2]) : n > m ? y - 1 : y;
    return { range: month(year, n), words: `in ${new Date(year, n - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}` };
  }
  return { range: month(y, m), words: "this month" };
}

export interface MoneyAnswer {
  /** The sentence before and after the amount. */
  lead: string;
  amount: number;
  count: number;
  /** A day inside the period, to open Money at. */
  day: string;
}

export function answerMoney(question: string, entries: readonly Entry[], today: string): MoneyAnswer | null {
  const q = question.toLowerCase();
  if (!/\b(?:how much|total|kitna|kitne|sum of|spending|spent|spend|kharch\w*|earned?|received?|income)\b|कितना|खर्च/i.test(q) || !/\b(?:spen[dt]\w*|kharch\w*|cost|paid|pay|go(?:es|ne)? on|expenses?|earn(?:ed)?|receive[d]?|income|got)\b|खर्च/i.test(q)) return null;
  const got = /\b(?:earn(?:ed)?|receive[d]?|income|got)\b/i.test(q) && !/spen|kharch|paid/i.test(q);
  const { range, words } = periodIn(q, today);
  const within = entries.filter((e) => e.type === (got ? "Received" : "Spent") && e.date >= range[0] && e.date <= range[1]);
  const day = range[1] > today ? today : range[1];
  const total = (list: readonly Entry[], what: string): MoneyAnswer => ({ lead: `${got ? "You received" : "You spent"}${what} ${words}`, amount: list.reduce((n, e) => n + e.amount, 0), count: list.length, day });
  if (got) return total(within, "");
  // A shop or person named in the entries, then a known shop, then a group.
  const asked = new Set(wordsOf(q));
  const own = [...new Set(entries.map((e) => e.shop).filter((s) => s.length > 2))].sort((a, b) => b.length - a.length).find((s) => wordsOf(s).every((w) => asked.has(w) || asked.has(`${w}'s`)));
  const shop = own ?? shopIn(q)?.name;
  if (shop) return total(within.filter((e) => e.shop.toLowerCase() === shop.toLowerCase()), ` at ${shop}`);
  const whole = GROUPS.find((g) => g.name !== "Other" && (q.includes(g.name.toLowerCase()) || wordsOf(g.name).some((w) => w.length > 3 && !["money", "drinks", "bills", "matters"].includes(w) && asked.has(w))));
  const sub = GROUPS.flatMap((g) => g.subs.map((s) => ({ g: g.name, s }))).find(({ s }) => q.includes(s.toLowerCase()));
  if (sub) return total(within.filter((e) => e.category === sub.g && e.sub === sub.s), ` on ${sub.s.toLowerCase()}`);
  if (whole) return total(within.filter((e) => e.category === whole.name), ` on ${whole.name.toLowerCase()}`);
  const place = groupIn(q.replace(/\b(?:how much|did|do|i|spend|spent|on|in|this|last|month|week|year|total|bills?)\b/g, " "));
  if (place) return total(within.filter((e) => e.category === place.category && (!place.sub || e.sub === place.sub)), ` on ${(place.sub || place.category).toLowerCase()}`);
  return total(within, "");
}
