import { cx } from "@crate/ui";
import type { CSSProperties } from "react";
import type { LibraryView } from "./file-list";

const WIDTHS = [58, 41, 66, 35, 52, 47, 61, 38];
const bar = (i: number, width: string) => ({ width, "--i": i }) as CSSProperties;

/** Rows or cards in the shape of the list on its way, so nothing jumps when the files arrive. */
export function ListSkeleton({ view = "list", count = 8, label = "Opening your library…", pairs = false }: { view?: LibraryView; count?: number; label?: string; /** Two large cards beside each other on a phone, as on Home. */ pairs?: boolean }) {
  const rows = Array.from({ length: count }, (_, i) => i);
  return (
    <div className="crate-skeleton">
      <p role="status" className="sr-only">
        {label}
      </p>
      {view === "list" || view === "compact" ? (
        <div aria-hidden className={view === "list" ? "pt-9" : "pt-9 text-xs"}>
          {rows.map((i) => (
            <div key={i} className={cx("flex items-center gap-3", view === "list" ? "h-[var(--row-h)] max-md:h-[52px]" : "h-7")}>
              <span className="size-5 shrink-0 rounded-xs" style={bar(i, "20px")} />
              <span className="h-2.5 rounded-full" style={bar(i, `${WIDTHS[i % WIDTHS.length]! * 0.6}%`)} />
              <span className="ml-auto h-2.5 rounded-full max-md:!hidden" style={bar(i, "64px")} />
              <span className="h-2.5 rounded-full max-md:!hidden" style={bar(i, "96px")} />
            </div>
          ))}
        </div>
      ) : (
        <div aria-hidden className={cx("grid", view === "grid" ? "grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2" : "grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3", pairs && view === "gallery" && "max-md:grid-cols-2")}>
          {rows.map((i) => (
            <div key={i} className="flex flex-col gap-3 rounded-lg bg-surface p-2.5 shadow-0">
              <span className={cx("rounded-sm", view === "grid" ? "h-20" : "h-32")} style={bar(i, "100%")} />
              <span className="h-2.5 rounded-full" style={bar(i, `${WIDTHS[i % WIDTHS.length]!}%`)} />
              <span className="h-2.5 rounded-full" style={bar(i, "40%")} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
