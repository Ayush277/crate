"use client";

import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import Link from "next/link";
import { OPEN_HREF } from "./site/ui";
import { useEffect, useRef, useState } from "react";

/** Cycles through items every `every` ms, unless the person asks for reduced motion. */
function useCycle(length: number, every: number) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % length), every);
    return () => window.clearInterval(t);
  }, [length, every]);
  return i;
}

/**
 * Words that take turns in a fixed-height window: the old one slides up and out as the new one
 * slides in, and the window glides to the new word's width. Nothing around it moves up or down.
 * Decorative: give screen readers the full text separately.
 */
export function Ticker({ words, every = 2600, className }: { words: string[]; every?: number; className?: string }) {
  const i = useCycle(words.length, every);
  const [prev, setPrev] = useState<number | null>(null);
  const [shown, setShown] = useState(i);
  if (i !== shown) {
    setPrev(shown);
    setShown(i);
  }
  const measure = useRef<HTMLSpanElement>(null);
  const [widths, setWidths] = useState<number[]>([]);
  useEffect(() => {
    const read = () => setWidths(Array.from(measure.current?.children ?? []).map((c) => Math.ceil((c as HTMLElement).getBoundingClientRect().width)));
    read();
    void document.fonts?.ready.then(read);
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [words]);
  return (
    <span aria-hidden className={`crate-ticker ${className ?? ""}`} style={{ width: widths[i] ? `${widths[i]}px` : "auto" }}>
      <span ref={measure} className="invisible flex gap-0" style={{ position: "absolute" }}>
        {words.map((w) => (
          <span key={w} className="whitespace-nowrap">
            {w}
          </span>
        ))}
      </span>
      {prev !== null ? (
        <span key={`out-${prev}-${i}`} className="crate-tick-out">
          {words[prev]}
        </span>
      ) : null}
      <span key={`in-${i}`} className={prev !== null ? "crate-tick-in" : undefined} style={widths[i] ? undefined : { position: "static" }}>
        {words[i]}
      </span>
    </span>
  );
}

const NEWS = [
  "Photo to 50 KB, scans, GST invoices",
  "Read mode, EPUB books and iPhone photos",
  "Crate for Mac is here",
  "Live editing on sheets, PDFs, Word and code",
  "Crate uses a fraction of an office suite's memory",
  "Short share links, encrypted",
  "Edit together, live and encrypted",
  "Crate in Hindi, Spanish and French",
  "Turn PDFs into Word files",
  "Print or save as PDF",
  "Spell check as you write",
  "Search inside files, scans too",
];

/** The "New" pill above the headline, cycling through recent features in place. */
export function NewsPill() {
  return (
    <Link href={OPEN_HREF} className="crate-enter inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white py-1 pl-1 pr-3 text-[13px] text-[#404040] shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors hover:border-black/15">
      <span className="rounded-full bg-[#2747D9] px-2 py-0.5 text-[11px] font-semibold text-white">NEW</span>
      <span className="sr-only">{NEWS.join(". ")}</span>
      <Ticker words={NEWS} every={3400} />
    </Link>
  );
}

/** An endless, slowly moving row of file-type logos; it pauses under the pointer. */
export function FormatMarquee({ formats }: { formats: { family: FileFamily; ext: string }[] }) {
  const row = (copy: number) => (
    <ul aria-hidden={copy > 0 || undefined} className="flex shrink-0 items-center gap-12 pr-12">
      {formats.map((f) => (
        <li key={`${copy}-${f.ext}`} className="transition-transform duration-300 hover:-translate-y-1 hover:scale-110">
          <FileTypeIcon ext={f.ext} family={f.family} size={52} title={f.ext} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="crate-marquee group relative mt-7 flex overflow-hidden py-2 [mask-image:linear-gradient(90deg,transparent,#000_18%,#000_82%,transparent)]">
      <div className="crate-marquee-track flex group-hover:[animation-play-state:paused]">
        {row(0)}
        {row(1)}
      </div>
    </div>
  );
}
