import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import type { CSSProperties } from "react";

export interface Float {
  ext: string;
  family: FileFamily;
  size: number;
  /** Where it sits, as Tailwind classes. */
  at: string;
  turn: number;
}

/**
 * File icons drifting slowly behind glass panels, so the glass has something to show through.
 * Decorative. Put it first in a `relative` box, with the panels after it.
 */
export function Floats({ items, className }: { items: Float[]; className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 ${className ?? ""}`}>
      {items.map((f, i) => (
        <span key={`${f.ext}-${i}`} className={`site-float absolute ${f.at}`} style={{ "--turn": `${f.turn}deg`, "--i": i } as CSSProperties}>
          <FileTypeIcon ext={f.ext} family={f.family} size={f.size} />
        </span>
      ))}
    </div>
  );
}

/** Thin ruled squares, like graph paper, behind the top of the page. */
export function Grid({ id, className }: { id: string; className?: string }) {
  return (
    <svg aria-hidden className={`pointer-events-none absolute inset-0 size-full ${className ?? ""}`}>
      <pattern id={id} width="72" height="72" patternUnits="userSpaceOnUse" x="50%">
        <path d="M72 .5H.5V72" fill="none" stroke="#fff" strokeOpacity="0.055" />
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
