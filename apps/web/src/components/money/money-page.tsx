"use client";

import { Button, cx, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuTrigger, Segmented, useToast } from "@crate/ui";
import { ChevronLeft, ChevronRight, FileText, Gauge, MoreHorizontal, ReceiptText } from "lucide-react";
import { useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { between, groupSums, monthReport, moveSpan, nearLimit, perDay, rangeOf, type Span } from "@/lib/money/month";
import { monthTitle, reportBook, reportHtml, verdict } from "@/lib/money/report";
import { fileHref } from "@/lib/places";
import { toolHref } from "@/lib/tools/list";
import { localDay, shiftMonth, sum } from "@/lib/tools/money";
import { AddMoney } from "./add-money";
import { GroupBars, LimitBar, TimeBars, type Bar } from "./charts";
import { DueBills } from "./due-bills";
import { Entries } from "./entries";
import { LimitsDialog } from "./limits-dialog";
import { CURRENCIES, useMoney } from "./use-money";

const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00`).toLocaleDateString(undefined, o);
const titleOf = (span: Span, day: string, today: string) => {
  const [from, to] = rangeOf(span, day);
  if (span === "month") return fmt(from, { month: "long", year: "numeric" });
  if (span === "week") return from <= today && today <= to ? "This week" : `${fmt(from, { day: "numeric", month: "short" })} to ${fmt(to, { day: "numeric", month: "short" })}`;
  return day === today ? "Today" : fmt(day, { weekday: "short", day: "numeric", month: "long" });
};

/** What comes in and goes out: said in plain words, kept in an ordinary spreadsheet file. */
export function MoneyPage() {
  const money = useMoney();
  const toast = useToast();
  const { createFile } = useLibrary();
  const { navigate } = useShell();
  const today = localDay();
  const [span, setSpan] = useState<Span>("month");
  const [day, setDay] = useState(today);
  const [limits, setLimits] = useState(false);
  const [making, setMaking] = useState(false);
  const { entries, settings, show } = money;

  const range = rangeOf(span, day);
  const month = day.slice(0, 7);
  const current = month === today.slice(0, 7);
  const here = useMemo(() => between(entries, rangeOf(span, day)), [entries, span, day]);
  const report = useMemo(() => monthReport(entries, month, today, settings.limit, settings.limits), [entries, month, today, settings]);
  const spent = sum(here, "Spent");
  const got = sum(here, "Received");
  const groups = span === "month" ? report.groups : groupSums(here);
  const average = useMemo(() => {
    const past = [1, 2, 3].map((n) => sum(entries.filter((e) => e.date.startsWith(shiftMonth(today.slice(0, 7), -n))), "Spent")).filter(Boolean);
    return past.length ? Math.round(past.reduce((a, b) => a + b, 0) / past.length / 100) * 100 : 0;
  }, [entries, today]);

  const dayBars: Bar[] = useMemo(() => {
    const r = rangeOf(span === "day" ? "week" : span, day);
    return perDay(entries, r).map(({ day: d, amount }) => {
      const n = Number(d.slice(8));
      return { key: d, amount, on: span === "day" ? d === day : d === today, title: fmt(d, { weekday: "short", day: "numeric", month: "short" }), label: span === "month" ? (n === 1 || n % 5 === 0 ? String(n) : "") : fmt(d, { weekday: "short" }) };
    });
  }, [entries, span, day, today]);
  const monthBars: Bar[] = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => ({ key: m, amount: sum(entries.filter((e) => e.date.startsWith(m)), "Spent"), on: m === month, title: fmt(`${m}-01`, { month: "long", year: "numeric" }), label: fmt(`${m}-01`, { month: "short" }) })),
    [entries, month],
  );

  const makeReport = async (kind: "pdf" | "xlsx") => {
    setMaking(true);
    try {
      const list = entries.filter((e) => e.date.startsWith(month));
      const name = `Money ${monthTitle(month)}`;
      let blob: Blob;
      if (kind === "pdf") {
        const { htmlToPdf } = await import("@/lib/pdf/from-html");
        blob = new Blob([(await htmlToPdf(reportHtml(report, list, show, current), name)).pdf], { type: "application/pdf" });
      } else blob = await reportBook(report, list);
      navigate(fileHref((await createFile(`${name}.${kind}`, null, blob)).id));
    } catch (e) {
      toast.show({ message: `The report couldn't be made. ${describeError(e)}`, tone: "danger" });
      setMaking(false);
    }
  };

  const near = span === "month" && settings.limit ? nearLimit(spent, settings.limit) : "fine";
  const said = span === "month" ? verdict(report, show, current) : "";
  const go = (to: string) => {
    setDay(to);
  };

  return (
    <AppPage
      title="Money"
      description="Say what you spent. Crate sorts it and adds it up."
      actions={
        <>
          <Button icon={<Gauge size={14} aria-hidden />} disabled={!money.ready} onClick={() => setLimits(true)}>
            Limits
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button icon={<FileText size={14} aria-hidden />} disabled={!entries.length || making}>
                {making ? "Making it…" : "Month report"}
              </Button>
            </MenuTrigger>
            <MenuContent align="end" label="Month report">
              <MenuItem onSelect={() => void makeReport("pdf")}>PDF to read or send</MenuItem>
              <MenuItem onSelect={() => void makeReport("xlsx")}>Excel with live sums</MenuItem>
            </MenuContent>
          </Menu>
          <Menu>
            <MenuTrigger asChild>
              <IconButton label="More">
                <MoreHorizontal size={16} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end" label="More">
              <MenuItem icon={<ReceiptText size={14} aria-hidden />} onSelect={() => navigate(toolHref("invoice"))}>
                Make a bill or invoice
              </MenuItem>
              {money.file ? (
                <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => navigate(fileHref(money.file!.id))}>
                  Open {money.file.name}
                </MenuItem>
              ) : null}
            </MenuContent>
          </Menu>
        </>
      }
    >
      {!money.usable ? (
        <p className="mb-4 max-w-[60ch] rounded-lg bg-sunken p-4 text-sm text-ink-2">
          The file “{money.file?.name}” doesn&apos;t have the columns Date, Type, Category, Amount and Note, so Crate won&apos;t change it. Rename that file, and a new one is started here.
        </p>
      ) : null}
      {money.problem ? <p role="alert" className="mb-4 rounded-lg bg-sunken p-4 text-sm text-danger">{money.problem}</p> : null}
      <AddMoney money={money} onAdded={go} />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Segmented<Span>
          label="Show"
          value={span}
          onValueChange={setSpan}
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
          ]}
        />
        <div className="flex items-center gap-1">
          <IconButton label="Earlier" size="sm" onClick={() => go(moveSpan(span, day, -1))}>
          <ChevronLeft size={16} aria-hidden />
        </IconButton>
        <h3 className="min-w-[140px] text-center text-sm font-semibold" aria-live="polite">
          {titleOf(span, day, today)}
        </h3>
        <IconButton label="Later" size="sm" disabled={range[1] >= today && !entries.some((e) => e.date > range[1])} onClick={() => go(moveSpan(span, day, 1))}>
          <ChevronRight size={16} aria-hidden />
        </IconButton>
        </div>
        {today < range[0] || today > range[1] ? (
          <Button size="sm" variant="ghost" onClick={() => go(today)}>
            Today
          </Button>
        ) : null}
        <select aria-label="Currency" value={money.currency} onChange={(e) => money.setCurrency(e.target.value)} className={cx(inputClass, "ml-auto !w-[84px]")}>
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="mt-3 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="Totals" className="rounded-xl bg-surface p-5 shadow-1 lg:col-span-2">
          <dl className="flex flex-wrap items-end gap-x-12 gap-y-4">
            <div>
              <dt className="text-xs text-ink-2">Spent</dt>
              <dd className={cx("text-3xl font-semibold tracking-tight", near === "over" && "text-danger")}>{show(spent)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Received</dt>
              <dd className="text-xl font-semibold tracking-tight">{show(got)}</dd>
            </div>
            {span === "month" && report.left !== null ? (
              <div>
                <dt className="text-xs text-ink-2">You can still spend</dt>
                <dd className="text-xl font-semibold tracking-tight">{show(Math.floor(report.left / 100) * 100)} a day</dd>
              </div>
            ) : span === "month" && spent ? (
              <div>
                <dt className="text-xs text-ink-2">A day, so far</dt>
                <dd className="text-xl font-semibold tracking-tight">{show(Math.round(report.average / 100) * 100)}</dd>
              </div>
            ) : null}
          </dl>
          {span === "month" && settings.limit ? <LimitBar spent={spent} limit={settings.limit} className="mt-4" /> : null}
          <p className="mt-3 min-h-5 text-sm text-ink-2">
            {said || (span === "month" && !settings.limit ? (
              <button type="button" onClick={() => setLimits(true)} className="rounded-xs text-accent outline-none hover:underline focus-visible:shadow-focus">
                Set a limit for the month
              </button>
            ) : null)}
          </p>
        </section>
        <div className="flex min-w-0 flex-col gap-4">
          {entries.length ? (
            <figure className="rounded-xl bg-surface p-4 shadow-1">
              <figcaption className="mb-2 px-2 text-md font-semibold tracking-[-0.01em]">Where it went</figcaption>
              {groups.length ? <GroupBars groups={groups} total={spent} show={show} limits={span === "month"} /> : <p className="px-2 text-sm text-ink-3">Nothing spent {span === "day" ? "on this day" : span === "week" ? "in this week" : "in this month"}.</p>}
            </figure>
          ) : null}
          <DueBills money={money} onPaid={go} />
        </div>
        {entries.length ? (
          <div className="flex min-w-0 flex-col gap-4">
            <figure className="rounded-xl bg-surface p-4 shadow-1">
              <figcaption className="text-md font-semibold tracking-[-0.01em]">Each day</figcaption>
              <TimeBars bars={dayBars} show={show} onPick={(d) => { setSpan("day"); go(d); }} />
            </figure>
            <figure className="rounded-xl bg-surface p-4 shadow-1">
              <figcaption className="text-md font-semibold tracking-[-0.01em]">Last 6 months</figcaption>
              <TimeBars bars={monthBars} show={show} onPick={(m) => { setSpan("month"); go(m === today.slice(0, 7) ? today : `${m}-01`); }} />
            </figure>
          </div>
        ) : null}
      </div>

      {here.length ? (
        <div className="mt-4">
          <Entries list={here} today={today} money={money} />
        </div>
      ) : null}
      {money.skipped ? <p className="mt-4 text-xs text-ink-3">{money.skipped === 1 ? "One row in the file has a date or amount Crate can't read, so it isn't counted." : `${money.skipped} rows in the file have a date or amount Crate can't read, so they aren't counted.`}</p> : null}
      {limits ? <LimitsDialog money={money} average={average} onClose={() => setLimits(false)} /> : null}
    </AppPage>
  );
}
