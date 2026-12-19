"use client";

import { cx } from "@crate/ui";
import { useRef, useState, type CSSProperties } from "react";
import { CrateFill } from "./crate-fill";

/** How long one filling takes; hovering before it ends doesn't start it over. */
const PLAY_MS = 3000;

/**
 * The crate box, alive: it fills with files, floats over a glow in the primary colour while small
 * crates circle it, and fills again when pointed at or clicked. Still with reduced motion.
 * Decorative, so hidden from screen readers; nothing depends on clicking it.
 */
export function CrateScene({ size = 96, word = false, onBlue = false, className }: { size?: number; word?: boolean; onBlue?: boolean; className?: string }) {
  const [plays, setPlays] = useState(0);
  const last = useRef(0);
  const play = (force: boolean) => {
    const now = performance.now();
    if (!force && now - last.current < PLAY_MS) return;
    last.current = now;
    setPlays((n) => n + 1);
  };
  return (
    <span aria-hidden className={cx("crate-scene", className)} data-on-blue={onBlue || undefined} style={{ "--s": `${size}px` } as CSSProperties} onPointerEnter={() => play(false)} onClick={() => play(true)}>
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
        <CrateFill key={plays} size={size} word={word} onBlue={onBlue} />
      </span>
      <span className="crate-scene-shadow" />
    </span>
  );
}
