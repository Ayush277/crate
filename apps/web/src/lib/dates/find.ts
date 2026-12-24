/**
 * Finds the dates in a file that ask something of you: when a bill is due, a form closes, a policy
 * runs out. Works on the words already read on this device, and only takes a date that stands
 * beside words saying what it's for, so a date of issue or a birthday is never picked up.
 */

export type DateKind = "Payment due" | "Last date" | "Expires" | "Renewal" | "Exam" | "Interview" | "Journey" | "Appointment" | "Joining" | "Ends";

export interface FoundDate {
  /** YYYY-MM-DD */
  day: string;
  what: DateKind;
  /** The words it was read from. */
  line: string;
}

const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** 5 March 2026 · 5-Mar-26 · March 5, 2026 · 2026-03-05 · 05/03/2026 */
const DATE = `(?<!\\d)(?:(?<d1>\\d{1,2})(?:st|nd|rd|th)?[ \\-/.,]{0,2}(?:day of )?(?:of )?(?<m1>${MONTH})\\b[ \\-/.,'’]{0,3}(?<y1>\\d{4}|\\d{2})\\b|(?<m2>${MONTH})\\b\\.? ?(?<d2>\\d{1,2})(?:st|nd|rd|th)?,? ?(?<y2>\\d{4})\\b|(?<y3>\\d{4})-(?<m3>\\d{1,2})-(?<d3>\\d{1,2})\\b|\\b(?<d4>\\d{1,2})[/.-](?<m4>\\d{1,2})[/.-](?<y4>\\d{4}|\\d{2})\\b)`;

const pad = (n: number) => String(n).padStart(2, "0");
function toDay(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || y < 1990 || y > 2100 || d > new Date(y, m, 0).getDate()) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
function dayOf(g: Record<string, string | undefined>): string | null {
  const month = (s: string) => SHORT.indexOf(s.slice(0, 3).toLowerCase()) + 1;
  if (g.m1) return toDay(Number(g.y1), month(g.m1), Number(g.d1));
  if (g.m2) return toDay(Number(g.y2), month(g.m2), Number(g.d2));
  if (g.y3) return toDay(Number(g.y3), Number(g.m3), Number(g.d3));
  // Day first, unless that can't be right.
  const [a, b, y] = [Number(g.d4), Number(g.m4), Number(g.y4)];
  return b > 12 ? toDay(y, a, b) : toDay(y, b, a);
}
function datesIn(s: string): { day: string; at: number }[] {
  return [...s.matchAll(new RegExp(DATE, "gi"))].flatMap((m) => {
    const day = dayOf(m.groups ?? {});
    return day ? [{ day, at: m.index }] : [];
  });
}

/** Closest meaning first: a day found for one of these isn't taken again by a later one. */
const CUES: { what: DateKind; re: RegExp }[] = [
  { what: "Renewal", re: /\b(renewal (date|due)|renews? on|next (premium|renewal)( due)?( date)?)\b/gi },
  { what: "Payment due", re: /\b(last date (of|for) payment|(payment )?due (date|on|by)|due(?=\s*:)|pay(able|ment)? (by|before|on or before)|next (payment|instal?lment|emi)( due)?( date)?)\b/gi },
  { what: "Exam", re: /\b((exam(ination)?|test) date|date of (the )?(exam(ination)?|test)|exam(ination)? (is |will be )?(held |scheduled )?(on|for))\b/gi },
  { what: "Interview", re: /\b(interview date|date of (the )?interview|interview (is |will be )?(held |scheduled )?(on|for)|reporting date)\b/gi },
  { what: "Last date", re: /\b((last|closing|final|cut-?off) date|deadline|(submit(ted)?|apply|register|respond|reply|rsvp|return|submission) (it )?(by|before|on or before)|on or before)\b/gi },
  { what: "Expires", re: /\b(expir(y|es|ation|ing)( date| on)?|valid(ity)? (till|until|up ?to|thru|through|to)|valid(ity)? date|best before|use by)\b/gi },
  { what: "Journey", re: /\b(departure( date)?|departs( on)?|date of journey|journey date|travel date|check-?in( date)?)\b/gi },
  { what: "Appointment", re: /\b(appointment( date| on)?|next visit|follow-?up( date| on)?)\b/gi },
  { what: "Joining", re: /\b(date of joining|joining date|join(ing)? (us )?on)\b/gi },
  { what: "Ends", re: /\b(end date|ends on|date of completion|completion date)\b/gi },
];
/** Cheap look before the real one: most files have none of these. */
const ANY = /\b(due|deadline|last date|closing|cut-?off|expir|valid|renew|exam|test date|interview|reporting|on or before|by|departure|departs|journey|travel|check-?in|appointment|visit|follow|join|ends?|period|term|completion|best before|return|pay)/i;

/** Things with a run of dates that ends: “valid from … to …”. A bank statement's period isn't one. */
const RUNS = /\b(valid(ity)?|policy|insurance|insured|lease|rent(al)?|tenancy|licen[cs]e|agreement|cover(age)?|warranty|subscription|membership|contract)\b/i;
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, six: 6, nine: 9, ten: 10, eleven: 11, twelve: 12, "twenty four": 24, "thirty six": 36 };

const clip = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > 140 ? `${t.slice(0, 139).trimEnd()}…` : t;
};

const PAGES = 6;
const CHARS = 30_000;
const MOST = 12;

export function findDates(pages: readonly string[]): FoundDate[] {
  const text = pages.slice(0, PAGES).join("\n").slice(0, CHARS);
  if (!ANY.test(text) || !/\d/.test(text)) return [];
  const lines = text
    .split("\n")
    .map((l) => l.replace(/[*_`|]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const out: FoundDate[] = [];
  const add = (day: string, what: DateKind, line: string) => {
    if (!out.some((o) => o.day === day)) out.push({ day, what, line: clip(line) });
  };

  for (const { what, re } of CUES) {
    for (const [i, line] of lines.entries()) {
      for (const m of line.matchAll(re)) {
        const end = m.index + m[0].length;
        const after = line.slice(end, end + 90);
        const here = datesIn(after)[0];
        if (here) {
          const gap = after.slice(0, here.at);
          // Another label or sentence in between: the date belongs to that one.
          if (gap.length <= 50 && !/\bdate\b|[.;] /i.test(gap)) add(here.day, what, line);
          continue;
        }
        // A label with its date in the line below, as in the boxes at the top of a bill.
        const next = lines[i + 1];
        if (!next || line.length > 160) continue;
        const below = datesIn(next);
        const labels = [...line.matchAll(/\b(date|due|deadline|departure|arrival|expiry|valid (till|until|up ?to|from))\b( date\b)?/gi)];
        if (below.length !== labels.length || !below.length) continue;
        const at = labels.findIndex((l) => l.index + l[0].length > m.index && l.index < end);
        if (at >= 0) add(below[at]!.day, what, `${m[0]}: ${next}`);
      }
    }
  }

  // Agreements and policies say how long they run, often across two lines.
  const flat = lines.join(" ");
  if (RUNS.test(flat)) {
    for (const m of flat.matchAll(new RegExp(`${DATE}\\s*(?:to|till|until|up ?to|through|and ending on|–|-)\\s*(?:the )?`, "gi"))) {
      if (!RUNS.test(flat.slice(Math.max(0, m.index - 120), m.index))) continue;
      const rest = flat.slice(m.index + m[0].length, m.index + m[0].length + 40);
      const till = datesIn(rest)[0];
      if (till && till.at <= 3) add(till.day, "Ends", flat.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30));
    }
    const long = new RegExp(`\\b(?:period|term|tenure|duration) of (?:\\(?(\\d{1,2})\\)?|(${Object.keys(NUMBERS).join("|")}))\\s*(?:\\([^)]{1,20}\\)\\s*)?(months?|years?)[^.]{0,60}?\\b(?:from|commencing|starting|beginning|effect)\\b[^.\\d]{0,25}`, "gi");
    for (const m of flat.matchAll(long)) {
      const start = datesIn(flat.slice(m.index + m[0].length, m.index + m[0].length + 40))[0];
      const n = m[1] ? Number(m[1]) : NUMBERS[m[2]!.toLowerCase()]!;
      if (!start || start.at > 3 || !n) continue;
      const [y, mo, d] = start.day.split("-").map(Number) as [number, number, number];
      const months = /^y/i.test(m[3]!) ? n * 12 : n;
      // The day before the same date comes round again.
      const last = new Date(y, mo - 1 + months, d - 1);
      const day = toDay(last.getFullYear(), last.getMonth() + 1, last.getDate());
      if (day) add(day, "Ends", flat.slice(m.index, m.index + m[0].length + 30));
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day)).slice(-MOST);
}
