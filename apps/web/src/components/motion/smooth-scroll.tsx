"use client";

import "lenis/dist/lenis.css";
import { useEffect } from "react";

/** Places where wheel input must stay native: text being edited, and views with their own scrolling. */
const NATIVE = "textarea, input, [contenteditable='true'], [data-lenis-prevent], .ProseMirror, iframe";

/**
 * Eased, momentum-style scrolling (Lenis) for the website: it smooths the page, including in-page
 * links such as "#faq". The app doesn't use it (see app-shell.tsx). Skipped for reduced motion and
 * on touch screens, whose own scrolling is already smooth.
 */
export function SmoothScroll() {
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
        anchors: { offset: -84 },
        allowNestedScroll: true,
        // A pop-up is open (Radix marks the body): the page behind must stay still.
        prevent: (node) => document.body.hasAttribute("data-scroll-locked") || node.matches?.(NATIVE) || !!node.closest?.(NATIVE),
      });
      stop = () => lenis.destroy();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);
  return null;
}
