"use client";

import { useCallback, useMemo, useState } from "react";
import { z } from "zod";
import { useDataFile, useKeptFile } from "@/components/library/use-data-file";
import { lessonKey, type Taught } from "@/lib/money/groups";
import { grouped } from "@/lib/money/month";
import type { Said } from "@/lib/money/say";
import { addMoney, changeMoney, isMoney, readMoney, removeMoney, type Entry, type NewEntry } from "@/lib/tools/money";

const amounts = z.record(z.string(), z.number().nonnegative());
const billSchema = z.object({
  id: z.string(),
  name: z.string(),
  amount: z.number().nonnegative(),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** The day of the month it was first due, so the 31st stays the 31st. */
  on: z.number().int().min(1).max(31),
  repeat: z.enum(["once", "monthly", "quarterly", "yearly"]),
  category: z.string(),
  sub: z.string().default(""),
});
export type KeptBill = z.infer<typeof billSchema>;
const settingsSchema = z.object({
  /** For the whole month, in paise. 0 is no limit. */
  limit: z.number().nonnegative().default(0),
  limits: amounts.default({}),
  taught: z.record(z.string(), z.object({ category: z.string(), sub: z.string() })).default({}),
  bills: z.array(billSchema).default([]),
});
export type MoneySettings = z.infer<typeof settingsSchema>;
const NONE: MoneySettings = { limit: 0, limits: {}, taught: {}, bills: [] };

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "BDT", "NPR"];
const CURRENCY_KEY = "crate:currency";
const readCurrency = () => {
  try {
    return localStorage.getItem(CURRENCY_KEY) ?? "INR";
  } catch {
    return "INR";
  }
};
export function moneyFormat(currency: string) {
  const [whole, exact] = [0, 2].map((digits) => new Intl.NumberFormat(currency === "INR" ? "en-IN" : undefined, { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits }));
  return (paise: number) => (paise % 100 ? exact! : whole!).format(paise / 100);
}

export const entryOf = (s: Said, source: string, bill = ""): NewEntry => ({ date: s.date, type: s.type, category: s.category, sub: s.sub, amount: s.amount, shop: s.shop, note: s.note, source, bill });

/** Everything about money: the entries in “Expenses.csv”, the limits and bills beside them, and ways to change them. */
export function useMoney() {
  const { file, text, update } = useKeptFile("money", "Expenses.csv", "text/csv");
  const kept = useDataFile("money", "Money.json", settingsSchema);
  const [currency, setIt] = useState(readCurrency);
  const usable = text === null || !text.trim() || isMoney(text);
  const { entries, skipped } = useMemo(() => {
    const r = text && usable ? readMoney(text) : { entries: [], skipped: 0 };
    return { entries: grouped(r.entries), skipped: r.skipped };
  }, [text, usable]);
  const show = useMemo(() => moneyFormat(currency), [currency]);
  const { change } = kept;

  const guard = useCallback((t: string) => {
    if (t.trim() && !isMoney(t)) throw new Error("Expenses.csv doesn't have the columns Date, Type, Category, Amount and Note, so Crate won't change it. Rename that file, and a new one is started.");
    return t;
  }, []);
  const add = useCallback((...list: NewEntry[]) => update((t) => addMoney(guard(t), ...list)), [update, guard]);
  // The list shows today's groups; the file may still have older names for them, so it's found by its row.
  const real = (t: string, e: Entry) => readMoney(t).entries.find((x) => x.row === e.row && x.amount === e.amount && x.date === e.date) ?? e;
  const remove = useCallback((e: Entry) => update((t) => removeMoney(t, real(t, e))), [update]);
  const edit = useCallback((e: Entry, patch: Partial<NewEntry>) => update((t) => changeMoney(t, real(t, e), patch)), [update]);
  /** Takes the last ones with these details out again. */
  const takeBack = useCallback(
    (list: NewEntry[]) =>
      update((t) =>
        list.reduceRight((now, n) => {
          const e = readMoney(now).entries.findLast((x) => x.date === n.date && x.amount === n.amount && x.type === n.type && x.category === n.category && x.shop === n.shop && x.note === n.note);
          return e ? removeMoney(now, e) : now;
        }, t),
      ),
    [update],
  );
  const teach = useCallback(
    (e: { shop: string; note: string }, category: string, sub: string) => {
      const key = lessonKey(e);
      return key ? change((s) => ({ ...s, taught: { ...s.taught, [key]: { category, sub } } })) : Promise.resolve();
    },
    [change],
  );
  const setCurrency = useCallback((c: string) => {
    setIt(c);
    localStorage.setItem(CURRENCY_KEY, c);
  }, []);

  return {
    file,
    ready: text !== null && (kept.value !== null || kept.problem !== null),
    usable,
    entries,
    skipped,
    settings: kept.value ?? NONE,
    problem: kept.problem,
    setSettings: change,
    taught: (kept.value?.taught ?? {}) as Taught,
    show,
    currency,
    setCurrency,
    add,
    remove,
    edit,
    takeBack,
    teach,
  };
}
export type Money = ReturnType<typeof useMoney>;
