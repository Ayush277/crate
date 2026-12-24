"use client";

import { cx } from "@crate/ui";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { fileHref } from "@/lib/places";
import { parseDay } from "@/lib/planner/model";
import { toolHref } from "@/lib/tools/list";
import { inDays, useFileDates } from "./use-file-dates";

const SHOWN = 4;
const DAYS = 30;

/** The day of the month over its name, like a page of a small calendar. */
export function DayTile({ day, soon }: { day: string; soon: boolean }) {
  const d = parseDay(day);
  return (
    <span aria-hidden className={cx("grid size-10 shrink-0 place-items-center content-center rounded-md leading-none", soon ? "bg-accent text-accent-ink" : "bg-accent/12 text-accent")}>
      <span className="text-md font-semibold leading-none tabular-nums">{d.getDate()}</span>
      <span className="mt-0.5 text-2xs font-medium leading-none">{d.toLocaleDateString(undefined, { month: "short" })}</span>
    </span>
  );
}

/** On Home: dates from your files in the next month. Nothing at all when there are none. */
export function ComingUp({ className }: { className?: string }) {
  const t = useT();
  const near = useFileDates()?.filter((d) => !d.hidden && d.left <= DAYS) ?? [];
  if (!near.length) return null;
  return (
    <section aria-labelledby="coming-heading" className={className}>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 id="coming-heading" className="text-md font-semibold tracking-[-0.01em] text-ink">
          {t("Coming up in your files")}
        </h3>
        <Link href={toolHref("dates")} className="text-xs font-medium text-ink-3 hover:text-ink">
          {t("See all")}
        </Link>
      </div>
      <ul className="rounded-xl bg-surface p-2 shadow-1">
        {near.slice(0, SHOWN).map((d) => (
          <li key={d.key}>
            <Link href={fileHref(d.file.id)} title={d.line} className="flex items-center gap-3 rounded-lg p-2 outline-none hover:bg-hover focus-visible:shadow-focus">
              <DayTile day={d.day} soon={d.left <= 1} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{d.file.name}</span>
                <span className="block truncate text-xs text-ink-3">
                  {d.what} · {inDays(d.left).toLowerCase()}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
