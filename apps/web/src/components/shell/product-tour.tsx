"use client";

import { TourOverview } from "./tour-overview";
import { Button } from "@crate/ui";
import { X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

/**
 * A short first-run tour. It dims the page, lights up one control at a time and explains it.
 * It never blocks the app: the dimmed area lets clicks through, Escape or Skip ends it, and it
 * can be replayed from Settings (which sends the "crate:tour" event).
 */

export const TOUR_DONE_KEY = "crate.tour.done.v1";
export const startTour = () => window.dispatchEvent(new Event("crate:tour"));

interface Step {
  /** data-tour value of the control to light up; none for a centred card. */
  target?: string;
  title: string;
  body: string;
}

export const TOUR_STEPS: Step[] = [
  { title: "Welcome to Crate", body: "Open and edit PDFs, spreadsheets, documents, notes and more in one place. Your files stay on this device. Here's a quick look around; it takes about a minute." },
  { target: "place-library", title: "Your library", body: "Everything you add lives here. Make folders, star files, and right-click anything for all it can do." },
  { target: "start", title: "Start something new", body: "A blank document, spreadsheet, note or JSON file in two clicks." },
  { target: "place-planner", title: "Planner", body: "Plan days, weeks and months. Type a task like “Call Sam tomorrow 3pm”, drag it onto an hour, set repeats and reminders, and doodle notes." },
  { target: "place-templates", title: "Templates", body: "Planners, budgets, meeting notes, trackers and more. Each makes a normal file you can edit. Save your own files as templates too." },
  { target: "search", title: "Find anything", body: "Search file names, the words inside files, and every command. Press ⌘K (Ctrl+K) from anywhere." },
  { target: "tabs", title: "Tabs", body: "Keep several files open. Right-click a tab to pin it or put it in a named, coloured group." },
  { target: "place-ask", title: "Ask your files", body: "Ask questions about what's in your files, with an AI you choose. Nothing is sent anywhere until you set one up." },
  { target: "place-archive", title: "Archive, don't delete", body: "Archive old files to clear them out of the way. They're kept safe here until you restore them." },
  { target: "place-settings", title: "Make it yours", body: "Colour presets, your own accent colour, light or dark, density and language. You can replay this tour from Settings." },
  { title: "You're all set", body: "Drop files anywhere in Crate to add them. Press ? to see every keyboard shortcut." },
];

/** The visible element for a step, if it's on screen now (sidebars collapse on small screens). */
function findTarget(name: string | undefined): HTMLElement | null {
  if (!name) return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return el;
  }
  return null;
}

type Rect = { top: number; left: number; width: number; height: number };

export function ProductTour() {
  const [step, setStep] = useState<number | null>(null);
  const [overview, setOverview] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const finish = useCallback(() => {
    setStep(null);
    setOverview(false);
    try {
      localStorage.setItem(TOUR_DONE_KEY, "1");
    } catch {
      /* private mode */
    }
  }, []);

  // First visit: start once the app has drawn. Skipped for automated browsers so tests aren't covered by it.
  useEffect(() => {
    let done = true;
    try {
      done = localStorage.getItem(TOUR_DONE_KEY) === "1";
    } catch {
      /* private mode: don't nag */
    }
    const auto = !done && !navigator.webdriver ? window.setTimeout(() => setOverview(true), 800) : undefined;
    const replay = () => setOverview(true);
    window.addEventListener("crate:tour", replay);
    return () => {
      window.clearTimeout(auto);
      window.removeEventListener("crate:tour", replay);
    };
  }, []);

  /** Moves by `dir` from `from`, skipping steps whose control isn't on screen. */
  const go = useCallback(
    (from: number, dir: 1 | -1) => {
      let i = from + dir;
      while (i > 0 && i < TOUR_STEPS.length - 1 && !findTarget(TOUR_STEPS[i]!.target)) i += dir;
      if (i >= TOUR_STEPS.length) return finish();
      setStep(Math.max(0, i));
    },
    [finish],
  );

  useLayoutEffect(() => {
    if (step === null) return;
    const measure = () => {
      const el = findTarget(TOUR_STEPS[step]?.target);
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  useEffect(() => {
    if (step === null) return;
    cardRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") go(step, 1);
      else if (e.key === "ArrowLeft" && step > 0) go(step, -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, go, finish]);

  if (overview) return <TourOverview onSkip={finish} onStart={() => (setOverview(false), setStep(1))} />;
  if (step === null) return null;
  const s = TOUR_STEPS[step]!;
  const last = step === TOUR_STEPS.length - 1;
  const pad = 6;

  // Place the card beside the lit control: to its right for the sidebar, below it otherwise; centred with no control.
  const cardW = Math.min(340, window.innerWidth - 24);
  let style: CSSProperties = { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  if (rect) {
    const right = rect.left + rect.width + pad + 12;
    const besideFits = rect.width < 260 && right + cardW < window.innerWidth;
    const top = Math.min(Math.max(12, besideFits ? rect.top - 8 : rect.top + rect.height + pad + 12), window.innerHeight - 220);
    const left = besideFits ? right : Math.min(Math.max(12, rect.left), window.innerWidth - cardW - 12);
    style = { left, top };
  }

  return (
    <div className="fixed inset-0 z-[var(--z-dialog)] pointer-events-none" aria-live="polite">
      {rect ? (
        <div
          aria-hidden
          className="absolute rounded-md transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 2px var(--accent), 0 0 0 9999px rgb(0 0 0 / 0.45)" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className="pointer-events-auto absolute rounded-lg bg-raised p-4 text-ink shadow-3 outline-none animate-[crate-pop_var(--motion-base)_var(--ease-out)]"
        style={{ width: cardW, ...style }}
      >
        <button type="button" aria-label="Skip the tour" onClick={finish} className="absolute right-2 top-2 grid size-7 place-items-center rounded-sm text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
          <X size={14} aria-hidden />
        </button>
        <p className="text-2xs font-medium text-ink-3">
          {step + 1} of {TOUR_STEPS.length}
        </p>
        <h2 id="tour-title" className="mt-1 pr-6 text-md font-semibold">
          {s.title}
        </h2>
        <p id="tour-body" className="mt-1 text-sm text-ink-2">
          {s.body}
        </p>
        <div className="mt-4 flex items-center gap-2">
          {!last ? (
            <Button size="sm" variant="ghost" onClick={finish}>
              Skip
            </Button>
          ) : null}
          <span className="flex-1" />
          {step > 0 ? (
            <Button size="sm" onClick={() => go(step, -1)}>
              Previous
            </Button>
          ) : null}
          <Button size="sm" variant="primary" onClick={() => (last ? finish() : go(step, 1))}>
            {last ? "Finish" : step === 0 ? "Show me" : "Next"}
          </Button>
        </div>
      </div>
    </div>
  );
}
