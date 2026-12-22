"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

const FILES: { ext: string; family: FileFamily }[] = [
  { ext: "xlsx", family: "sheet" },
  { ext: "docx", family: "doc" },
  { ext: "pdf", family: "pdf" },
  { ext: "pptx", family: "slide" },
];

/** How long one filling takes; hovering before it ends doesn't start it over. */
const PLAY_MS = 3400;

/** The open box: four files drop in one after another, and it fills a quarter with each. */
function Filling({ size, onBlue, again }: { size: number; onBlue: boolean; /** Already full: empty smoothly, then fill. */ again: boolean }) {
  const id = useId();
  return (
    <span className="crate-fill crate-filling" data-on-blue={onBlue || undefined} data-again={again || undefined} style={{ "--s": `${size}px` } as CSSProperties}>
      <span className="crate-filling-scene">
        <svg viewBox="2 2 16 16" className="crate-fill-box">
          <path className="crate-fill-inside" d="M3 6.5 10 3l7 3.5L10 10Z" />
        </svg>
        {FILES.map((f, i) => (
          <span key={f.ext} className="crate-filling-file" style={{ animationDelay: `${(again ? 750 : 350) + i * 550}ms` }}>
            <FileTypeIcon ext={f.ext} family={f.family} size={Math.round(size * 0.3)} />
          </span>
        ))}
        <svg viewBox="2 2 16 16" className="crate-fill-box">
          <path className="crate-filling-front" d="M3 6.5 10 10l7-3.5v7L10 17l-7-3.5Z" />
          {/* Each side clips its own part of the rising level, so the box keeps its two shades. */}
          <clipPath id={`${id}-l`}>
            <path d="M3 6.5 10 10v7l-7-3.5Z" />
          </clipPath>
          <clipPath id={`${id}-r`}>
            <path d="M17 6.5 10 10v7l7-3.5Z" />
          </clipPath>
          <g clipPath={`url(#${id}-l)`}>
            <path className="crate-filling-level crate-fill-left" d="M3 6.5 10 10V25H3Z" />
          </g>
          <g clipPath={`url(#${id}-r)`}>
            <path className="crate-filling-level crate-fill-right" d="M17 6.5 10 10V25H17Z" />
          </g>
          <path className="crate-fill-line" d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5ZM3 6.5 10 10l7-3.5M10 10v7" />
        </svg>
      </span>
    </span>
  );
}

/**
 * The crate box, alive: it fills with files, floats while small crates circle it, and fills again
 * when pointed at or clicked. Still, and full, with reduced motion. Decorative, so hidden from
 * screen readers; nothing depends on clicking it. Styles: `.crate-scene` in globals.css.
 */
export function CrateAlive({ size = 96, onBlue = false, className }: { size?: number; onBlue?: boolean; className?: string }) {
  const [plays, setPlays] = useState(0);
  const [clicks, setClicks] = useState(0);
  const last = useRef<number | null>(null);
  const mounted = useRef(0);
  useEffect(() => {
    mounted.current = performance.now();
  }, []);
  // Never cut a filling short: that is what would make the box blink. A click always gets its ring.
  const play = () => {
    const now = performance.now();
    if (now - (last.current ?? mounted.current) < PLAY_MS) return;
    last.current = now;
    setPlays((n) => n + 1);
  };
  return (
    <span
      aria-hidden
      className={cx("crate-scene", className)}
      data-on-blue={onBlue || undefined}
      style={{ "--s": `${size}px` } as CSSProperties}
      onPointerEnter={play}
      onClick={() => {
        setClicks((n) => n + 1);
        play();
      }}
    >
      {clicks ? <span key={clicks} className="crate-scene-ring" /> : null}
      <span className="crate-scene-orbit">
        {[0, 1, 2].map((i) => (
          <i key={i} style={{ "--i": i } as CSSProperties}>
            <svg viewBox="2 2 16 16">
              <path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5ZM3 6.5 10 10l7-3.5M10 10v7" />
            </svg>
          </i>
        ))}
      </span>
      <span className="crate-scene-float">
        <Filling key={plays} size={size} onBlue={onBlue} again={plays > 0} />
      </span>
      <span className="crate-scene-shadow" />
    </span>
  );
}
