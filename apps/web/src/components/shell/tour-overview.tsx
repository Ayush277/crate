"use client";

import { Button } from "@crate/ui";
import { useEffect, useRef } from "react";

/** What Crate does, on one sketchbook page over a blurred app. Shown before the guided tour; Skip ends both. */
const FEATURES: { emoji: string; title: string; note: string }[] = [
  { emoji: "📂", title: "Every file, one place", note: "PDFs, docs, sheets, slides, notes, images, audio, video, code" },
  { emoji: "✍️", title: "Edit as you type", note: "Docs, sheets, slides, Markdown and plain text" },
  { emoji: "🧭", title: "Canvas & connections", note: "Link files and notes like a mind map" },
  { emoji: "🗓️", title: "Planner", note: "Tasks, days, weeks, repeats, reminders, doodles" },
  { emoji: "🎙️", title: "Speak instead of type", note: "Mic buttons and meeting notes with consent" },
  { emoji: "🧩", title: "Templates", note: "Journals, to-dos, budgets, trackers, planners" },
  { emoji: "🔎", title: "Find anything", note: "⌘K searches names, contents and commands" },
  { emoji: "🎨", title: "Make it yours", note: "Themes, custom icons, banners, tab groups" },
  { emoji: "🔒", title: "Private by default", note: "Files stay on this device unless you share" },
];

export function TourOverview({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onSkip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);
  return (
    <div className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center overflow-auto bg-[rgb(0_0_0/0.28)] p-4 backdrop-blur-md">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-overview-title"
        className="crate-enter relative w-full max-w-[720px] rounded-[18px_22px_16px_24px] border-2 border-ink bg-[#FFFDF6] p-6 text-[#1d1b16] shadow-[6px_7px_0_0_var(--text)] outline-none sm:p-8 dark:bg-[#24221c] dark:text-[#f3efe4]"
        style={{ fontFamily: "'Bradley Hand', 'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', cursive" }}
      >
        <svg aria-hidden className="pointer-events-none absolute -right-3 -top-4 h-16 w-16 rotate-12 text-accent" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M32 6 L37 25 L57 26 L41 38 L47 58 L32 46 L17 58 L23 38 L7 26 L27 25 Z" />
        </svg>
        <h2 id="tour-overview-title" className="text-3xl font-bold leading-tight sm:text-4xl">
          Hey! Here&apos;s what Crate can do
        </h2>
        <svg aria-hidden viewBox="0 0 300 12" className="mt-1 h-3 w-64 text-accent" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          <path d="M2 8 C 60 2, 120 12, 180 5 S 270 3, 298 7" />
        </svg>
        <ul className="mt-5 grid gap-3 sm:grid-cols-3">
          {FEATURES.map((f, i) => (
            <li
              key={f.title}
              className="crate-enter rounded-[12px_16px_10px_18px] border-[1.5px] border-dashed border-current/60 p-3"
              style={{ transform: `rotate(${[-1.2, 0.8, -0.5, 1, -0.8, 0.6, -1, 0.9, -0.4][i]}deg)`, animationDelay: `${60 + i * 45}ms` }}
            >
              <span aria-hidden className="text-2xl">
                {f.emoji}
              </span>
              <p className="mt-1 text-lg font-bold leading-snug">{f.title}</p>
              <p className="text-sm leading-snug opacity-80">{f.note}</p>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2" style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}>
          <Button variant="ghost" onClick={onSkip}>
            Skip
          </Button>
          <Button variant="primary" onClick={onStart}>
            Show me around →
          </Button>
        </div>
      </div>
    </div>
  );
}
