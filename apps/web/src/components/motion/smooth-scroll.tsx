"use client";

import { useEffect } from "react";

/**
 * Website scrolling is the browser's own, which is the smoothest on trackpads, mice and touch. This
 * only makes in-page links such as "#faq" glide, clear of the floating header (globals.css). The
 * second attribute tells Next.js to jump straight to the top on a new page instead of gliding there.
 */
export function SmoothScroll() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.glide = "";
    root.dataset.scrollBehavior = "smooth";
    return () => {
      delete root.dataset.glide;
      delete root.dataset.scrollBehavior;
    };
  }, []);
  return null;
}
