"use client";

import { cx, Tooltip } from "@crate/ui";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { nearLimit, type GroupSum, type Near } from "@/lib/money/month";

const tone: Record<Near, string> = { fine: "bg-accent", close: "bg-warn", over: "bg-danger" };

/** How much of a limit is used. Says it in words too, never by colour alone. */
export function LimitBar({ spent, limit, className }: { spent: number; limit: number; className?: string }) {
  const near = nearLimit(spent, limit);
  return (
    <span role="img" aria-label={`${Math.round((spent / limit) * 100)}% of the limit used`} className={cx("block h-2 overflow-hidden rounded-full bg-sunken", className)}>
      <span className={cx("block h-full rounded-full transition-[width] duration-[var(--motion-slow,300ms)] motion-reduce:transition-none", tone[near])} style={{ width: `${Math.min(100, (spent / limit) * 100)}%` }} />
    </span>
  );
}

/** Where the money went. Each group opens to the smaller ones inside it. */
export function GroupBars({ groups, total, show, limits }: { groups: GroupSum[]; total: number; show: (n: number) => string; /** Limits are for a month, so they only show on one. */ limits: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const top = Math.max(1, groups[0]?.amount ?? 1);
  return (
    <ul className="flex flex-col gap-1">
      {groups.map((g) => {
        const near = limits ? nearLimit(g.amount, g.limit) : "fine";
        const more = g.subs.length > 0;
        return (
          <li key={g.name}>
            <button type="button" disabled={!more} aria-expanded={more ? open === g.name : undefined} onClick={() => setOpen(open === g.name ? null : g.name)} className="block w-full rounded-md px-2 py-1.5 text-left outline-none enabled:hover:bg-hover focus-visible:shadow-focus">
              <span className="flex items-baseline gap-2 text-sm">
                <ChevronRight size={12} aria-hidden className={cx("shrink-0 self-center text-ink-3 transition-transform motion-reduce:transition-none", open === g.name && "rotate-90", !more && "invisible")} />
                <span className="min-w-0 flex-1 truncate">{g.name}</span>
                <span className="tabular-nums">{show(g.amount)}</span>
                <span className="w-9 text-right text-xs tabular-nums text-ink-3">{Math.round((g.amount / total) * 100)}%</span>
              </span>
              <span aria-hidden className="ml-5 mt-1 block h-2 rounded-r-xs" style={{ width: `calc((100% - 20px) * ${Math.max(0.01, g.amount / top)})`, background: near === "over" ? "var(--danger)" : near === "close" ? "var(--warn)" : "var(--accent)" }} />
              {limits && g.limit ? <span className={cx("ml-5 mt-1 block text-xs", near === "over" ? "text-danger" : "text-ink-3")}>{near === "over" ? `${show(g.amount - g.limit)} over its limit of ${show(g.limit)}` : `${show(g.limit - g.amount)} left of ${show(g.limit)}`}</span> : null}
            </button>
            {open === g.name ? (
              <ul className="mb-1 ml-7 border-l border-line-subtle pl-3">
                {g.subs.map((s) => (
                  <li key={s.name} className="flex justify-between gap-2 py-0.5 text-xs text-ink-2">
                    <span className="truncate">{s.name}</span>
                    <span className="tabular-nums">{show(s.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export interface Bar {
  key: string;
  /** Under the bar. "" leaves it out where there are too many to read. */
  label: string;
  /** On hover, and for screen readers. */
  title: string;
  amount: number;
  on: boolean;
}
/** Thin bars over time: days of a week or month, or months. Pressing one goes there. */
export function TimeBars({ bars, show, onPick }: { bars: Bar[]; show: (n: number) => string; onPick: (key: string) => void }) {
  const top = Math.max(1, ...bars.map((b) => b.amount));
  const tight = bars.length > 14;
  return (
    <div>
      <div className="mb-1 text-right text-2xs tabular-nums text-ink-3">most {show(top === 1 ? 0 : top)}</div>
      <div className="flex h-32 items-stretch gap-[2px] border-b border-line">
        {bars.map((b) => (
          <Tooltip key={b.key} content={`${b.title}: ${show(b.amount)}`}>
            <button type="button" aria-label={`${b.title}: ${show(b.amount)}`} aria-pressed={b.on} onClick={() => onPick(b.key)} className="group flex min-w-0 flex-1 items-end justify-center rounded-t-sm outline-none hover:bg-hover focus-visible:shadow-focus">
              <span className={cx("w-full rounded-t-[4px]", tight ? "max-w-[12px]" : "max-w-[24px]", b.on ? "bg-accent" : "bg-accent/45 group-hover:bg-accent/70")} style={{ height: b.amount ? `${Math.max(3, (b.amount / top) * 94)}%` : 0 }} />
            </button>
          </Tooltip>
        ))}
      </div>
      <div aria-hidden className="mt-1 flex gap-[2px] text-2xs text-ink-3">
        {bars.map((b) => (
          <span key={b.key} className={cx("min-w-0 flex-1 overflow-visible whitespace-nowrap text-center", b.on && "font-semibold text-ink")}>
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}
