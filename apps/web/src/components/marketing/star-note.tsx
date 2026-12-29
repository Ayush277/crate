"use client";

import { cx } from "@crate/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";

const KEY = "crate-star-pressed";

/** Each line is drawn twice, a little apart, the way a pen goes over it again. */
function Stroke({ d, at, ms }: { d: string; at: number; ms: number }) {
  return (
    <>
      <path className="star-ink" d={d} pathLength={1} strokeWidth={2.6} style={{ animationDelay: `${at}ms`, animationDuration: `${ms}ms` }} />
      <path className="star-ink" d={d} pathLength={1} strokeWidth={1.2} opacity={0.6} transform="translate(1.6 -1.4)" style={{ animationDelay: `${at + 90}ms`, animationDuration: `${ms}ms` }} />
    </>
  );
}

const RINGS = {
  below: { box: "0 0 136 62", d: "M104 10C74 1 20 3 8 23C-1 41 28 58 68 58C108 58 134 45 128 27C122 10 84 3 46 7C35 8 26 11 19 16" },
  above: { box: "0 0 276 78", d: "M206 11C140 1 34 4 12 28C-6 52 60 74 142 74C222 74 276 57 264 34C252 12 168 4 92 9C70 11 52 14 38 20" },
};

/**
 * A pen drawing around a Star button: a ring, an arrow with a loop in it, and a few words by hand. It
 * draws itself once, when `children` is on screen, and lies over the page, so nothing moves. It's for the
 * eye only (the button says the same), and it's gone for good once the button has been pressed.
 */
export function StarNote({ children, side = "below", wait = 0, words, className }: { children: ReactNode; side?: keyof typeof RINGS; wait?: number; words: string; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let pressed = false;
    try {
      pressed = localStorage.getItem(KEY) !== null;
    } catch {
      // No storage here: the note shows, as on a first visit.
    }
    if (pressed || !root.current) return;
    let id: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        id = setTimeout(() => setOn(true), wait);
      },
      { threshold: 0.9 },
    );
    io.observe(root.current);
    return () => {
      io.disconnect();
      clearTimeout(id);
    };
  }, [wait]);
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
            <Stroke d={ring.d} at={0} ms={900} />
          </svg>
          <span className="star-say">
            <svg className="star-arrow" viewBox="0 0 92 66" width={92} height={66}>
              <Stroke d="M86 54C66 61 43 56 39 41C36 28 51 25 53 37C55 52 25 47 14 9" at={850} ms={620} />
              <Stroke d="M4 23C8 18 11 13 14 8C18 13 24 17 30 20" at={1400} ms={260} />
            </svg>
            <b>{words}</b>
            <svg className="star-doodle" viewBox="0 0 34 34" width={30} height={30}>
              <Stroke d="M17 3L21 13L31 13.5L23 20L26 30.5L17 24.5L8 31L11 20L3 13.5L13.5 13Z" at={2150} ms={620} />
            </svg>
          </span>
        </span>
      ) : null}
    </span>
  );
}
