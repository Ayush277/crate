import type { CSSProperties } from "react";

const LINES = [62, 100, 96, 99, 71, 0, 100, 94, 98, 97, 55, 0, 100, 97, 84];

/** The shape of a page while a file opens. It waits a moment first, so quick files don't flicker. */
export function ViewerSkeleton({ label }: { label: string }) {
  return (
    <div className="crate-skeleton h-full overflow-hidden px-6 py-8">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden className="mx-auto flex max-w-[640px] flex-col gap-3.5">
        <span className="mb-3 h-7 w-2/5 rounded-sm" />
        {LINES.map((w, i) => (
          <span key={i} className="h-3 rounded-xs" style={{ width: `${w}%`, "--i": i } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}
