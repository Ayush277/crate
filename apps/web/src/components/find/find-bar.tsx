"use client";

import { Button, IconButton, cx } from "@crate/ui";
import { CaseSensitive, ChevronDown, ChevronUp, Replace, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clearMatches, domMatches, findPattern, NO_OPTIONS, revealRange, showMatches, type FindOptions } from "@/lib/find";

export interface FindReplace {
  value: string;
  onChange: (v: string) => void;
  onOne: () => void;
  onAll: () => void;
}

/**
 * The find bar every file uses: type, then ↑ ↓ (or Enter / Shift+Enter, or the arrow keys) walk
 * through the matches, with "3 of 12" beside them. Match case and whole word are one click.
 */
export function FindBar({
  query,
  onQuery,
  options,
  onOptions,
  count,
  index,
  onNext,
  onPrev,
  onClose,
  replace,
  busy,
  label = "Find in file",
  extra,
}: {
  query: string;
  onQuery: (q: string) => void;
  options: FindOptions;
  onOptions: (o: FindOptions) => void;
  count: number;
  index: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  replace?: FindReplace;
  busy?: boolean;
  label?: string;
  extra?: ReactNode;
}) {
  const [replacing, setReplacing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const status = !query ? "" : busy ? "Searching…" : count ? `${index + 1} of ${count >= 5000 ? "5000+" : count}` : "No results";
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if ((e.key === "Enter" && !e.shiftKey) || e.key === "ArrowDown" || e.key === "F3") {
      e.preventDefault();
      onNext();
    } else if ((e.key === "Enter" && e.shiftKey) || e.key === "ArrowUp") {
      e.preventDefault();
      onPrev();
    }
  };
  const toggle = (on: boolean) => cx("!size-7", on && "bg-accent/15 text-accent");
  return (
    <div role="search" aria-label={label} className="flex shrink-0 flex-col gap-1.5 border-b border-line-subtle bg-raised px-3 py-1.5 text-xs" data-find-skip>
      <div className="flex flex-wrap items-center gap-1">
        <label className={cx("flex h-8 min-w-[220px] flex-1 items-center gap-1.5 rounded-md border bg-surface pl-2 pr-1 focus-within:shadow-focus sm:max-w-[360px]", query && !busy && !count ? "border-danger/60" : "border-line")}>
          <Search size={14} aria-hidden className="shrink-0 text-ink-3" />
          <span className="sr-only">Find</span>
          <input
            ref={input}
            // Where CodeMirror returns to when find is opened again.
            {...{ "main-field": "true" }}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={keys}
            placeholder="Find"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
          />
          <span role="status" aria-live="polite" className={cx("shrink-0 tabular-nums", query && !busy && !count ? "text-danger" : "text-ink-3")}>
            {status}
          </span>
          <IconButton label="Match case" size="xs" aria-pressed={options.caseSensitive} className={toggle(options.caseSensitive)} onClick={() => onOptions({ ...options, caseSensitive: !options.caseSensitive })}>
            <CaseSensitive size={15} aria-hidden />
          </IconButton>
          <IconButton label="Whole words only" size="xs" aria-pressed={options.wholeWord} className={toggle(options.wholeWord)} onClick={() => onOptions({ ...options, wholeWord: !options.wholeWord })}>
            <span aria-hidden className="rounded-[3px] border border-current px-[2px] text-[10px] font-semibold leading-[12px]">ab</span>
          </IconButton>
        </label>
        <IconButton label="Previous match (Shift+Enter or ↑)" size="sm" disabled={!count} onClick={onPrev}>
          <ChevronUp size={16} aria-hidden />
        </IconButton>
        <IconButton label="Next match (Enter or ↓)" size="sm" disabled={!count} onClick={onNext}>
          <ChevronDown size={16} aria-hidden />
        </IconButton>
        {replace ? (
          <IconButton label={replacing ? "Hide replace" : "Replace"} size="sm" aria-pressed={replacing} className={cx(replacing && "bg-accent/15 text-accent")} onClick={() => setReplacing(!replacing)}>
            <Replace size={15} aria-hidden />
          </IconButton>
        ) : null}
        {extra}
        <span className="flex-1" />
        <IconButton label="Close find (Esc)" size="sm" onClick={onClose}>
          <X size={15} aria-hidden />
        </IconButton>
      </div>
      {replace && replacing ? (
        <div className="flex flex-wrap items-center gap-1">
          <label className="flex h-8 min-w-[220px] flex-1 items-center gap-1.5 rounded-md border border-line bg-surface px-2 focus-within:shadow-focus sm:max-w-[360px]">
            <Replace size={14} aria-hidden className="shrink-0 text-ink-3" />
            <span className="sr-only">Replace with</span>
            <input
              value={replace.value}
              onChange={(e) => replace.onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (e.metaKey || e.ctrlKey) replace.onAll();
                  else replace.onOne();
                } else if (e.key === "Escape") onClose();
              }}
              placeholder="Replace with"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
            />
          </label>
          <Button size="xs" variant="ghost" disabled={!count} onClick={replace.onOne}>
            Replace
          </Button>
          <Button size="xs" variant="ghost" disabled={!count} onClick={replace.onAll}>
            Replace all
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Opens find with ⌘F / Ctrl+F while focus is inside `host`, instead of the browser's own find. */
export function useFindShortcut(host: React.RefObject<HTMLElement | null>, open: () => void) {
  const cb = useRef(open);
  useEffect(() => {
    cb.current = open;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "f") return;
      const el = host.current;
      if (!el || !el.isConnected) return;
      const active = document.activeElement;
      const inside = active && el.contains(active);
      const idle = (!active || active === document.body) && el.closest("[data-active-pane], body") !== null && !document.querySelector("[role=dialog]");
      if (!inside && !idle) return;
      e.preventDefault();
      cb.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [host]);
}

/**
 * Find over whatever is shown inside `root`: counts, highlights and walks the matches, and looks
 * again when the content changes.
 */
export function useDomFind(root: React.RefObject<HTMLElement | null>, query: string, options: FindOptions = NO_OPTIONS, opts: { skip?: string; joinBlocks?: boolean; enabled?: boolean } = {}) {
  const enabled = opts.enabled ?? true;
  const [ranges, setRanges] = useState<Range[]>([]);
  const [index, setIndex] = useState(0);
  const [version, setVersion] = useState(0);
  const re = useMemo(() => findPattern(query, options), [query, options]);
  useEffect(() => {
    const el = root.current;
    if (!el || !enabled) return;
    let t = 0;
    const obs = new MutationObserver((list) => {
      if (list.every((m) => m.target instanceof Element && m.target.closest("[data-find-skip]"))) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => setVersion((v) => v + 1), 200);
    });
    obs.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      obs.disconnect();
      window.clearTimeout(t);
    };
  }, [root, enabled]);
  const lastRe = useRef<RegExp | null>(null);
  useEffect(() => {
    const el = root.current;
    const found = el && enabled ? domMatches(el, re, opts) : [];
    // A new query starts from the first match; a refresh after edits keeps the place.
    const fresh = lastRe.current !== re;
    lastRe.current = re;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the matches come from the DOM, which is only readable after render
    setRanges(found);
    setIndex((i) => (fresh ? 0 : Math.min(i, Math.max(0, found.length - 1))));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` re-runs after edits
  }, [root, re, enabled, version, opts.skip, opts.joinBlocks]);
  useEffect(() => {
    if (!enabled) return;
    showMatches(ranges, ranges[index] ?? null);
  }, [ranges, index, enabled]);
  useEffect(() => () => clearMatches(), []);
  const go = useCallback(
    (dir: 1 | -1) => {
      if (!ranges.length) return;
      const i = (index + dir + ranges.length) % ranges.length;
      setIndex(i);
      revealRange(ranges[i]!);
    },
    [ranges, index],
  );
  // Reveal the first match as the query is typed.
  useEffect(() => {
    if (ranges[0] && index === 0) revealRange(ranges[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the matches change
  }, [ranges]);
  return { ranges, index, count: ranges.length, next: () => go(1), prev: () => go(-1), setIndex };
}
