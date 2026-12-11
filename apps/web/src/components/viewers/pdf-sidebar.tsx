"use client";

import type { Annotation } from "@crate/file-core";
import { cx, IconButton } from "@crate/ui";
import { Bookmark, BookmarkPlus, Pencil, Search, StickyNote, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

export interface PdfBookmark {
  page: number;
  label: string;
  createdAt: number;
}

const KEY = "crate.pdf-bookmarks.v1";

function readAll(): Record<string, PdfBookmark[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as Record<string, PdfBookmark[]>) : {};
  } catch {
    return {};
  }
}

/** Page bookmarks for one PDF, kept on this device beside its annotations. */
export function useBookmarks(fileId: string) {
  const [list, setList] = useState<PdfBookmark[]>([]);
  useEffect(() => {
    const all = readAll()[fileId];
    setList(Array.isArray(all) ? all.filter((b) => Number.isInteger(b.page) && typeof b.label === "string") : []); // eslint-disable-line react-hooks/set-state-in-effect
  }, [fileId]);
  const save = useCallback(
    (next: PdfBookmark[]) => {
      const sorted = [...next].sort((a, b) => a.page - b.page);
      setList(sorted);
      try {
        const all = readAll();
        if (sorted.length) all[fileId] = sorted;
        else delete all[fileId];
        localStorage.setItem(KEY, JSON.stringify(all));
      } catch {
        /* Storage full or blocked: the bookmark still shows for this visit. */
      }
    },
    [fileId],
  );
  return {
    list,
    has: (page: number) => list.some((b) => b.page === page),
    toggle: (page: number) => save(list.some((b) => b.page === page) ? list.filter((b) => b.page !== page) : [...list, { page, label: `Page ${page}`, createdAt: Date.now() }]),
    rename: (page: number, label: string) => save(list.map((b) => (b.page === page ? { ...b, label: label.trim() || `Page ${page}` } : b))),
    remove: (page: number) => save(list.filter((b) => b.page !== page)),
  };
}

export type Bookmarks = ReturnType<typeof useBookmarks>;

/** Bookmarks and every sticky note in the PDF, each a jump target. */
export function PdfSidebar({
  bookmarks,
  notes,
  page,
  onGo,
  onOpenNote,
  onClose,
}: {
  bookmarks: Bookmarks;
  notes: readonly Annotation[];
  page: number;
  onGo: (page: number) => void;
  onOpenNote: (id: string, page: number) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<number | null>(null);
  const stickies = useMemo(() => {
    const all = notes.filter((a): a is Extract<Annotation, { kind: "note" }> => a.kind === "note").sort((a, b) => a.page - b.page || a.at[1] - b.at[1]);
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((n) => n.text.toLowerCase().includes(needle)) : all;
  }, [notes, q]);

  return (
    <aside aria-label="Notes and bookmarks" className="crate-slide-in flex w-64 shrink-0 flex-col border-r border-line-subtle bg-app text-sm max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:shadow-3">
      <div className="flex items-center gap-2 border-b border-line-subtle px-3 py-2">
        <span className="font-medium text-ink">Notes &amp; bookmarks</span>
        <IconButton label="Close panel" size="xs" className="ml-auto" onClick={onClose}>
          <X size={13} aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <section className="px-2 py-2">
          <div className="flex items-center px-1 pb-1">
            <h3 className="text-2xs font-medium uppercase tracking-wider text-ink-3">Bookmarks</h3>
            <button type="button" onClick={() => bookmarks.toggle(page)} className="ml-auto flex items-center gap-1 rounded-xs px-1.5 py-0.5 text-xs text-accent outline-none hover:bg-hover focus-visible:shadow-focus">
              <BookmarkPlus size={12} aria-hidden /> {bookmarks.has(page) ? `Remove page ${page}` : `Bookmark page ${page}`}
            </button>
          </div>
          {bookmarks.list.length === 0 ? <p className="px-1 py-1 text-xs text-ink-3">No bookmarks yet. Bookmark a page to come back to it.</p> : null}
          <ul className="space-y-0.5">
            {bookmarks.list.map((b) => (
              <li key={b.page} className={cx("group flex items-center gap-2 rounded-sm px-1.5 py-1 transition-colors", b.page === page ? "bg-selected" : "hover:bg-hover")}>
                <Bookmark size={13} aria-hidden className="shrink-0 fill-accent text-accent" />
                {renaming === b.page ? (
                  <input
                    autoFocus
                    aria-label="Bookmark name"
                    defaultValue={b.label}
                    onBlur={(e) => (bookmarks.rename(b.page, e.target.value), setRenaming(null))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    className="h-6 min-w-0 flex-1 rounded-xs border border-line bg-surface px-1 text-xs outline-none focus:shadow-focus"
                  />
                ) : (
                  <button type="button" onClick={() => onGo(b.page)} onDoubleClick={() => setRenaming(b.page)} className="min-w-0 flex-1 truncate text-left text-ink outline-none focus-visible:underline">
                    {b.label}
                  </button>
                )}
                <span className="font-mono text-2xs text-ink-3">{b.page}</span>
                <span className="flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  <IconButton label={`Rename bookmark ${b.label}`} size="xs" onClick={() => setRenaming(b.page)}>
                    <Pencil size={12} aria-hidden />
                  </IconButton>
                  <IconButton label={`Remove bookmark ${b.label}`} size="xs" onClick={() => bookmarks.remove(b.page)}>
                    <Trash2 size={12} aria-hidden />
                  </IconButton>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="border-t border-line-subtle px-2 py-2">
          <h3 className="px-1 pb-1.5 text-2xs font-medium uppercase tracking-wider text-ink-3">Sticky notes ({stickies.length})</h3>
          <label className="mx-1 mb-2 flex h-7 items-center gap-1.5 rounded-sm border border-line bg-surface px-2 focus-within:shadow-focus">
            <Search size={12} aria-hidden className="text-ink-3" />
            <span className="sr-only">Search notes</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-ink-3" />
          </label>
          {stickies.length === 0 ? <p className="px-1 text-xs text-ink-3">{q ? "No notes match." : "Right-click a page, or use the Note tool, to add one."}</p> : null}
          <ul className="space-y-1">
            {stickies.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onOpenNote(n.id, n.page)}
                  className="flex w-full gap-2 rounded-sm border border-transparent px-1.5 py-1.5 text-left outline-none transition-all hover:-translate-y-px hover:border-line hover:bg-surface hover:shadow-1 focus-visible:shadow-focus"
                >
                  <StickyNote size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: n.colour }} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-xs text-ink">{n.text || "Empty note"}</span>
                    <span className="text-2xs text-ink-3">Page {n.page}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="border-t border-line-subtle px-3 py-2 text-2xs text-ink-3">Drag a note on the page to move it. Bookmarks are added to the PDF&apos;s outline when you save marks into it.</p>
    </aside>
  );
}
