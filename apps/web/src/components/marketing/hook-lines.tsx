"use client";

import { cx } from "@crate/ui";
import { useEffect, useRef, useState } from "react";

/** A problem people have with files, and what Crate does about it. The first is the headline itself; none is longer than it, so nothing moves when they change. */
const HOOKS = [
  ["Nobody reads all 40 pages.", "Crate does."],
  ["Ten files in ten apps?", "Open in one go."],
  ["Where did I read that?", "Search them all."],
  ["Is it in a photo of a bill?", "Crate reads it."],
  ["Can't open this file?", "Drop it here."],
  ["What changed in version 2?", "Crate shows you."],
  ["Excel, Word, PDF, slides?", "One tab each."],
] as const;
const EVERY_MS = 3800;

const words = (line: string) =>
  line.split(" ").map((w, i) => (
    <span key={i} className="hook-word" style={{ animationDelay: `${220 + i * 45}ms` }}>
      {w}{" "}
    </span>
  ));

/**
 * The headline on the first screen. It says one thing to search engines and screen readers, and to
 * everyone else goes through seven, one at a time. It waits while the page is hidden or the pointer is on
 * it, can be stopped from the keyboard, and stays still for anyone who asked for less motion.
 */
export function HookLines() {
  const [n, setN] = useState(0);
  const [stopped, setStopped] = useState(false);
  const still = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (stopped || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let seen = true;
    const io = new IntersectionObserver(([e]) => (seen = !!e?.isIntersecting));
    if (box.current) io.observe(box.current);
    const id = setInterval(() => {
      if (seen && !still.current && !document.hidden) setN((i) => i + 1);
    }, EVERY_MS);
    return () => {
      clearInterval(id);
      io.disconnect();
    };
  }, [stopped]);

  const at = n % HOOKS.length;
  const line = (i: number, moving = false) => (
    <>
      <span className="block text-balance">{moving ? words(HOOKS[i]![0]) : HOOKS[i]![0]}</span>
      <span className="site-ink block text-balance">{HOOKS[i]![1]}</span>
    </>
  );
  return (
    <div
      ref={box}
      className="relative mx-auto mt-6 max-w-[14ch] text-[clamp(42px,6vw,80px)] font-medium leading-[1] tracking-[-0.055em] text-white md:max-w-none"
      onPointerEnter={(e) => (still.current = e.pointerType === "mouse")}
      onPointerLeave={() => (still.current = false)}
    >
      <h1 className={cx("transition-opacity duration-200", n > 0 && "opacity-0")}>{line(0)}</h1>
      {n > 1 ? (
        <div key={`out${n}`} aria-hidden className="hook-out absolute inset-x-0 top-0">
          {line((n - 1) % HOOKS.length)}
        </div>
      ) : null}
      {n ? (
        <div key={n} aria-hidden data-hook={at} className="hook-line absolute inset-x-0 top-0">
          {line(at, true)}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setStopped(!stopped)}
        className="sr-only rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold leading-none tracking-normal text-[#0A0A0A] outline-none focus:not-sr-only focus:absolute focus:left-1/2 focus:top-full focus:z-10 focus:-translate-x-1/2"
      >
        {stopped ? "Let the headline change" : "Stop the headline from changing"}
      </button>
    </div>
  );
}
