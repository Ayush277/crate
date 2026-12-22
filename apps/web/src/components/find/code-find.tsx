"use client";

import { openSearchPanel, closeSearchPanel, search, SearchQuery, setSearchQuery } from "@codemirror/search";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { findPattern, matchesIn, NO_OPTIONS, type FindOptions } from "@/lib/find";
import { FindBar } from "./find-bar";

/** Gives a CodeMirror editor the find bar every other file has, in place of CodeMirror's own panel. */
export function useCodeFind(): { extension: Extension; panel: ReactNode } {
  const [at, setAt] = useState<{ view: EditorView; dom: HTMLElement } | null>(null);
  const [version, setVersion] = useState(0);
  const [extension] = useState<Extension>(() =>
    search({
      top: true,
      createPanel: (view) => {
        const dom = document.createElement("div");
        dom.style.fontFamily = "var(--app-font, var(--font-geist-sans)), system-ui, sans-serif";
        return {
          dom,
          top: true,
          mount: () => setAt({ view, dom }),
          update: (u) => {
            if (u.docChanged) setVersion((n) => n + 1);
          },
          destroy: () => setAt((a) => (a?.dom === dom ? null : a)),
        };
      },
    }),
  );
  return { extension, panel: at ? createPortal(<CodeFind view={at.view} version={version} />, at.dom) : null };
}

/** Opens (or returns to) the find bar of an editor. */
export function openCodeFind(view: EditorView) {
  openSearchPanel(view);
}

function CodeFind({ view, version }: { view: EditorView; version: number }) {
  const [query, setQuery] = useState(() => {
    const { from, to } = view.state.selection.main;
    const s = view.state.sliceDoc(from, Math.min(to, from + 80));
    return s.includes("\n") ? "" : s;
  });
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const [swap, setSwap] = useState("");
  const [start] = useState(() => view.state.selection.main.from);
  const re = useMemo(() => findPattern(query, options), [query, options]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` re-reads the text after an edit
  const found = useMemo(() => matchesIn(view.state.doc.toString(), re), [view, re, version]);
  const [place, setPlace] = useState<{ re: RegExp | null; i: number }>({ re: null, i: 0 });
  // A new query begins at the first match after where you were.
  const first = Math.max(0, found.findIndex(([from]) => from >= start));
  const index = Math.min(place.re === re ? place.i : first, Math.max(0, found.length - 1));
  const readOnly = view.state.readOnly;

  useEffect(() => {
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: query, literal: true, caseSensitive: options.caseSensitive, wholeWord: options.wholeWord })) });
  }, [view, query, options]);

  const from = found[index]?.[0];
  const to = found[index]?.[1];
  useEffect(() => {
    if (from === undefined || to === undefined || to > view.state.doc.length) return;
    view.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: "center" }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- edits elsewhere shouldn't move the caret
  }, [view, re, index]);

  const go = (d: 1 | -1) => found.length && setPlace({ re, i: (index + d + found.length) % found.length });
  return (
    <FindBar
      query={query}
      onQuery={setQuery}
      options={options}
      onOptions={setOptions}
      count={found.length}
      index={index}
      onNext={() => go(1)}
      onPrev={() => go(-1)}
      onClose={() => {
        closeSearchPanel(view);
        view.focus();
      }}
      {...(readOnly
        ? {}
        : {
            replace: {
              value: swap,
              onChange: setSwap,
              onOne: () => {
                if (from === undefined) return;
                setPlace({ re, i: index });
                view.dispatch({ changes: { from, to: to!, insert: swap } });
              },
              onAll: () => view.dispatch({ changes: found.map(([a, b]) => ({ from: a, to: b, insert: swap })) }),
            },
          })}
    />
  );
}
