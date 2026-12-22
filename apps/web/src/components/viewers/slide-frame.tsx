"use client";

import { cx } from "@crate/ui";
import { useEffect, useRef, useState } from "react";
import { slideDocument } from "@/lib/slides/preview";

export interface SlideSize {
  width: number;
  height: number;
}

/**
 * One slide, drawn in a sandboxed iframe (no scripts, no network) and scaled to the given width.
 * A changed slide is drawn behind the old one and swapped in once ready, so editing doesn't flash.
 */
export function SlideFrame({ html, deck, width, className }: { html: string; deck: SlideSize; width: number; className?: string }) {
  const scale = width / deck.width;
  const [shown, setShown] = useState(html);
  const layers = shown === html ? [html] : [html, shown];
  return (
    <div className={cx("relative overflow-hidden bg-white", className)} style={{ width, height: deck.height * scale }}>
      {layers.map((h) => (
        <iframe
          key={h}
          // The outline beside it is the accessible version of this slide.
          aria-hidden
          tabIndex={-1}
          title="Slide preview"
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={slideDocument(h)}
          onLoad={() => h === html && setShown(html)}
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
          style={{ width: deck.width, height: deck.height, transform: `scale(${scale})` }}
        />
      ))}
    </div>
  );
}

/** True while the element is near the visible part of `root`, so long decks don't build hundreds of iframes. */
export function useNear<T extends HTMLElement>(root: HTMLElement | null) {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !root) return;
    const io = new IntersectionObserver(([e]) => setNear(Boolean(e?.isIntersecting)), { root, rootMargin: "400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);
  return [ref, near] as const;
}

/** Tracks an element's size. A callback ref, so it works for elements that mount after the first render. */
export function useSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}
