"use client";

import { cx } from "@crate/ui";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CrateFill } from "./crate-fill";

/** How long one filling takes; hovering before it ends doesn't start it over. */
const PLAY_MS = 3400;

/**
 * The crate box, alive: it fills with files, floats over a glow in the primary colour while small
 * crates circle it, and fills again when pointed at or clicked. Still with reduced motion.
 * Decorative, so hidden from screen readers; nothing depends on clicking it.
 */
export function CrateScene({ size = 96, word = false, onBlue = false, className }: { size?: number; word?: boolean; onBlue?: boolean; className?: string }) {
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
    <span aria-hidden className={cx("crate-scene", className)} data-on-blue={onBlue || undefined} style={{ "--s": `${size}px` } as CSSProperties} onPointerEnter={play} onClick={() => {
        setClicks((n) => n + 1);
        play();
      }}>
      {clicks ? <span key={clicks} className="crate-scene-ring" /> : null}
      <span className="crate-scene-glow" />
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
        <CrateFill key={plays} size={size} word={word} onBlue={onBlue} again={plays > 0} />
      </span>
      <span className="crate-scene-shadow" />
    </span>
  );
}
