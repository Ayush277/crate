/** Sums for the Money place. Crate does the sums itself, never an AI, so every total is exact. */
import { byCategory, shiftMonth, sum, type Entry } from "../tools/money.ts";
import { placeOf } from "./groups.ts";

/** Entries under today's groups, whatever they were called when they were saved. */
export const grouped = (list: readonly Entry[]): Entry[] => list.map((e) => (e.type === "Spent" ? { ...e, ...placeOf(e.category, e.sub) } : e));

export type Span = "day" | "week" | "month";
const pad = (n: number) => String(n).padStart(2, "0");
const parse = (key: string) => {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const plusDays = (key: string, n: number) => {
  const d = parse(key);
  d.setDate(d.getDate() + n);
  return keyOf(d);
};
export const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

/** The first and last day of the span a day is in. Weeks start on Monday. */
export function rangeOf(span: Span, day: string): [string, string] {
  if (span === "day") return [day, day];
  if (span === "month") return [`${day.slice(0, 7)}-01`, `${day.slice(0, 7)}-${pad(daysIn(day.slice(0, 7)))}`];
  const from = plusDays(day, -((parse(day).getDay() + 6) % 7));
  return [from, plusDays(from, 6)];
}
export function moveSpan(span: Span, day: string, by: number): string {
  if (span === "day") return plusDays(day, by);
  if (span === "week") return plusDays(day, by * 7);
  const m = shiftMonth(day.slice(0, 7), by);
  return `${m}-${pad(Math.min(Number(day.slice(8)), daysIn(m)))}`;
}
export const between = (list: readonly Entry[], [from, to]: readonly [string, string]) => list.filter((e) => e.date >= from && e.date <= to);

export interface GroupSum {
  name: string;
  amount: number;
  /** The month's limit for this group, or 0. */
  limit: number;
  subs: { name: string; amount: number }[];
}
export function groupSums(list: readonly Entry[], limits: Readonly<Record<string, number>> = {}): GroupSum[] {
  return byCategory(list, "Spent").map(({ category, amount }) => {
    const subs = new Map<string, number>();
    for (const e of list) if (e.type === "Spent" && e.category === category && e.sub) subs.set(e.sub, (subs.get(e.sub) ?? 0) + e.amount);
    return { name: category, amount, limit: limits[category] ?? 0, subs: [...subs].map(([name, a]) => ({ name, amount: a })).sort((a, b) => b.amount - a.amount) };
  });
}

/** What was spent on each day from `from` to `to`. */
export function perDay(list: readonly Entry[], [from, to]: readonly [string, string]): { day: string; amount: number }[] {
  const by = new Map<string, number>();
  for (const e of list) if (e.type === "Spent") by.set(e.date, (by.get(e.date) ?? 0) + e.amount);
  const out: { day: string; amount: number }[] = [];
  for (let d = from; d <= to && out.length < 400; d = plusDays(d, 1)) out.push({ day: d, amount: by.get(d) ?? 0 });
  return out;
}

export type Near = "fine" | "close" | "over";
/** Close is 80% of the limit. */
export const nearLimit = (spent: number, limit: number): Near => (!limit ? "fine" : spent > limit ? "over" : spent >= limit * 0.8 ? "close" : "fine");

export interface MonthReport {
  month: string;
  spent: number;
  got: number;
  limit: number;
  /** The month before, up to the same day when this month isn't over. */
  before: number;
  groups: GroupSum[];
  /** Groups that changed the most since the month before. */
  moved: { name: string; now: number; before: number }[];
  biggest: Entry[];
  /** Per day so far. */
  average: number;
  /** What can still be spent each day to stay inside the limit, this month only. */
  left: number | null;
}

export function monthReport(all: readonly Entry[], month: string, today: string, limit: number, limits: Readonly<Record<string, number>>): MonthReport {
  const list = grouped(all);
  const current = month === today.slice(0, 7);
  const upTo = current ? Number(today.slice(8)) : daysIn(month);
  const here = list.filter((e) => e.date.startsWith(month));
  const last = shiftMonth(month, -1);
  const then = list.filter((e) => e.date.startsWith(last) && Number(e.date.slice(8)) <= (current ? upTo : 31));
  const groups = groupSums(here, limits);
  const spent = sum(here, "Spent");
  const names = new Set([...groups.map((g) => g.name), ...groupSums(then).map((g) => g.name)]);
  const old = new Map(groupSums(then).map((g) => [g.name, g.amount]));
  const moved = [...names].map((name) => ({ name, now: groups.find((g) => g.name === name)?.amount ?? 0, before: old.get(name) ?? 0 })).filter((m) => m.now !== m.before);
  const rest = daysIn(month) - upTo + 1;
  return {
    month,
    spent,
    got: sum(here, "Received"),
    limit,
    before: sum(then, "Spent"),
    groups,
    moved: moved.sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before)).slice(0, 5),
    biggest: here.filter((e) => e.type === "Spent").sort((a, b) => b.amount - a.amount).slice(0, 5),
    average: Math.round(spent / upTo),
    left: current && limit ? Math.max(0, Math.floor((limit - spent) / rest)) : null,
  };
}

// ---- Bills to pay ---------------------------------------------------------------------------------

export interface DueBill {
  id: string;
  name: string;
  /** In paise; 0 when it changes each time. */
  amount: number;
  /** The next date it's due, yyyy-mm-dd. */
  due: string;
  repeat: "once" | "monthly" | "quarterly" | "yearly";
  category: string;
  sub: string;
}
const STEP = { monthly: 1, quarterly: 3, yearly: 12 } as const;
/** When it's due after this one. Null for a bill that comes once. `on` keeps the 31st as the 31st after a short month. */
export function nextDue(b: DueBill, on = Number(b.due.slice(8))): string | null {
  if (b.repeat === "once") return null;
  const m = shiftMonth(b.due.slice(0, 7), STEP[b.repeat]);
  return `${m}-${pad(Math.min(on, daysIn(m)))}`;
}
export const daysTo = (day: string, today: string) => Math.round((parse(day).getTime() - parse(today).getTime()) / 86_400_000);
