"use client";

import { formatBytes, TEXT_VIEW_LIMIT, type FileRecord } from "@crate/file-core";
import { Button, cx } from "@crate/ui";
import { AlertTriangle, Download, FileWarning } from "lucide-react";
import type { ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";

export interface ViewerProps {
  file: FileRecord;
  blob: Blob;
  /** Edit mode on the file page; for PDFs this means annotating. */
  editing?: boolean;
}

/** Fills the preview area: toolbar on top, scrolling body below. */
export function ViewerFrame({ toolbar, children, className }: { toolbar?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {toolbar ? (
        <div role="toolbar" aria-label="Viewer" className="flex min-h-10 shrink-0 flex-wrap items-center gap-1.5 border-b border-line-subtle bg-app px-2 py-1 text-xs text-ink-2">
          {toolbar}
        </div>
      ) : null}
      <div className={cx("min-h-0 flex-1", className)}>{children}</div>
    </div>
  );
}

/** A specific explanation of why a file couldn't be shown, plus a way out. */
export function ViewerError({ file, title, children }: { file: FileRecord; title: string; children?: ReactNode }) {
  const { download } = useLibrary();
  return (
    <div role="alert" className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="grid size-10 place-items-center rounded-md bg-sunken text-danger">
        <FileWarning size={18} aria-hidden />
      </div>
      <h3 className="text-md font-semibold text-ink">{title}</h3>
      {children ? <div className="max-w-[56ch] text-sm text-ink-2">{children}</div> : null}
      <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
        Download original
      </Button>
    </div>
  );
}

/** One-line notice above a viewer (truncation, encoding fallback, parser warnings). */
export function ViewerNotice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <p role="note" className={cx("flex shrink-0 items-start gap-2 border-b px-3 py-2 text-xs", tone === "warn" ? "border-warn/30 bg-warn/10 text-ink" : "border-line-subtle bg-sunken text-ink-2")}>
      {tone === "warn" ? <AlertTriangle size={14} aria-hidden className="mt-px shrink-0 text-warn" /> : null}
      <span>{children}</span>
    </p>
  );
}

export function truncationNotice(size: number) {
  return `Showing the first ${formatBytes(TEXT_VIEW_LIMIT)} of ${formatBytes(size)}. Download the file to see all of it.`;
}

/** Toolbar toggle button with pressed state. */
export function ToolbarToggle({ pressed, onClick, children, label }: { pressed: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={cx(
        "inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-medium outline-none focus-visible:shadow-focus",
        pressed ? "bg-surface text-ink shadow-1" : "text-ink-2 hover:bg-hover hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

/** Two or three mutually exclusive views, e.g. Preview / Source. */
export function ViewSwitch<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: ReadonlyArray<readonly [T, string]>; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-sm bg-sunken p-0.5">
      {options.map(([v, text]) => (
        <ToolbarToggle key={v} pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </ToolbarToggle>
      ))}
    </div>
  );
}

export const Sep = () => <span aria-hidden className="mx-1 h-4 w-px bg-line" />;
export const Meta = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap text-ink-2">{children}</span>;
