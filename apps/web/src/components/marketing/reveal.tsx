"use client";

import { useEffect } from "react";

/**
 * Fades sections in as they scroll into view. Elements opt in with `data-reveal` (and an optional
 * `data-reveal-delay` in ms). The hiding class is added from script, so without JavaScript, or with
 * reduced motion, everything is simply visible.
 */
export function RevealOnScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.style.transitionDelay = `${el.dataset.revealDelay ?? 0}ms`;
          el.classList.add("is-in");
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    for (const el of document.querySelectorAll<HTMLElement>("[data-reveal]")) {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92) continue; // already on screen: leave it be
      el.classList.add("crate-reveal");
      io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return null;
}
