"use client";

import { Button, cx, IconButton, inputClass, Segmented, Tooltip, useToast } from "@crate/ui";
import { ChevronLeft, ChevronRight, FileText, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { addMoney, byCategory, CATEGORIES, isMoney, localDay, plain, readMoney, removeMoney, shiftMonth, sum, toPaise, type Entry } from "@/lib/tools/money";
import { panel, useToolFile } from "./common";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "BDT", "NPR"];
const CURRENCY_KEY = "crate:currency";
const monthName = (m: string, style: "long" | "short") => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString(undefined, style === "long" ? { month: "long", year: "numeric" } : { month: "short" });

/** Type an amount, tap a category: saved. Everything is in "Expenses.csv". */
export default function MoneyTool() {
  const toast = useToast();
  const { navigate } = useShell();
  const { file, text, update } = useToolFile("money", "Expenses.csv", "text/csv");
  const [currency, setCurrency] = useState(() => localStorage.getItem(CURRENCY_KEY) ?? "INR");
  const [type, setType] = useState<Entry["type"]>("Spent");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => localDay());
  const [month, setMonth] = useState(() => localDay().slice(0, 7));
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const usable = text === null || !text.trim() || isMoney(text);
  const { entries, skipped } = useMemo(() => (text && usable ? readMoney(text) : { entries: [], skipped: 0 }), [text, usable]);
  const show = useMemo(() => {
    const [whole, exact] = [0, 2].map((digits) => new Intl.NumberFormat(currency === "INR" ? "en-IN" : undefined, { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits }));
    return (paise: number) => (paise % 100 ? exact! : whole!).format(paise / 100);
  }, [currency]);

  const mine = useMemo(() => {
    // Categories used before come first, by how often, so the usual ones are always in the same reach.
    const used = new Map<string, number>();
    for (const e of entries) if (e.type === type) used.set(e.category, (used.get(e.category) ?? 0) + 1);
    const own = [...used].filter(([c]) => !(CATEGORIES[type] as readonly string[]).includes(c)).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    return [...CATEGORIES[type].slice(0, -1), ...own.slice(0, 6), "Other"];
  }, [entries, type]);
  const here = entries.filter((e) => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);
  const [spent, got] = [sum(here, "Spent"), sum(here, "Received")];
  const groups = byCategory(here, "Spent");
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => ({ m, spent: sum(entries.filter((e) => e.date.startsWith(m)), "Spent") }));
  const top = Math.max(1, ...months.map((m) => m.spent));

  const add = async (category: string) => {
    const paise = toPaise(amount);
    if (paise === null || !date) return setWrong(true);
    setBusy(true);
    try {
      await update((t) => addMoney(t, { date, type, category, amount: paise, note: note.trim() }));
      setAmount("");
      setNote("");
      setMonth(date.slice(0, 7));
      toast.show({ message: `${type === "Spent" ? "Spent" : "Received"} ${show(paise)}: ${category}.` });
    } catch (e) {
      toast.show({ message: `It wasn't saved. ${describeError(e)}`, tone: "danger" });
    }
    setBusy(false);
  };
  const remove = async (e: Entry) => {
    try {
      await update((t) => removeMoney(t, e));
      toast.show({ message: `Removed ${show(e.amount)}: ${e.category}.`, action: { label: "Undo", onClick: () => void update((t) => addMoney(t, e)).catch(() => undefined) } });
    } catch (err) {
      toast.show({ message: describeError(err), tone: "danger" });
    }
  };

  if (!usable) return <p className="max-w-[60ch] text-sm text-ink-2">The file “{file?.name}” in your library doesn&apos;t have the columns Date, Type, Category, Amount and Note, so Crate won&apos;t change it. Rename that file, and a new one is started here.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <section className={cx(panel, "flex flex-col gap-3 self-start")} aria-label="Add an entry">
        <Segmented label="Type" className="self-start" value={type} onValueChange={setType} options={[{ value: "Spent", label: "Spent" }, { value: "Received", label: "Received" }]} />
        <label className="block text-xs font-medium text-ink-2">
          Amount
          <input
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={amount}
            aria-invalid={wrong || undefined}
            onChange={(e) => {
              setAmount(e.target.value);
              setWrong(false);
            }}
            className={cx(inputClass, "mt-1 h-14 text-2xl font-semibold tabular-nums")}
          />
        </label>
        {wrong ? (
          <p role="alert" className="text-xs text-danger">
            Type an amount first, such as 120 or 99.50.
          </p>
        ) : null}
        <div role="group" aria-label="Category: tap one to save" className="flex flex-wrap gap-1.5">
          {mine.map((c) => (
            <button key={c} type="button" disabled={busy || text === null} onClick={() => void add(c)} className="min-h-9 rounded-full border border-line-subtle bg-surface px-3.5 text-sm outline-none transition-colors hover:border-accent hover:bg-selected focus-visible:shadow-focus disabled:opacity-50">
              {c}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-3">Tap a category to save.</p>
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="Note" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          <input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-4">
        <section className={panel}>
          <div className="flex items-center gap-1">
            <IconButton label="Month before" size="sm" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft size={16} aria-hidden />
            </IconButton>
            <h3 className="min-w-[130px] text-center text-sm font-semibold" aria-live="polite">
              {monthName(month, "long")}
            </h3>
            <IconButton label="Month after" size="sm" onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight size={16} aria-hidden />
            </IconButton>
            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                localStorage.setItem(CURRENCY_KEY, e.target.value);
              }}
              className={cx(inputClass, "ml-auto max-w-[92px]")}
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <dt className="text-xs text-ink-2">Spent</dt>
              <dd className="text-2xl font-semibold tracking-tight">{show(spent)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Received</dt>
              <dd className="text-2xl font-semibold tracking-tight">{show(got)}</dd>
            </div>
          </dl>
          {entries.length ? (
            <div className="mt-5 grid gap-6 sm:grid-cols-2">
              <figure>
                <figcaption className="mb-2 text-xs font-medium text-ink-2">Spent by category</figcaption>
                {groups.length ? (
                  <ul className="flex flex-col gap-2">
                    {groups.map((g) => (
                      <li key={g.category} title={`${g.category}: ${show(g.amount)}, ${Math.round((g.amount / spent) * 100)}%`}>
                        <span className="flex justify-between gap-2 text-xs">
                          <span className="truncate">{g.category}</span>
                          <span className="tabular-nums text-ink-2">{show(g.amount)}</span>
                        </span>
                        <span aria-hidden className="mt-1 block h-2 rounded-r-[4px] bg-accent" style={{ width: `${Math.max(1, (g.amount / groups[0]!.amount) * 100)}%` }} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-ink-3">Nothing spent this month.</p>
                )}
              </figure>
              <figure>
                <figcaption className="mb-2 text-xs font-medium text-ink-2">Spent in the last 6 months</figcaption>
                <div className="flex h-36 items-stretch border-b border-line">
                  {months.map(({ m, spent: s }) => (
                    <Tooltip key={m} content={`${monthName(m, "long")}: ${show(s)}`}>
                      <button type="button" aria-label={`${monthName(m, "long")}: ${show(s)}`} aria-pressed={m === month} onClick={() => setMonth(m)} className="group flex flex-1 items-end justify-center rounded-sm outline-none hover:bg-hover focus-visible:shadow-focus">
                        <span className={cx("w-6 max-w-[70%] rounded-t-[4px]", m === month ? "bg-accent" : "bg-accent/45 group-hover:bg-accent/70")} style={{ height: s ? `${Math.max(2, (s / top) * 92)}%` : 0 }} />
                      </button>
                    </Tooltip>
                  ))}
                </div>
                <div aria-hidden className="mt-1 flex text-2xs text-ink-3">
                  {months.map(({ m }) => (
                    <span key={m} className={cx("flex-1 text-center", m === month && "font-semibold text-ink")}>
                      {monthName(m, "short")}
                    </span>
                  ))}
                </div>
              </figure>
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink-3">{text === null ? "Opening…" : "Your charts appear after the first entry."}</p>
          )}
        </section>
        {here.length ? (
          <ul aria-label={`Entries in ${monthName(month, "long")}`} className="divide-y divide-line-subtle overflow-hidden rounded-lg border border-line-subtle bg-surface">
            {here.map((e) => (
              <li key={e.row} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-14 shrink-0 text-xs text-ink-3">{new Date(`${e.date}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                <span className="min-w-0 flex-1 truncate">
                  {e.category}
                  {e.note ? <span className="text-ink-3"> · {e.note}</span> : null}
                </span>
                <span className="tabular-nums">
                  {e.type === "Received" ? "+" : ""}
                  {show(e.amount)}
                </span>
                <IconButton label={`Remove ${e.category} ${plain(e.amount)}`} size="sm" onClick={() => void remove(e)}>
                  <Trash2 size={14} aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : null}
        {file ? (
          <p className="text-xs text-ink-3">
            {skipped ? `${skipped} ${skipped === 1 ? "row has" : "rows have"} a date or amount Crate can't read, so ${skipped === 1 ? "it isn't" : "they aren't"} counted. ` : ""}
            <Button size="xs" variant="ghost" icon={<FileText size={12} aria-hidden />} onClick={() => navigate(fileHref(file.id))}>
              Open {file.name}
            </Button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
