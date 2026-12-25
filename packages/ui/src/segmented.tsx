"use client";

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx.ts";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface SegmentedProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  /** Accessible name for the group. */
  label: string;
  className?: string;
  /** "accent" fills the chosen option with the accent colour, for a page's main switch. */
  tone?: "plain" | "accent";
}

/**
 * A radio group drawn as a segmented control (WAI-ARIA radio group pattern):
 * a thumb slides to the choice; one tab stop, arrow keys / Home / End move and select, wrapping at the ends.
 */
export function Segmented<T extends string>({ value, onValueChange, options, label, className, tone = "plain" }: SegmentedProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  // The thumb is placed from the button's real box, and again when fonts or translations change its width.
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = refs.current[current];
    const t = thumb.current;
    if (!el || !t) return;
    const place = () => {
      t.style.width = `${el.offsetWidth}px`;
      t.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    for (const b of refs.current) if (b) ro.observe(b);
    return () => ro.disconnect();
  }, [current, options.length]);

  const select = (i: number) => {
    const n = options.length;
    const idx = ((i % n) + n) % n;
    onValueChange(options[idx]!.value);
    refs.current[idx]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const map: Record<string, number> = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: options.length - 1 };
    const target = map[e.key];
    if (target === undefined) return;
    e.preventDefault();
    select(target);
  };

  return (
    <div role="radiogroup" aria-label={label} data-ui="segmented" className={cx("relative inline-flex rounded-md bg-sunken p-0.5 shadow-0", className)}>
      <span
        ref={thumb}
        aria-hidden
        data-ui="thumb"
        className={cx("absolute bottom-0.5 left-0 top-0.5 rounded-sm shadow-1 transition-[transform,width] duration-200 ease-[cubic-bezier(.3,1.3,.5,1)] motion-reduce:transition-none", tone === "accent" ? "bg-accent" : "bg-surface")}
      />
      {options.map((o, i) => {
        const checked = i === current;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              "relative inline-flex h-7 items-center gap-1.5 rounded-sm px-3 text-sm outline-none",
              "transition-colors duration-[var(--motion-fast)] focus-visible:shadow-focus",
              checked ? (tone === "accent" ? "font-medium text-accent-ink" : "text-ink") : "text-ink-2 hover:text-ink",
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
