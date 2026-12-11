"use client";

import { useEffect } from "react";

/**
 * Pointer-driven motion for the whole page, from one listener:
 *
 * - `data-spot`: a soft light follows the pointer across the element (sets `--mx`/`--my`).
 * - `data-tilt="6"`: the element leans toward the pointer by up to that many degrees.
 * - `data-magnet="0.3"`: the element is drawn a little toward the pointer while it's over it.
 * - `data-depth="12"`: the element drifts with the pointer across the window, for parallax.
 *
 * Nothing runs for touch screens or when the system asks for reduced motion.
 */
export function PointerFx() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (still.matches || !fine.matches) return;
    const root = document.documentElement;
    root.dataset.pointerFx = "on";
    let frame = 0;
    let last: PointerEvent | null = null;
    let tilted: HTMLElement | null = null;
    let pulled: HTMLElement | null = null;

    const reset = (el: HTMLElement | null, what: "tilt" | "magnet") => {
      if (!el) return;
      if (what === "tilt") {
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
      } else el.style.translate = "";
    };

    const apply = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      root.style.setProperty("--px", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      root.style.setProperty("--py", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      const target = e.target instanceof Element ? e.target : null;

      const spot = target?.closest<HTMLElement>("[data-spot]");
      if (spot) {
        const r = spot.getBoundingClientRect();
        spot.style.setProperty("--mx", `${e.clientX - r.left}px`);
        spot.style.setProperty("--my", `${e.clientY - r.top}px`);
      }

      const tilt = target?.closest<HTMLElement>("[data-tilt]") ?? null;
      if (tilt !== tilted) reset(tilted, "tilt");
      tilted = tilt;
      if (tilt) {
        const r = tilt.getBoundingClientRect();
        const max = Number(tilt.dataset.tilt) || 6;
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        tilt.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`);
        tilt.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
      }

      const magnet = target?.closest<HTMLElement>("[data-magnet]") ?? null;
      if (magnet !== pulled) reset(pulled, "magnet");
      pulled = magnet;
      if (magnet) {
        const r = magnet.getBoundingClientRect();
        const k = Number(magnet.dataset.magnet) || 0.25;
        magnet.style.translate = `${((e.clientX - r.left - r.width / 2) * k).toFixed(1)}px ${((e.clientY - r.top - r.height / 2) * k).toFixed(1)}px`;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      reset(tilted, "tilt");
      reset(pulled, "magnet");
      tilted = pulled = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      onLeave();
      delete root.dataset.pointerFx;
    };
  }, []);
  return null;
}
