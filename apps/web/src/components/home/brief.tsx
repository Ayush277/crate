"use client";

import { cx } from "@crate/ui";
import { BellRing, CalendarClock, ChevronRight, ListTodo, Users, WalletCards } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useNotices } from "@/components/shell/use-notices";
import { useT } from "@/lib/i18n";
import type { About, Notice } from "@/lib/notices";

const ICONS: Partial<Record<About, typeof ListTodo>> = { tasks: ListTodo, money: WalletCards, date: CalendarClock, work: BellRing };
const SHOWN = 6;
const KEY = "crate.brief.rows";
const never = () => () => undefined;

/**
 * What needs you today, from every part of Crate, on one card: late tasks, bills, dates, papers from
 * clients. The bell tells the same things as they happen; this is the list to start the day with.
 */
export function Brief({ className }: { className?: string }) {
  const t = useT();
  const { list, ready } = useNotices(false);
  const [all, setAll] = useState(false);
  // Last time's height is kept free while it loads, so nothing below it jumps.
  const before = useSyncExternalStore(never, () => Number(localStorage.getItem(KEY)) || 0, () => 0);
  const items = list.filter((n): n is Notice & { href: string } => n.at === undefined && n.tone !== "good" && Boolean(ICONS[n.about] && n.href));
  const rows = Math.ceil(Math.min(items.length, SHOWN) / 2);
  useEffect(() => {
    if (ready) localStorage.setItem(KEY, String(rows));
  }, [ready, rows]);
  if (!ready) return before ? <div aria-hidden className={className} style={{ height: 60 + before * 56 }} /> : null;
  if (!items.length) return null;
  return (
    <section aria-labelledby="brief-heading" className={cx("rounded-xl bg-surface p-2 shadow-1", className)}>
      <div className="flex items-baseline justify-between px-2 pb-1.5 pt-2">
        <h3 id="brief-heading" className="text-md font-semibold tracking-[-0.01em] text-ink">
          {t("What needs you today")}
        </h3>
        {items.length > SHOWN ? (
          <button type="button" onClick={() => setAll(!all)} className="rounded-xs text-xs font-medium text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus">
            {all ? t("Show less") : t("{n} more", { n: items.length - SHOWN })}
          </button>
        ) : null}
      </div>
      <ul className="grid md:grid-cols-2">
        {items.slice(0, all ? undefined : SHOWN).map((n) => {
          const Icon = n.id.startsWith("client:") ? Users : ICONS[n.about]!;
          return (
            <li key={n.id} className="min-w-0">
              <Link href={n.href} className="group flex h-14 items-center gap-3 rounded-lg px-2 outline-none hover:bg-hover focus-visible:shadow-focus">
                <span aria-hidden className={cx("grid size-9 shrink-0 place-items-center rounded-md", n.tone === "bad" ? "bg-danger/10 text-danger" : "bg-warn/12 text-warn")}>
                  <Icon size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{n.title}</span>
                  {n.note ? <span className="block truncate text-xs text-ink-2">{n.note}</span> : null}
                </span>
                <ChevronRight size={14} aria-hidden className="shrink-0 text-ink-3 opacity-0 group-hover:opacity-100" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
