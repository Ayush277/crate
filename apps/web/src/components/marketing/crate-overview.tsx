"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { CrateFill } from "@/components/crate-fill";
import { OPEN_HREF } from "./site/ui";

const KINDS: { ext: string; family: FileFamily; name: string; line: string; can: string[]; more: string }[] = [
  { ext: "xlsx", family: "sheet", name: "Spreadsheets", line: "Excel, ODS, CSV and TSV, recalculated as you type.", can: ["200+ formula functions", "Eleven chart types, filters and sorting", "Saves into the same .xlsx, pivots kept"], more: "/tools/#files" },
  { ext: "docx", family: "doc", name: "Documents", line: "Word files and Crate documents, with live editing.", can: ["Headers, footnotes and tracked changes", "Mail merge from a spreadsheet", "Print or save as PDF"], more: "/tools/#files" },
  { ext: "pdf", family: "pdf", name: "PDFs", line: "Read, mark up, sign, and save it into the same file.", can: ["Pen, highlighter and notes", "Fill in forms and sign", "Split, merge, turn into Word"], more: "/tools/#files" },
  { ext: "pptx", family: "slide", name: "Presentations", line: "Edit right on the slide, then present.", can: ["Move, resize and format anything", "Add slides, pictures, shapes, tables", "Themes, speaker notes, present mode"], more: "/tools/#files" },
  { ext: "json", family: "code", name: "Data and code", line: "JSON, YAML, XML, Markdown and code. Never executed.", can: ["Tree view and queries", "Save as CSV, YAML or TypeScript", "Markdown with a live preview"], more: "/formats/" },
  { ext: "mp4", family: "media", name: "Images and media", line: "Photos, audio and video your browser can play.", can: ["Images and SVG, shown safely", "Audio and video player", "ZIP files listed and extracted"], more: "/formats/" },
];

/**
 * The home page's overview: pick a kind of file, it drops into the crate, and the crate shows what it
 * can do with it. Every panel sits in the same grid cell, so changing one never moves the page.
 */
export function CrateOverview() {
  const [at, setAt] = useState(0);
  const [drops, setDrops] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (i: number, focus = false) => {
    if (i !== at) setDrops((n) => n + 1);
    setAt(i);
    if (focus) tabs.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    pick((at + step + KINDS.length) % KINDS.length, true);
  };
  const now = KINDS[at]!;
  return (
    <div className="mt-10 grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div role="tablist" aria-label="Kinds of file" onKeyDown={onKey} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
        {KINDS.map((k, i) => (
          <button
            key={k.ext}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`kind-${k.ext}`}
            aria-selected={i === at}
            aria-controls={`kind-panel-${k.ext}`}
            tabIndex={i === at ? 0 : -1}
            onClick={() => pick(i)}
            className={cx("flex flex-col items-start gap-3 rounded-[18px] border p-4 text-left outline-none transition-[background-color,border-color,box-shadow] duration-200 focus-visible:shadow-focus", i === at ? "border-[#2747D9]/40 bg-[#EEF1FF] shadow-[0_10px_28px_rgb(39_71_217/0.12)]" : "border-black/[0.07] bg-[#FAFAF8] hover:border-black/15 hover:bg-white")}
          >
            <FileTypeIcon ext={k.ext} family={k.family} size={50} />
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">{k.name}</span>
          </button>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-[24px] bg-[radial-gradient(90%_80%_at_50%_0%,#4D6BFF_0%,#2747D9_50%,#1A2FA0_100%)] p-6 text-white md:p-8">
        <div aria-hidden className="absolute inset-0 [background-image:linear-gradient(#ffffff14_1px,transparent_1px),linear-gradient(90deg,#ffffff14_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_70%_70%_at_50%_25%,#000,transparent)]" />
        <div aria-hidden className="crate-overview-box relative mx-auto" style={{ "--s": "118px" } as CSSProperties}>
          {drops ? (
            <span key={drops} className="crate-overview-drop">
              <FileTypeIcon ext={now.ext} family={now.family} size={56} />
            </span>
          ) : null}
          <CrateFill size={118} onBlue />
        </div>
        <div className="relative mt-6 grid">
          {KINDS.map((k, i) => (
            <div key={k.ext} role="tabpanel" id={`kind-panel-${k.ext}`} aria-labelledby={`kind-${k.ext}`} inert={i !== at} className={cx("crate-overview-panel [grid-area:1/1]", i === at && "is-on")}>
              <h3 className="text-center text-[26px] font-semibold tracking-[-0.03em]">{k.name}</h3>
              <p className="mx-auto mt-1 max-w-[38ch] text-center text-[15px] text-white/80">{k.line}</p>
              <ul className="mx-auto mt-5 grid max-w-[340px] gap-2">
                {k.can.map((c) => (
                  <li key={c} className="flex items-center gap-3 rounded-[12px] bg-white/[0.12] px-3.5 py-2.5 text-[14.5px]">
                    <Check size={15} strokeWidth={2.6} aria-hidden className="shrink-0 text-[#B9C6FF]" />
                    {c}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
                <Link href={OPEN_HREF} className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] outline-none transition-colors hover:bg-[#EEF1FF] focus-visible:shadow-focus">
                  Open one now <ArrowRight size={15} aria-hidden />
                </Link>
                <Link href={k.more} className="rounded-sm text-[14px] font-medium text-white/85 underline-offset-4 outline-none hover:text-white hover:underline focus-visible:shadow-focus">
                  What else it can do
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
