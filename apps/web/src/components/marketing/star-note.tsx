"use client";

import { cx } from "@crate/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";

const KEY = "crate-star-pressed";
/** The note comes this long after the page opens, and leaves again after this long. */
const COMES = 5000;
const STAYS = 4000;
/** The notes already drawn since the page was loaded: each comes once. */
const drawn = new Set<string>();

/** Each line is drawn twice, a little apart, the way a pen goes over it again. */
function Stroke({ d, at, ms }: { d: string; at: number; ms: number }) {
  return (
    <>
      <path className="star-ink" d={d} pathLength={1} strokeWidth={2.6} style={{ animationDelay: `${at}ms`, animationDuration: `${ms}ms` }} />
      <path className="star-ink" d={d} pathLength={1} strokeWidth={1.2} opacity={0.6} transform="translate(1.6 -1.4)" style={{ animationDelay: `${at + 60}ms`, animationDuration: `${ms}ms` }} />
    </>
  );
}

const RINGS = {
  below: { box: "0 0 136 62", d: "M104 10C74 1 20 3 8 23C-1 41 28 58 68 58C108 58 134 45 128 27C122 10 84 3 46 7C35 8 26 11 19 16" },
  above: { box: "0 0 276 78", d: "M206 11C140 1 34 4 12 28C-6 52 60 74 142 74C222 74 276 57 264 34C252 12 168 4 92 9C70 11 52 14 38 20" },
};

/**
 * A pen drawing around a Star button: a ring, an arrow with a loop in it, and a few words by hand. It
 * comes once, a few seconds after the page opens and only while `children` is on screen, and goes by itself.
 * It lies over the page, so nothing moves. It's for the eye only (the button says the same), and it never
 * comes back once the button has been pressed.
 */
export function StarNote({ children, side = "below", words, className }: { children: ReactNode; side?: keyof typeof RINGS; words: string; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let pressed = false;
    try {
      pressed = localStorage.getItem(KEY) !== null;
    } catch {
      // No storage here: the note shows, as on a first visit.
    }
    const el = root.current;
    if (pressed || !el || drawn.has(words)) return;
    const opened = performance.now();
    let seen = false;
    let leave: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(([e]) => (seen = Boolean(e?.isIntersecting)), { threshold: 0.9 });
    io.observe(el);
    const look = setInterval(() => {
      // Wait for somebody to be looking: the tab in front, the button on screen, the bar at its full size.
      if (performance.now() - opened < COMES || !seen || document.hidden || el.closest("[data-small]")) return;
      clearInterval(look);
      io.disconnect();
      drawn.add(words);
      setOn(true);
      leave = setTimeout(() => setOn(false), STAYS);
    }, 200);
    return () => {
      io.disconnect();
      clearInterval(look);
      clearTimeout(leave);
    };
  }, [words]);
  const press = () => {
    setOn(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Not remembered, that's all.
    }
  };
  const ring = RINGS[side];
  return (
    <span ref={root} onClick={press} className={cx("relative inline-flex", className)}>
      {children}
      {on ? (
        <span aria-hidden className={cx("star-note", side === "above" && "star-note-above")}>
          <svg className="star-ring" viewBox={ring.box} preserveAspectRatio="none">
            <Stroke d={ring.d} at={0} ms={520} />
          </svg>
          <span className="star-say">
            <svg className="star-arrow" viewBox="0 0 92 66" width={92} height={66}>
              <Stroke d="M86 54C66 61 43 56 39 41C36 28 51 25 53 37C55 52 25 47 14 9" at={460} ms={380} />
              <Stroke d="M4 23C8 18 11 13 14 8C18 13 24 17 30 20" at={800} ms={170} />
            </svg>
            <b>{words}</b>
            <svg className="star-doodle" viewBox="0 0 34 34" width={30} height={30}>
              <Stroke d="M17 3L21 13L31 13.5L23 20L26 30.5L17 24.5L8 31L11 20L3 13.5L13.5 13Z" at={1250} ms={380} />
            </svg>
          </span>
        </span>
      ) : null}
    </span>
  );
}
