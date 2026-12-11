"use client";

import { FormatGlyph } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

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

/** A word in a headline that changes in place; screen readers get the plain sentence instead. */
export function RotatingWords({ words, className }: { words: string[]; className?: string }) {
  const i = useCycle(words.length, 2400);
  const measure = useRef<HTMLSpanElement>(null);
  const [widths, setWidths] = useState<number[]>([]);
  // Measure every word once (and again when fonts load), so the slot can glide to each word's width.
  useEffect(() => {
    const read = () => setWidths(Array.from(measure.current?.children ?? []).map((c) => (c as HTMLElement).getBoundingClientRect().width));
    read();
    void document.fonts?.ready.then(read);
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [words]);
  return (
    <span aria-hidden className={`relative inline-block whitespace-nowrap align-bottom transition-[width] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${className ?? ""}`} style={widths[i] ? { width: widths[i] } : undefined}>
      <span ref={measure} className="pointer-events-none invisible absolute left-0 top-0 flex">
        {words.map((w) => (
          <span key={w} className="whitespace-nowrap">
            {w}
          </span>
        ))}
      </span>
      <span key={i} className="crate-word bg-[linear-gradient(100deg,#2747D9,#6A5CFF_45%,#2747D9)] bg-[length:200%_100%] bg-clip-text text-transparent">
        {words[i]}
      </span>
    </span>
  );
}

const NEWS = [
  "Rub out PDF marks anywhere, in any mode",
  "ChatGPT, Gemini and more docked beside your files",
  "Open several PDFs side by side",
  "XLOOKUP, SUMIFS and charts in spreadsheets",
  "Pin files and colour your folders",
  "Edit Word, Excel and PowerPoint files in place",
];

/** The "New" pill above the headline, cycling through recent features. */
export function NewsPill() {
  const i = useCycle(NEWS.length, 3200);
  return (
    <Link href="/app/" data-magnet="0.15" className="crate-enter inline-flex items-center gap-2 overflow-hidden rounded-full border border-black/[0.08] bg-white py-1 pl-1 pr-3 text-[13px] text-[#404040] shadow-[0_1px_2px_rgb(0_0_0/0.04)] hover:border-black/15">
      <span className="crate-shine rounded-full bg-[#2747D9] px-2 py-0.5 text-[11px] font-semibold text-white">NEW</span>
      <span className="sr-only">{NEWS.join(". ")}</span>
      <span aria-hidden key={i} className="crate-word">
        {NEWS[i]}
      </span>
    </Link>
  );
}

const FLOATERS: { family: FileFamily; ext: string; style: CSSProperties; depth: number }[] = [
  { family: "pdf", ext: "pdf", style: { left: "6%", top: "120px", rotate: "-10deg" }, depth: 26 },
  { family: "sheet", ext: "xlsx", style: { left: "12%", top: "330px", rotate: "8deg" }, depth: 14 },
  { family: "doc", ext: "docx", style: { left: "2%", top: "520px", rotate: "-4deg" }, depth: 20 },
  { family: "slide", ext: "pptx", style: { right: "6%", top: "110px", rotate: "9deg" }, depth: 24 },
  { family: "code", ext: "json", style: { right: "13%", top: "340px", rotate: "-7deg" }, depth: 12 },
  { family: "media", ext: "png", style: { right: "3%", top: "530px", rotate: "5deg" }, depth: 18 },
];

/** File-type logos floating around the hero, drifting with the pointer. Decorative only. */
export function FloatingFormats() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 hidden h-[720px] xl:block">
      {FLOATERS.map((f, i) => (
        <div key={f.ext} data-depth className="absolute" style={{ ...f.style, ["--depth" as string]: f.depth }}>
          <div className="crate-float rounded-[14px] border border-black/[0.06] bg-white/80 p-2.5 shadow-[0_10px_30px_rgb(0_0_0/0.08)] backdrop-blur" style={{ animationDelay: `${i * -1.1}s` }}>
            <FormatGlyph family={f.family} ext={f.ext} className="w-12" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** An endless, slowly moving row of file-type logos; it pauses under the pointer. */
export function FormatMarquee({ formats }: { formats: { family: FileFamily; ext: string }[] }) {
  const row = (copy: number) => (
    <ul aria-hidden={copy > 0 || undefined} className="flex shrink-0 items-center gap-10 pr-10">
      {formats.map((f) => (
        <li key={`${copy}-${f.ext}`} className="transition-transform duration-300 hover:-translate-y-1 hover:scale-110">
          <FormatGlyph family={f.family} ext={f.ext} className="w-14" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="crate-marquee group relative mt-6 flex overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
      <div className="crate-marquee-track flex group-hover:[animation-play-state:paused]">
        {row(0)}
        {row(1)}
      </div>
    </div>
  );
}
