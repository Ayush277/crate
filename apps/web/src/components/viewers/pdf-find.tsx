"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useMemo, useRef, useState } from "react";
import { FindBar } from "@/components/find/find-bar";
import { clearMatches, domMatches, findPattern, matchesIn, NO_OPTIONS, revealRange, showMatches, type FindOptions } from "@/lib/find";

/**
 * Find in a PDF: counts matches on every page from the PDF's own text (pages that aren't drawn
 * yet included), goes to the page of each one, and highlights matches on the pages that are drawn.
 */
export function PdfFind({ doc, scroller, goTo, onClose }: { doc: PDFDocumentProxy; scroller: React.RefObject<HTMLDivElement | null>; goTo: (n: number) => void; onClose: () => void }) {
  const [q, setQ] = useState(() => {
    const sel = window.getSelection()?.toString().trim() ?? "";
    return sel.length < 80 && !sel.includes("\n") ? sel : "";
  });
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const [texts, setTexts] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [drawn, setDrawn] = useState(0);
  const reveal = useRef(false);

  // Each page's text, read once.
  useEffect(() => {
    let off = false;
    void (async () => {
      const out: string[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        try {
          const page = await doc.getPage(n);
          const tc = await page.getTextContent();
          out.push(tc.items.map((it) => ("str" in it ? it.str : "")).join(""));
        } catch {
          out.push("");
        }
        if (off) return;
        if (n % 25 === 0 || n === doc.numPages) setTexts([...out]);
      }
    })();
    return () => {
      off = true;
    };
  }, [doc]);

  const re = useMemo(() => findPattern(q, options), [q, options]);
  const hits = useMemo(() => {
    const out: { page: number; k: number }[] = [];
    (texts ?? []).forEach((t, i) => {
      const n = matchesIn(t, re).length;
      for (let k = 0; k < n && out.length < 5000; k++) out.push({ page: i + 1, k });
    });
    return out;
  }, [texts, re]);
  const busy = !!q && texts !== null && texts.length < doc.numPages && !hits.length;
  const current = hits[Math.min(index, hits.length - 1)] ?? null;

  // Pages draw their text as they scroll into view; highlight again when they do.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let t = 0;
    const obs = new MutationObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => setDrawn((v) => v + 1), 120);
    });
    obs.observe(el, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      window.clearTimeout(t);
    };
  }, [scroller]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const all: Range[] = [];
    let cur: Range | null = null;
    for (const layer of el.querySelectorAll<HTMLElement>("[data-text-layer]")) {
      const n = Number(layer.dataset.textLayer);
      const found = domMatches(layer, re, { joinBlocks: true });
      all.push(...found);
      if (current && n === current.page) cur = found[Math.min(current.k, found.length - 1)] ?? null;
    }
    showMatches(all, cur);
    if (cur && reveal.current) {
      reveal.current = false;
      revealRange(cur);
    }
  }, [scroller, re, current, drawn]);
  useEffect(() => () => clearMatches(), []);

  const go = (i: number) => {
    if (!hits.length) return;
    const next = (i + hits.length) % hits.length;
    setIndex(next);
    reveal.current = true;
    goTo(hits[next]!.page);
  };
  // Typing a new search goes to its first match.
  const lastRe = useRef<RegExp | null>(null);
  useEffect(() => {
    if (lastRe.current === re || !hits.length) return;
    lastRe.current = re;
    reveal.current = true;
    goTo(hits[0]!.page);
  }, [re, hits, goTo]);

  return (
    <FindBar
      label="Find in PDF"
      query={q}
      onQuery={(v) => {
        setQ(v);
        setIndex(0);
      }}
      options={options}
      onOptions={(o) => {
        setOptions(o);
        setIndex(0);
      }}
      count={hits.length}
      index={Math.min(index, Math.max(0, hits.length - 1))}
      busy={busy}
      onNext={() => go(index + 1)}
      onPrev={() => go(index - 1)}
      onClose={() => {
        onClose();
        scroller.current?.focus();
      }}
      extra={current ? <span className="px-1 text-ink-3">Page {current.page}</span> : null}
    />
  );
}
