import type { CSSProperties } from "react";

/**
 * Crate's logo as a full box, with the word "crate" under it when `word` is set. Decorative, so hidden
 * from screen readers. Styles: `.crate-fill` in globals.css.
 */
export function CrateFill({ size = 96, word = false, onBlue = false }: { size?: number; word?: boolean; onBlue?: boolean }) {
  return (
    <span aria-hidden className="crate-fill" data-on-blue={onBlue || undefined} style={{ "--s": `${size}px` } as CSSProperties}>
      <svg viewBox="2 2 16 16" className="crate-fill-box">
        <path className="crate-fill-inside" d="M3 6.5 10 3l7 3.5L10 10Z" />
        <path className="crate-fill-left" d="M3 6.5 10 10v7l-7-3.5Z" />
        <path className="crate-fill-right" d="M17 6.5 10 10v7l7-3.5Z" />
        <path className="crate-fill-line" d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5ZM3 6.5 10 10l7-3.5M10 10v7" />
      </svg>
      {word ? <span className="crate-fill-word">crate</span> : null}
    </span>
  );
}
