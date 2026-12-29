"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LONG_ASKED, LONG_FILE } from "@/lib/demo-pages";

/* The first screen's demo: forty pages nobody wants to read. Ask one of three questions and a light
 * runs over every page, stops at the right one, and that page opens at its line. Left alone it goes
 * through the questions itself. The look is `.pages-*` in site.css. */

const EVERY_MS = 7000;
/** Lengths of the grey lines on each small page, so no two neighbours look the same. */
const LINES = [
  [70, 96, 88, 92, 60, 94, 80],
  [52, 90, 97, 84, 91, 72, 40],
  [80, 94, 66, 98, 87, 93, 56],
  [64, 88, 95, 90, 48, 0, 0],
];

export function PagesDemo() {
  const [n, setN] = useState(0);
  const [mine, setMine] = useState(false);
  /** Counts the runs, so the light starts again even for the same question. */
  const [run, setRun] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const x = LONG_ASKED[n]!;

  useEffect(() => {
    if (mine || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let on = false;
    const io = new IntersectionObserver(([e]) => (on = !!e?.isIntersecting), { threshold: 0.35 });
    if (root.current) io.observe(root.current);
    const t = setInterval(() => {
      if (!on) return;
      setN((i) => (i + 1) % LONG_ASKED.length);
      setRun((r) => r + 1);
    }, EVERY_MS);
    return () => {
      clearInterval(t);
      io.disconnect();
    };
  }, [mine]);

  const ask = (i: number) => {
    setMine(true);
    setN(i);
    setRun((r) => r + 1);
  };

  return (
    <div ref={root} role="group" aria-label="A 40-page file you can ask" className="overflow-hidden rounded-[20px] bg-[#07080D] text-left text-white">
      <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
        <span aria-hidden className="mr-1 flex gap-1.5 max-md:hidden">
          <i className="size-2.5 rounded-full bg-[#FF5F57]" />
          <i className="size-2.5 rounded-full bg-[#FEBC2E]" />
          <i className="size-2.5 rounded-full bg-[#28C840]" />
        </span>
        <FileTypeIcon ext="pdf" family="pdf" size={18} />
        <span className="truncate text-[13px] font-medium text-white/90">{LONG_FILE.name}</span>
        <span className="shrink-0 text-[13px] text-white/55">{LONG_FILE.pages} pages</span>
        <span className="ml-auto text-right text-[12px] text-white/55 max-md:hidden">Made-up policy, answers written ahead</span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5 p-4 md:p-6">
          <div role="group" aria-label="Ask one of these" className="flex flex-col gap-1.5">
            {LONG_ASKED.map((y, i) => (
              <button
                key={y.q}
                type="button"
                aria-pressed={i === n}
                onClick={() => ask(i)}
                className={cx(
                  "flex min-h-11 items-center gap-3 rounded-[12px] border px-3.5 text-left text-[15px] outline-none transition-colors focus-visible:shadow-focus",
                  i === n ? "border-white/30 bg-white/[0.1] font-medium text-white" : "border-white/[0.09] text-white/70 hover:border-white/25 hover:text-white",
                )}
              >
                <Search size={15} aria-hidden className={i === n ? "text-[#8FA6FF]" : "text-white/40"} />
                {y.q}
              </button>
            ))}
          </div>
          <div key={run} aria-hidden data-run={run > 0 || undefined} className="pages-wall grid grid-cols-10 gap-[5px] md:gap-2">
            {Array.from({ length: LONG_FILE.pages }, (_, i) => (
              <span key={i} data-found={i + 1 === x.page || undefined} className="pages-page" style={{ "--i": i } as CSSProperties}>
                {LINES[(i * 7 + (i >> 2)) % LINES.length]!.map((w, j) => (
                  <i key={j} style={{ width: `${w}%` }} />
                ))}
                <b>{i + 1}</b>
              </span>
            ))}
          </div>
        </div>

        <div key={run} data-run={run > 0 || undefined} className="pages-answer flex flex-col gap-4 border-white/[0.08] p-4 max-lg:border-t md:p-6 lg:border-l">
          <p className="text-[clamp(18px,1.7vw,21px)] font-medium leading-[1.4] tracking-[-0.015em] text-white">
            {x.a}{" "}
            <span className="ml-0.5 inline-block rounded-[6px] bg-[#3357F0] px-2 py-0.5 align-[2px] text-[12.5px] font-semibold tracking-normal text-white">Page {x.page}</span>
          </p>
          <article className="flex-1 rounded-[12px] bg-[#FBFAF7] px-5 py-5 text-[#1B1B1F] shadow-[0_24px_60px_-24px_rgb(51_87_240/0.65)] md:px-7 md:py-6">
            <header className="flex items-baseline justify-between gap-3 border-b border-black/10 pb-2.5">
              <h3 className="text-[15px] font-semibold">{x.heading}</h3>
              <span className="shrink-0 text-[12px] tabular-nums text-[#5E5E66]">
                {x.page} of {LONG_FILE.pages}
              </span>
            </header>
            <ul className="mt-3 space-y-3 text-[13.5px] leading-[1.6]">
              {x.lines.map((l, i) => (
                <li key={l}>{i === x.proof ? <mark className="pages-mark">{l}</mark> : <span className="text-[#4B4B53]">{l}</span>}</li>
              ))}
            </ul>
          </article>
          <Link href="/app/?example" className="inline-flex items-center gap-1.5 self-start rounded-xs text-[14px] font-medium text-white outline-none hover:underline focus-visible:shadow-focus">
            Open a working example, no account needed <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}
