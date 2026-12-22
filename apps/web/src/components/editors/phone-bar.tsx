"use client";

import { cx } from "@crate/ui";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useShell } from "@/components/shell/shell-context";

const PHONE = "(max-width: 767px)";

function watch(changed: () => void) {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", changed);
  return () => mq.removeEventListener("change", changed);
}

/** True on a phone-width screen, where editing tools sit at the bottom. */
export function usePhone(): boolean {
  return useSyncExternalStore(watch, () => window.matchMedia(PHONE).matches, () => false);
}

/**
 * Editing tools along the bottom of a phone's screen, close to the thumb. The on-screen keyboard covers
 * the bottom of the page, so the bar makes itself that much taller and the file above it that much
 * shorter: the tools rest on the keyboard and the line being typed stays in view.
 */
export function PhoneBar({ label, children, onKeyboard }: { label: string; children: ReactNode; /** The keyboard has just come up. */ onKeyboard?: () => void }) {
  const { reading } = useShell();
  const root = useRef<HTMLDivElement>(null);
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const bottom = root.current?.getBoundingClientRect().bottom;
      if (bottom === undefined || view.scale > 1.05) return; // Zoomed in with two fingers: nothing is covered.
      const hidden = Math.round(bottom - view.offsetTop - view.height);
      setCovered(hidden > 60 ? hidden : 0);
    };
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  const raised = covered > 0;
  const told = useRef(onKeyboard);
  useEffect(() => {
    told.current = onKeyboard;
  });
  useEffect(() => {
    if (raised) told.current?.();
  }, [raised]);
  // Messages at the bottom of the screen sit above the bar instead of over it.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const page = document.documentElement.style;
    const seen = new ResizeObserver(() => page.setProperty("--phone-bar", `${el.offsetHeight}px`));
    seen.observe(el);
    return () => {
      seen.disconnect();
      page.removeProperty("--phone-bar");
    };
  }, [reading]);
  if (reading) return null;
  return (
    <div ref={root} role="toolbar" aria-label={label} style={{ paddingBottom: covered || "env(safe-area-inset-bottom)" }} className="shrink-0 border-t border-line-subtle bg-raised md:hidden">
      {children}
    </div>
  );
}

/** One row of tools that slides sideways when it doesn't fit. */
export function PhoneRow({ children }: { children: ReactNode }) {
  return <div className="flex items-center gap-0.5 overflow-x-auto px-1.5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>;
}

/** A thumb-sized button. Pressing it keeps the keyboard and the selection where they are. */
export function PhoneTool({ label, on, disabled, onClick, children, wide }: { label: string; on?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; /** Holds words, not an icon. */ wide?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        "grid h-11 shrink-0 place-items-center rounded-md text-ink outline-none active:bg-hover disabled:opacity-35 focus-visible:shadow-focus",
        wide ? "min-w-11 px-3 text-sm font-medium" : "w-11",
        on && "bg-selected text-accent",
      )}
    >
      {children}
    </button>
  );
}
