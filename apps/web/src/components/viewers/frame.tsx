"use client";

import type { LiveProvider } from "@/lib/live/provider";
import { formatBytes, TEXT_VIEW_LIMIT, type FileRecord } from "@crate/file-core";
import { Button, Glide, GLIDE_OVER, IconButton, cx } from "@crate/ui";
import { AlertTriangle, Download, FileWarning, Info, Search, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FindBar, useDomFind, useFindShortcut } from "@/components/find/find-bar";
import { NO_OPTIONS, type FindOptions } from "@/lib/find";
import { useShell } from "@/components/shell/shell-context";
import { useLibrary } from "@/components/library/library-context";

export interface ViewerProps {
  file: FileRecord;
  blob: Blob;
  /** Edit mode on the file page; for PDFs this means annotating. */
  editing?: boolean;
  /** The live room, when the file is being edited together. */
  room?: LiveProvider | null;
}

/** Where a viewer's information notes go: a small panel behind the toolbar's (i) button. */
const NotesContext = createContext<{ panel: HTMLElement | null; add: () => () => void } | null>(null);

/**
 * Fills the preview area: toolbar on top, scrolling body below. `findable` adds find (a toolbar
 * button and ⌘F) over the text shown in the body.
 */
export function ViewerFrame({ toolbar, children, className, findable = false, onFind, finder }: { toolbar?: ReactNode; children: ReactNode; className?: string; findable?: boolean; /** Opens this viewer's own find instead of the one over the page. */ onFind?: (() => void) | undefined; /** That find bar, under the toolbar. */ finder?: ReactNode }) {
  const [finding, setFinding] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [notes, setNotes] = useState(0);
  const [open, setOpen] = useState(false);
  const [slot] = useState(() => () => {
    setNotes((n) => n + 1);
    return () => setNotes((n) => n - 1);
  });
  const hasBar = !!(toolbar || findable || onFind);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !(e.target as Element).closest?.("[data-file-notes]") && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  useFindShortcut(host, () => (onFind ? onFind() : findable && setFinding(true)));
  return (
    <NotesContext.Provider value={hasBar ? { panel, add: slot } : null}>
    <div ref={host} className="relative flex h-full min-h-0 flex-col">
      {hasBar ? (
        <div role="toolbar" aria-label="Viewer" className="crate-toolbar crate-tools relative flex min-h-11 shrink-0 flex-wrap items-center max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none] max-md:[&>*]:shrink-0 gap-1 border-b border-line-subtle bg-raised px-2.5 py-1.5 text-xs text-ink-2">
          <Glide hover={GLIDE_OVER} />
          {toolbar}
          {findable || onFind ? (
            <IconButton label="Find (⌘F)" size="sm" aria-pressed={finding} className={cx(!toolbar ? "" : "ml-auto")} onClick={() => (onFind ? onFind() : setFinding(!finding))}>
              <Search size={14} aria-hidden />
            </IconButton>
          ) : null}
          {notes ? (
            <span data-file-notes>
              <IconButton label="About this view" size="sm" aria-expanded={open} aria-pressed={open} onClick={() => setOpen(!open)}>
                <Info size={14} aria-hidden />
              </IconButton>
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        ref={setPanel}
        data-file-notes
        data-find-skip
        hidden={!open || !notes}
        className="absolute right-2 top-12 z-40 w-[min(360px,calc(100%-16px))] space-y-2 rounded-lg bg-raised p-3.5 text-sm leading-relaxed text-ink-2 shadow-2"
      />
      {finder}
      {finding && findable && !onFind ? <DomFind body={body} onClose={() => setFinding(false)} /> : null}
      <div ref={body} className={cx("min-h-0 flex-1", className)}>
        {children}
      </div>
    </div>
    </NotesContext.Provider>
  );
}

function DomFind({ body, onClose }: { body: React.RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const [q, setQ] = useState(() => {
    const sel = window.getSelection()?.toString().trim() ?? "";
    return sel.length < 80 && !sel.includes("\n") ? sel : "";
  });
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const found = useDomFind(body, q, options, { skip: "[role='note'],[role='alert'],[role='status'],[role='toolbar']" });
  return <FindBar query={q} onQuery={setQ} options={options} onOptions={setOptions} count={found.count} index={found.index} onNext={found.next} onPrev={found.prev} onClose={onClose} />;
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

/**
 * A notice about a file. Warnings (something won't be kept, the file was cut short) always show in
 * full above it. Information waits behind the toolbar's (i) button, so the file gets the room;
 * Settings → Appearance can hide it altogether. A viewer without a toolbar shows it as one line.
 */
export function ViewerNotice({ children, tone = "info", keep = false }: { children: ReactNode; tone?: "info" | "warn"; /** Information with a control in it: always shown in full. */ keep?: boolean }) {
  const { prefs, setPrefs } = useShell();
  const [open, setOpen] = useState(false);
  const notes = useContext(NotesContext);
  const add = notes?.add;
  const tucked = !!add && tone === "info" && !keep && prefs.fileTips;
  useEffect(() => (tucked ? add() : undefined), [tucked, add]);
  if (tone === "warn") {
    return (
      <p role="note" className="flex shrink-0 items-start gap-2 border-b border-warn/30 bg-warn/10 px-3 py-2 text-xs text-ink">
        <AlertTriangle size={14} aria-hidden className="mt-px shrink-0 text-warn" />
        <span>{children}</span>
      </p>
    );
  }
  if (keep) {
    return (
      <p role="note" className="flex shrink-0 items-start gap-2 border-b border-line-subtle bg-sunken px-3 py-1.5 text-xs text-ink-2">
        <Info size={13} aria-hidden className="mt-px shrink-0 text-ink-3" />
        <span>{children}</span>
      </p>
    );
  }
  if (!prefs.fileTips) return null;
  if (notes) return notes.panel ? createPortal(<p role="note">{children}</p>, notes.panel) : null;
  return (
    <div role="note" className="flex shrink-0 items-start gap-1 border-b border-line-subtle bg-sunken pl-3 pr-1 text-xs text-ink-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-w-0 flex-1 items-start gap-2 py-1.5 text-left outline-none focus-visible:shadow-focus"
      >
        <Info size={13} aria-hidden className="mt-px shrink-0 text-ink-3" />
        <span className={cx("min-w-0", !open && "truncate")}>{children}</span>
      </button>
      <button
        type="button"
        aria-label="Hide notes like this on every file"
        onClick={() => setPrefs({ fileTips: false })}
        className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-sm text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus"
      >
        <X size={13} aria-hidden />
      </button>
    </div>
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
        "inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium outline-none transition-colors duration-150 focus-visible:shadow-focus",
        pressed ? "bg-accent/12 text-accent" : "text-ink-2 hover:bg-hover hover:text-ink",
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

export const Sep = () => <span aria-hidden className="mx-1.5 h-4 w-px bg-line-subtle" />;
export const Meta = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap text-ink-2">{children}</span>;
