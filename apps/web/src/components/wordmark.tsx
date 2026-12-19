"use client";

import { useEffect, useState } from "react";

/**
 * Crate wordmark: an open box drawn from two strokes, plus the name.
 *
 * With `animate`, it builds itself once when it appears: a closed box drops in and turns, unfolds
 * into the outline, the accent strap is drawn across, and the name follows letter by letter.
 * Hovering makes the lid hop. People who ask for reduced motion see the finished logo.
 */
export function Wordmark({ compact, className, nameClassName, animate = false, size = 20 }: { compact?: boolean | undefined; className?: string; nameClassName?: string; animate?: boolean; size?: number }) {
  // Animate only after hydration, so the static page and the first paint show the same logo.
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (animate) setPlay(true); // eslint-disable-line react-hooks/set-state-in-effect
  }, [animate]);
  return (
    <span className={`crate-logo group/logo inline-flex items-center gap-2 text-ink ${play ? "crate-logo-play" : ""} ${className ?? ""}`}>
      <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden fill="none" className="crate-logo-mark overflow-visible">
        <rect className="crate-logo-box" x="5" y="5" width="10" height="10" rx="1.6" fill="var(--accent)" />
        <path className="crate-logo-outline" pathLength={1} d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5v-7Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path className="crate-logo-inner" pathLength={1} d="M3 6.5 10 10l7-3.5M10 10v7" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path className="crate-logo-strap" pathLength={1} d="M6.5 4.75 13.5 8.25" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {compact ? null : (
        <span className={`crate-logo-name whitespace-nowrap text-md font-semibold tracking-[-0.01em] ${nameClassName ?? ""}`} role="img" aria-label="Crate">
          {"Crate".split("").map((ch, i) => (
            <span key={i} aria-hidden className="inline-block" style={{ animationDelay: `${780 + i * 55}ms` }}>
              {ch}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
