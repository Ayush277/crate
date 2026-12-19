import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { useId, type CSSProperties } from "react";

const FILES: { ext: string; family: FileFamily }[] = [
  { ext: "xlsx", family: "sheet" },
  { ext: "docx", family: "doc" },
  { ext: "pdf", family: "pdf" },
  { ext: "pptx", family: "slide" },
];

/**
 * Crate's logo as an open box: four files drop in one after another, and the box (and the word
 * "crate", with `word`) fills a quarter with each. It plays once and stays full; with reduced motion
 * it's simply full. Decorative, so hidden from screen readers. Styles: `.crate-fill` in globals.css.
 */
export function CrateFill({ size = 96, word = false, onBlue = false, again = false }: { size?: number; word?: boolean; onBlue?: boolean; /** Already full: empty smoothly, then fill. */ again?: boolean }) {
  const id = useId();
  return (
    <span aria-hidden className="crate-fill" data-on-blue={onBlue || undefined} data-again={again || undefined} style={{ "--s": `${size}px` } as CSSProperties}>
      <span className="crate-fill-scene">
        <svg viewBox="2 2 16 16" className="crate-fill-box">
          <path className="crate-fill-inside" d="M3 6.5 10 3l7 3.5L10 10Z" />
        </svg>
        {FILES.map((f, i) => (
          <span key={f.ext} className="crate-fill-file" style={{ animationDelay: `${(again ? 750 : 350) + i * 550}ms` }}>
            <FileTypeIcon ext={f.ext} family={f.family} size={Math.round(size * 0.3)} />
          </span>
        ))}
        <svg viewBox="2 2 16 16" className="crate-fill-box">
          <path className="crate-fill-front" d="M3 6.5 10 10l7-3.5v7L10 17l-7-3.5Z" />
          {/* Each side clips its own part of the rising level, so the box keeps its two shades. */}
          <clipPath id={`${id}-l`}>
            <path d="M3 6.5 10 10v7l-7-3.5Z" />
          </clipPath>
          <clipPath id={`${id}-r`}>
            <path d="M17 6.5 10 10v7l7-3.5Z" />
          </clipPath>
          <g clipPath={`url(#${id}-l)`}>
            <path className="crate-fill-level crate-fill-left" d="M3 6.5 10 10V25H3Z" />
          </g>
          <g clipPath={`url(#${id}-r)`}>
            <path className="crate-fill-level crate-fill-right" d="M17 6.5 10 10V25H17Z" />
          </g>
          <path className="crate-fill-line" d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5ZM3 6.5 10 10l7-3.5M10 10v7" />
        </svg>
      </span>
      {word ? <span className="crate-fill-word">crate</span> : null}
    </span>
  );
}
