"use client";

import "lenis/dist/lenis.css";
import { useEffect } from "react";

/** Places where wheel input must stay native: text being edited, and views with their own scrolling. */
const NATIVE = "textarea, input, [contenteditable='true'], [data-lenis-prevent], .ProseMirror, iframe";

/**
 * Eased, momentum-style scrolling (Lenis). On the website it smooths the page, including in-page
 * links such as "#faq". In the app (`nested`), the page itself doesn't scroll, so each scrolling
 * panel (the library, settings, a document) gets its own smoothed scrolling the first time it's
 * scrolled. Skipped for reduced motion and on touch screens, whose own scrolling is already smooth.
 */
export function SmoothScroll({ nested = false }: { nested?: boolean }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let stop = () => {};
    let cancelled = false;
    void import("lenis").then(({ default: Lenis }) => {
      if (cancelled) return;
      const lenis = new Lenis({
        lerp: 0.1,
        wheelMultiplier: 0.95,
        autoRaf: true,
        anchors: nested ? false : { offset: -84 },
        allowNestedScroll: nested ? "smooth" : true,
        prevent: (node) => node.matches?.(NATIVE) || !!node.closest?.(NATIVE),
      });
      stop = () => lenis.destroy();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [nested]);
  return null;
}
