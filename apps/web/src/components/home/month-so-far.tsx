"use client";

import { cx } from "@crate/ui";
import Link from "next/link";
import { useMemo } from "react";
import { LimitBar } from "@/components/money/charts";
import { useMoney } from "@/components/money/use-money";
import { inDays } from "@/components/dates/use-file-dates";
import { useT } from "@/lib/i18n";
import { daysTo } from "@/lib/money/month";
import { localDay, sum } from "@/lib/tools/money";

/** On Home: what this month came to so far, and the bills due in the next week. Nothing until Money is used. */
export function MonthSoFar({ className }: { className?: string }) {
  const t = useT();
  const { entries, settings, show } = useMoney();
  const today = localDay();
  const { spent, now } = useMemo(() => {
    const here = entries.filter((e) => e.date.startsWith(today.slice(0, 7)));
    return { spent: sum(here, "Spent"), now: sum(here.filter((e) => e.date === today), "Spent") };
  }, [entries, today]);
  const due = settings.bills.map((b) => ({ ...b, left: daysTo(b.due, today) })).filter((b) => b.left <= 7).sort((a, b) => a.left - b.left);
  if (!entries.length && !settings.bills.length) return null;
  return (
    <section aria-labelledby="month-heading" className={className}>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 id="month-heading" className="text-md font-semibold tracking-[-0.01em] text-ink">
          {t("Money this month")}
        </h3>
        <Link href="/app/money/" className="text-xs font-medium text-ink-3 hover:text-ink">
          {t("Open Money")}
        </Link>
      </div>
      <div className="rounded-xl bg-surface p-4 shadow-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={cx("text-2xl font-semibold tracking-tight", settings.limit > 0 && spent > settings.limit && "text-danger")}>{show(spent)}</span>
          <span className="text-sm text-ink-2">
            {t("spent")}
            {settings.limit ? `, ${spent > settings.limit ? `${show(spent - settings.limit)} over your limit` : `${show(settings.limit - spent)} left`}` : ""}
          </span>
        </p>
        {settings.limit ? <LimitBar spent={spent} limit={settings.limit} className="mt-3" /> : null}
        <p className="mt-2 text-xs text-ink-3">{now ? `${show(now)} today` : t("Nothing spent today")}</p>
        {due.length ? (
          <ul className="mt-3 border-t border-line-subtle pt-2">
            {due.slice(0, 4).map((b) => (
              <li key={b.id} className="flex justify-between gap-3 py-1 text-sm">
                <span className="min-w-0 truncate">{b.name}</span>
                <span className={cx("shrink-0 text-xs", b.left < 0 ? "text-danger" : "text-ink-2")}>
                  {b.amount ? `${show(b.amount)} · ` : ""}
                  {b.left < 0 ? `${-b.left} ${b.left === -1 ? "day" : "days"} late` : inDays(b.left).toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
