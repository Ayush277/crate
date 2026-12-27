"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { touching, type Box } from "@/lib/library/select";

/** Marks the part of a page a box can be drawn from: the page that scrolls, not only the files in it. */
export const lassoArea = { "data-lasso-area": "" };

/** Things that use a press or a drag themselves. */
const OWN = 'a, button, input, select, textarea, label, summary, iframe, h1, h2, h3, p, [contenteditable="true"], [draggable="true"], [role="button"], [role="separator"], [role="slider"], [role="menu"], [role="dialog"], [role="columnheader"]';

/**
 * Whether dragging from here picks up the file, rather than drawing a box. Cards are picked up from
 * anywhere. A row is as wide as the page, so only its icon and name are, unless it's already selected.
 */
export function picksUp(target: EventTarget | null): boolean {
  const row = target instanceof Element ? target.closest("[data-item-id]") : null;
  if (!row) return false;
  return row.getAttribute("data-ui") === "card" || row.getAttribute("aria-selected") === "true" || !!(target as Element).closest("[data-grab]");
}

interface Lasso {
  selected: ReadonlySet<string>;
  onSelect: (ids: Set<string>) => void;
  /** The button was let go, with what the box touched. */
  onDone: (ids: string[]) => void;
}

/**
 * Press on an empty spot and drag: a box follows the pointer and selects every file it touches, as on
 * a desktop. With Shift, ⌘ or Ctrl it adds to what's selected. Near the top or bottom the page scrolls
 * along, and Escape puts the selection back. With a mouse or pen only: a finger scrolls.
 */
export function useLasso(list: RefObject<HTMLElement | null>, lasso: Lasso) {
  const now = useRef(lasso);
  useLayoutEffect(() => {
    now.current = lasso;
  });

  useEffect(() => {
    const area = list.current?.closest<HTMLElement>("[data-lasso-area]");
    if (!area) return;
    let stop: (() => void) | null = null;

    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      if (e.button !== 0 || e.pointerType === "touch" || target.closest(OWN) || picksUp(target)) return;
      const view = area.getBoundingClientRect();
      // Not the scrollbar.
      if (e.clientX > view.left + area.clientLeft + area.clientWidth || e.clientY > view.top + area.clientTop + area.clientHeight) return;
      stop?.();

      const before = new Set(now.current.selected);
      const keep = e.shiftKey || e.metaKey || e.ctrlKey ? before : new Set<string>();
      const from = { x: e.clientX + area.scrollLeft, y: e.clientY + area.scrollTop };
      const at = { x: e.clientX, y: e.clientY };
      let boxes: [string, Box][] = [];
      let hits: string[] = [];
      let drawn: HTMLElement | null = null;
      let frame = 0;

      const draw = () => {
        const x = at.x + area.scrollLeft;
        const y = at.y + area.scrollTop;
        const box: Box = { left: Math.min(from.x, x), right: Math.max(from.x, x), top: Math.min(from.y, y), bottom: Math.max(from.y, y) };
        const left = Math.max(view.left, box.left - area.scrollLeft);
        const top = Math.max(view.top, box.top - area.scrollTop);
        drawn!.style.transform = `translate(${left}px, ${top}px)`;
        drawn!.style.width = `${Math.max(0, Math.min(view.right, box.right - area.scrollLeft) - left)}px`;
        drawn!.style.height = `${Math.max(0, Math.min(view.bottom, box.bottom - area.scrollTop) - top)}px`;
        const next = touching(box, boxes);
        if (next.length === hits.length && next.every((id, i) => id === hits[i])) return;
        hits = next;
        drawn!.dataset.count = hits.length ? String(hits.length) : "";
        now.current.onSelect(new Set([...keep, ...hits]));
      };
      const roll = () => {
        const over = at.y < view.top + 36 ? at.y - view.top - 36 : at.y > view.bottom - 36 ? at.y - view.bottom + 36 : 0;
        if (over) area.scrollTop += Math.max(-22, Math.min(22, over / 3));
        draw();
        frame = requestAnimationFrame(roll);
      };
      const begin = () => {
        boxes = [...(list.current?.querySelectorAll<HTMLElement>("[data-item-id]") ?? [])].map((row) => {
          const r = row.getBoundingClientRect();
          return [row.dataset.itemId!, { left: r.left + area.scrollLeft, right: r.right + area.scrollLeft, top: r.top + area.scrollTop, bottom: r.bottom + area.scrollTop }];
        });
        drawn = document.createElement("div");
        drawn.className = "crate-lasso";
        drawn.setAttribute("aria-hidden", "true");
        document.body.append(drawn);
        document.documentElement.dataset.lasso = "";
        // Keeps names and hover colours quiet under the box. The button may already be up again.
        try {
          area.setPointerCapture(e.pointerId);
        } catch {
          /* The box follows the window's own events anyway. */
        }
        if (!keep.size && before.size) now.current.onSelect(new Set());
        frame = requestAnimationFrame(roll);
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        at.x = ev.clientX;
        at.y = ev.clientY;
        if (!drawn) {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
          begin();
        }
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
      };
      const end = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", end);
        window.removeEventListener("blur", end);
        window.removeEventListener("keydown", onKey, true);
        delete document.documentElement.dataset.lasso;
        drawn?.remove();
        drawn = null;
        stop = null;
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        if (!drawn) return end();
        draw();
        // Letting go isn't also a click on the page, which would let go of the selection.
        const eat = (c: Event) => {
          c.preventDefault();
          c.stopPropagation();
        };
        window.addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", eat, true), 0);
        end();
        now.current.onDone(hits);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !drawn) return;
        ev.preventDefault();
        ev.stopPropagation();
        end();
        now.current.onSelect(before);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", end);
      window.addEventListener("blur", end);
      window.addEventListener("keydown", onKey, true);
      stop = end;
    };

    area.addEventListener("pointerdown", onDown);
    return () => {
      area.removeEventListener("pointerdown", onDown);
      stop?.();
    };
  }, [list]);
}
