"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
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
}

/**
 * A radio group drawn as a segmented control (WAI-ARIA radio group pattern):
 * one tab stop, arrow keys / Home / End move and select, wrapping at the ends.
 */
export function Segmented<T extends string>({ value, onValueChange, options, label, className }: SegmentedProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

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
    <div role="radiogroup" aria-label={label} className={cx("inline-flex rounded-sm bg-sunken p-0.5 shadow-0", className)}>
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
              "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-3 text-sm outline-none",
              "transition-colors duration-[var(--motion-fast)] focus-visible:shadow-focus",
              checked ? "bg-surface text-ink shadow-1" : "text-ink-2 hover:text-ink",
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
