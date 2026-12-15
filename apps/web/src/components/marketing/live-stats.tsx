"use client";

import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { usePeopleCount, useOnlineNow } from "@/lib/account/live-stats";

const fmt = new Intl.NumberFormat("en-IN");
const SHOWCASE_KEY = "crate.showcase";

/**
 * Showcase mode, for recording or presenting the site: open it with ?showcase (remembered for the
 * tab; ?showcase=off ends it). The hero then shows sample numbers, clearly tagged as samples.
 * Ordinary visitors never see them; they get the real counts. Returns the sample online count, or null.
 */
function useShowcase(): number | null {
  const [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("showcase");
      if (q === "off") window.sessionStorage.removeItem(SHOWCASE_KEY);
      else if (q !== null) window.sessionStorage.setItem(SHOWCASE_KEY, "1");
      if (window.sessionStorage.getItem(SHOWCASE_KEY) === "1") setOn(sampleOnline(Date.now())); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {
      // No session storage: stay on the real numbers.
    }
  }, []);
  return on;
}

/** A small, steady pseudo-random number from a seed, so the sample stays put within an hour. */
function seeded(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Sample online count: a few hundred, drifting gently from hour to hour rather than jumping. */
function sampleOnline(now: number): number {
  const hour = Math.floor(now / 3_600_000);
  const day = Math.floor(hour / 24);
  const base = 300 + Math.round(seeded(day) * 400); // 300–700 for the day
  const drift = Math.round((seeded(hour) - 0.5) * 120); // ±60 within the hour
  return Math.min(940, Math.max(120, base + drift));
}

const pill = "crate-enter inline-flex h-8 items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3 text-[13px] text-[#404040] shadow-[0_1px_2px_rgb(0_0_0/0.04)]";

function OnlineDot() {
  return (
    <span aria-hidden className="relative grid size-2.5 place-items-center">
      <span className="absolute inset-0 animate-ping rounded-full bg-[#22C55E] opacity-60 motion-reduce:animate-none" />
      <span className="relative size-2 rounded-full bg-[#22C55E]" />
    </span>
  );
}

/**
 * The hero's numbers: people online right now and accounts made, each shown once it has been read.
 * In showcase mode, sample numbers with a "Sample numbers" tag instead.
 */
export function LiveStats() {
  const showcase = useShowcase();
  const online = useOnlineNow();
  const people = usePeopleCount();

  if (showcase !== null) {
    const sample = showcase;
    return (
      <ul aria-label="Sample numbers for a showcase" className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <li className={pill}>
          <OnlineDot />
          <b className="font-semibold tabular-nums text-[#0A0A0A]">{fmt.format(sample)}</b> online now
        </li>
        <li className={pill}>
          <Users size={14} aria-hidden className="text-[#2747D9]" />
          <b className="font-semibold text-[#0A0A0A]">10K+</b> people joined in 7 days
        </li>
        <li className="text-[11px] font-medium uppercase tracking-wider text-[#A3A3A3]">Sample numbers</li>
      </ul>
    );
  }

  if (online === null && people === null) return <div aria-hidden className="mt-5 h-8" />;
  return (
    <ul aria-label="Crate right now" className="mt-5 flex flex-wrap justify-center gap-2">
      {online !== null ? (
        <li className={pill}>
          <OnlineDot />
          <b className="font-semibold tabular-nums text-[#0A0A0A]">{fmt.format(online)}</b> online now
        </li>
      ) : null}
      {people !== null ? (
        <li className={pill}>
          <Users size={14} aria-hidden className="text-[#2747D9]" />
          <b className="font-semibold tabular-nums text-[#0A0A0A]">{fmt.format(people)}</b> {people === 1 ? "person uses" : "people use"} Crate
        </li>
      ) : null}
    </ul>
  );
}
