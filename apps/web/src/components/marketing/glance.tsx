import { cx } from "@crate/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { FEATURE_COUNT } from "@/lib/all-features";

/**
 * The line under every demo and video: what was just shown is one thing out of a counted list, and the
 * list is a press away. `shown` is how many of them the demo above really went through.
 */
export function Glance({ shown = 1, className }: { shown?: number; className?: string }) {
  return (
    <Link href="/features/#everything" className={cx("glance group mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[18px] border border-white/[0.12] px-5 py-3.5 text-left outline-none transition-colors hover:border-white/30 focus-visible:shadow-focus md:px-7", className)}>
      <span className="flex items-baseline gap-1.5 text-[26px] font-medium leading-none tracking-[-0.045em] tabular-nums text-white md:text-[30px]">
        {shown}
        <span aria-hidden className="text-white/45">/</span>
        <span className="sr-only">of</span>
        <span className="site-ink">{FEATURE_COUNT}</span>
      </span>
      <span className="min-w-[20ch] flex-1 text-[14.5px] leading-[1.4] text-white/75">
        <b className="font-semibold text-white">Just a glance.</b> {shown === 1 ? "That is one thing Crate does." : `Those are ${shown} things Crate does.`} There are {FEATURE_COUNT - shown} more.
      </span>
      <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-white">
        See the list <ArrowRight size={14} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
