"use client";

import { Users } from "lucide-react";
import { usePeopleCount, useOnlineNow } from "@/lib/account/live-stats";

const fmt = new Intl.NumberFormat("en-IN");

/**
 * The hero's real numbers: people online right now and accounts made. Each one
 * appears only once it has been read, so nothing on the page is a guess or a placeholder.
 */
export function LiveStats() {
  const online = useOnlineNow();
  const people = usePeopleCount();
  if (online === null && people === null) return <div aria-hidden className="mt-5 h-8" />;
  const pill = "crate-enter inline-flex h-8 items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3 text-[13px] text-[#404040] shadow-[0_1px_2px_rgb(0_0_0/0.04)]";
  return (
    <ul aria-label="Crate right now" className="mt-5 flex flex-wrap justify-center gap-2">
      {online !== null ? (
        <li className={pill}>
          <span aria-hidden className="relative grid size-2.5 place-items-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#22C55E] opacity-60 motion-reduce:animate-none" />
            <span className="relative size-2 rounded-full bg-[#22C55E]" />
          </span>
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
