"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Tooltip } from "@crate/ui";
import { ArrowLeftRight, Columns2, Rows2, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { canView, FileViewer } from "@/components/viewers/viewer";
import { fileHref } from "@/lib/places";
import { ItemGlyph } from "./file-list";

/** Up to four files can share the screen; past that each one is too narrow to read. */
export const MAX_SPLIT = 4;

/** The file page's address with these extra files open beside the main one. */
export function splitHref(main: string, others: readonly string[]): string {
  const extra = others.filter((id) => id !== main).slice(0, MAX_SPLIT - 1);
  return extra.length ? `${fileHref(main)}&with=${extra.map(encodeURIComponent).join(",")}` : fileHref(main);
}

export function parseWith(raw: string | null): string[] {
  return raw ? [...new Set(raw.split(",").map((s) => decodeURIComponent(s.trim())).filter(Boolean))].slice(0, MAX_SPLIT - 1) : [];
}

/** One extra file shown beside the main one, view only, with its own scroll and zoom. */
export function SplitPane({ file, live, onClose, onMakeMain, index }: { file: FileRecord; live: boolean; onClose: () => void; onMakeMain: () => void; index: number }) {
  return (
    <section aria-label={`Preview of ${file.name}`} className="crate-enter flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-line-subtle bg-surface" style={{ animationDelay: `${index * 60}ms` }}>
      <header className="flex items-center gap-2 border-b border-line-subtle px-2.5 py-1.5">
        <ItemGlyph item={{ type: "file", file }} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>
          {file.name}
        </span>
        <Tooltip content="Make this the main file (to annotate or edit it)">
          <IconButton label={`Make ${file.name} the main file`} size="xs" onClick={onMakeMain}>
            <ArrowLeftRight size={13} aria-hidden />
          </IconButton>
        </Tooltip>
        <IconButton label={`Close ${file.name}`} size="xs" onClick={onClose}>
          <X size={13} aria-hidden />
        </IconButton>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        <FileViewer key={`${file.id}:${file.storage}`} file={file} editing={false} live={live} />
      </div>
    </section>
  );
}

/** Choose which files to show beside the main one. */
export function SplitPicker({ open, onOpenChange, main, files, chosen, onApply }: { open: boolean; onOpenChange: (o: boolean) => void; main: FileRecord; files: readonly FileRecord[]; chosen: readonly string[]; onApply: (ids: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([...chosen]);
  const [q, setQ] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPicked([...chosen]);
      setQ("");
    }
  }
  const room = MAX_SPLIT - 1;
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const usable = files.filter((f) => f.id !== main.id && f.trashedAt === null && canView(f));
    // Files of the same kind first: two PDFs side by side is the common case.
    usable.sort((a, b) => Number(b.formatId === main.formatId) - Number(a.formatId === main.formatId) || (b.openedAt ?? 0) - (a.openedAt ?? 0));
    return (needle ? usable.filter((f) => f.name.toLowerCase().includes(needle)) : usable).slice(0, 200);
  }, [files, main, q]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= room ? p : [...p, id]));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Open files side by side"
      description={`Pick up to ${room} files to show beside “${main.name}”. The extra files open for reading; make one the main file to annotate or edit it.`}
      footer={
        <>
          {chosen.length ? (
            <Button variant="ghost" className="mr-auto" onClick={() => (onApply([]), onOpenChange(false))}>
              Close split
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!picked.length && !chosen.length} onClick={() => (onApply(picked), onOpenChange(false))}>
            {picked.length ? `Show ${picked.length + 1} side by side` : "Close split"}
          </Button>
        </>
      }
    >
      <label className="mb-2 flex h-8 items-center gap-2 rounded-sm border border-line bg-surface px-2 focus-within:shadow-focus">
        <Search size={14} aria-hidden className="text-ink-3" />
        <span className="sr-only">Search files</span>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
      </label>
      <p className="mb-1 text-xs text-ink-3" aria-live="polite">
        {picked.length} of {room} chosen
      </p>
      <ul className="max-h-[320px] space-y-0.5 overflow-auto rounded-sm border border-line-subtle p-1">
        {list.length === 0 ? <li className="px-2 py-3 text-sm text-ink-3">No other files Crate can show.</li> : null}
        {list.map((f) => {
          const on = picked.includes(f.id);
          const full = !on && picked.length >= room;
          return (
            <li key={f.id}>
              <label className={cx("flex cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-sm transition-colors", on ? "bg-selected" : "hover:bg-hover", full && "cursor-not-allowed opacity-50")}>
                <input type="checkbox" checked={on} disabled={full} onChange={() => toggle(f.id)} className="accent-[var(--accent)]" />
                <ItemGlyph item={{ type: "file", file: f }} />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

export function LayoutToggle({ value, onChange }: { value: "columns" | "rows"; onChange: (v: "columns" | "rows") => void }) {
  return (
    <Tooltip content={value === "columns" ? "Stack the files" : "Put the files side by side"}>
      <IconButton label={value === "columns" ? "Stack files vertically" : "Put files side by side"} size="sm" onClick={() => onChange(value === "columns" ? "rows" : "columns")}>
        {value === "columns" ? <Rows2 size={14} aria-hidden /> : <Columns2 size={14} aria-hidden />}
      </IconButton>
    </Tooltip>
  );
}
