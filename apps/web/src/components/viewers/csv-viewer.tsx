"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { delimiterLabel, parseDelimited } from "@/lib/viewers/parse";
import { Meta, Sep, ToolbarToggle, truncationNotice, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "./frame";
import { useDecoded } from "./text-viewer";
import { encodingLabels } from "@crate/file-core";

const ROW_H = 30;
const COL_W = 180;
const NUM_W = 64;
const MAX_COLS = 500;

/** Spreadsheet-style table for CSV/TSV. Only visible rows are rendered, so large files scroll smoothly. */
export default function CsvViewer({ file, blob }: ViewerProps) {
  const d = useDecoded(blob);
  const text = d && !("error" in d) ? d.text : null;
  const table = useMemo(() => (text === null ? null : parseDelimited(text, file.formatId === "tsv" ? "\t" : undefined)), [text, file.formatId]);
  const [header, setHeader] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);

  const body = table ? (header ? table.rows.slice(1) : table.rows) : [];
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual manages its own memoisation
  const virtual = useVirtualizer({ count: body.length, getScrollElement: () => scroller.current, estimateSize: () => ROW_H, overscan: 20 });

  if (d === null || table === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  if (table.rows.length === 0) return <ViewerError file={file} title="This file has no rows">It&apos;s empty, or contains only blank lines.</ViewerError>;

  const cols = Math.min(table.columns, MAX_COLS);
  const heads = header ? table.rows[0]! : Array.from({ length: cols }, (_, i) => columnName(i));
  const width = NUM_W + cols * COL_W;
  const gridCols = `${NUM_W}px repeat(${cols}, ${COL_W}px)`;

  return (
    <ViewerFrame
      toolbar={
        <>
          <Meta>{body.length.toLocaleString()} rows</Meta>
          <Sep />
          <Meta>{table.columns.toLocaleString()} columns</Meta>
          <Sep />
          <Meta>{delimiterLabel(table.delimiter)}-separated</Meta>
          <Sep />
          <Meta>{encodingLabels[d.encoding]}</Meta>
          <span className="flex-1" />
          <ToolbarToggle pressed={header} onClick={() => setHeader(!header)}>
            First row is header
          </ToolbarToggle>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {d.truncated ? <ViewerNotice tone="warn">{truncationNotice(file.size)}</ViewerNotice> : null}
        {d.fallback ? <ViewerNotice tone="warn">This file isn&apos;t valid UTF-8, so it&apos;s shown as Windows-1252.</ViewerNotice> : null}
        {table.ragged ? (
          <ViewerNotice tone="warn">
            {table.ragged.toLocaleString()} {table.ragged === 1 ? "row has" : "rows have"} a different number of columns from the rest.
          </ViewerNotice>
        ) : null}
        {table.warnings.length ? <ViewerNotice tone="warn">{table.warnings.join(" ")}</ViewerNotice> : null}
        {table.columns > MAX_COLS ? <ViewerNotice tone="warn">Showing the first {MAX_COLS} of {table.columns.toLocaleString()} columns.</ViewerNotice> : null}
        <div
          ref={scroller}
          tabIndex={0}
          role="grid"
          aria-label={`Table in ${file.name}`}
          aria-rowcount={body.length + 1}
          aria-colcount={cols + 1}
          className="min-h-0 flex-1 overflow-auto bg-surface font-mono text-xs outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
        >
          <div style={{ width, minWidth: "100%" }}>
            <div role="rowgroup" className="sticky top-0 z-10">
              <div role="row" aria-rowindex={1} className="grid border-b border-line bg-app font-sans font-medium text-ink-2" style={{ gridTemplateColumns: gridCols, height: ROW_H }}>
                <div role="columnheader" className="sticky left-0 border-r border-line bg-app px-2 leading-[30px] text-ink-3">
                  #
                </div>
                {heads.slice(0, cols).map((h, i) => (
                  <div key={i} role="columnheader" className="truncate border-r border-line-subtle px-2 leading-[30px]" title={h}>
                    {h || <span className="text-ink-3">{columnName(i)}</span>}
                  </div>
                ))}
              </div>
            </div>
            <div role="rowgroup" style={{ height: virtual.getTotalSize(), position: "relative" }}>
              {virtual.getVirtualItems().map((v) => {
                const r = body[v.index]!;
                return (
                  <div
                    key={v.key}
                    role="row"
                    aria-rowindex={v.index + 2}
                    className="absolute left-0 grid border-b border-line-subtle text-ink"
                    style={{ transform: `translateY(${v.start}px)`, height: ROW_H, gridTemplateColumns: gridCols, width }}
                  >
                    <div role="rowheader" className="sticky left-0 border-r border-line bg-app px-2 text-right leading-[30px] text-ink-3">
                      {(v.index + 1).toLocaleString()}
                    </div>
                    {Array.from({ length: cols }, (_, c) => (
                      <div key={c} role="gridcell" className="truncate border-r border-line-subtle px-2 leading-[30px]" title={r[c] ?? ""}>
                        {r[c] ?? ""}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </ViewerFrame>
  );
}

/** A, B, …, Z, AA, AB… */
export function columnName(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
