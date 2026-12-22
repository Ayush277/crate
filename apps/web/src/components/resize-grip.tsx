"use client";

import { cx } from "@crate/ui";
import { useCallback, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

export interface BoxSize {
  /** Columns of the grid it's in. Left out where only the height can change. */
  w?: number | undefined;
  /** Height in pixels; left out, the box is as tall as what's in it. */
  h?: number | undefined;
}

export const MIN_H = 120;
export const MAX_H = 1600;

/**
 * Resizing a box by its corner: drag, or focus the corner and use the arrow keys (Shift for bigger
 * steps); double-click puts back the size it had. `size` is what to draw, live while dragging.
 */
export function useBoxSize({ box, saved, cols, minW = 2, maxW, normalW, onSave }: { box: RefObject<HTMLElement | null>; saved: BoxSize; /** Columns in the grid; leave out for height only. */ cols?: number; minW?: number; maxW?: number; normalW?: number; onSave: (s: BoxSize) => void }) {
  const [live, setLive] = useState<BoxSize | null>(null);
  const from = useRef<{ x: number; y: number; w: number; h: number; unit: number } | null>(null);
  const now = useRef<BoxSize>(saved);
  const size = live ?? saved;
  const clampW = (w: number) => Math.min(maxW ?? cols ?? w, Math.max(minW, Math.round(w)));
  const clampH = (h: number) => Math.min(MAX_H, Math.max(MIN_H, Math.round(h)));

  const down = (e: PointerEvent<HTMLElement>) => {
    const el = box.current;
    const parent = el?.parentElement;
    if (e.button !== 0 || !el || !parent) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    // One column on narrow screens: only the height changes there.
    const wide = cols && getComputedStyle(parent).gridTemplateColumns.split(" ").length >= cols;
    from.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, unit: wide ? parent.clientWidth / cols : 0 };
    now.current = saved;
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const f = from.current;
    if (!f) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    const next: BoxSize = { ...saved };
    if (f.unit && Math.abs(dx) > 6) next.w = clampW((f.w + dx) / f.unit);
    if (Math.abs(dy) > 6) next.h = clampH(f.h + dy);
    now.current = next;
    setLive(next);
  };
  const up = () => {
    if (!from.current) return;
    from.current = null;
    if (live) onSave(now.current);
    setLive(null);
  };
  const cancel = () => {
    from.current = null;
    setLive(null);
  };
  const key = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? 80 : 20;
    const h = saved.h ?? box.current?.offsetHeight ?? MIN_H;
    const w = saved.w ?? normalW ?? minW;
    const next: BoxSize | null =
      e.key === "ArrowDown" ? { ...saved, h: clampH(h + step) } : e.key === "ArrowUp" ? { ...saved, h: clampH(h - step) } : cols && e.key === "ArrowRight" ? { ...saved, w: clampW(w + 1) } : cols && e.key === "ArrowLeft" ? { ...saved, w: clampW(w - 1) } : null;
    if (!next) return;
    e.preventDefault();
    onSave(next);
  };
  return { size, resizing: live !== null, grip: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: cancel, onKeyDown: key, onDoubleClick: () => onSave({}) } };
}

const KEY = "crate.boxSizes.v1";
const EVENT = "crate:box-sizes";
const readAll = (): Record<string, BoxSize> => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return all && typeof all === "object" ? (all as Record<string, BoxSize>) : {};
  } catch {
    return {};
  }
};
const watch = (f: () => void) => {
  window.addEventListener(EVENT, f);
  return () => window.removeEventListener(EVENT, f);
};

/** A box's size kept in this browser, for boxes that aren't part of a file. */
export function useSavedSize(id: string): [BoxSize, (s: BoxSize) => void] {
  const raw = useSyncExternalStore(watch, () => JSON.stringify(readAll()[id] ?? {}), () => "{}");
  const v = JSON.parse(raw) as BoxSize;
  const size: BoxSize = { w: typeof v.w === "number" ? v.w : undefined, h: typeof v.h === "number" ? Math.min(MAX_H, Math.max(MIN_H, v.h)) : undefined };
  const save = useCallback(
    (s: BoxSize) => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [id]: s }));
      } catch {
        /* storage blocked: the size simply isn't kept */
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [id],
  );
  return [size, save];
}

export function ResizeGrip({ label, bothWays, grip, className }: { label: string; bothWays?: boolean; grip: ReturnType<typeof useBoxSize>["grip"]; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title="Drag to resize. Double-click for the normal size."
      {...grip}
      className={cx("absolute bottom-0 right-0 z-[2] grid size-6 touch-none place-items-end p-1 text-ink-3 outline-none hover:text-ink focus-visible:text-accent focus-visible:shadow-focus", bothWays ? "cursor-nwse-resize" : "cursor-ns-resize", className)}
    >
      <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden>
        <path d="M9 1 1 9M9 5 5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </button>
  );
}
