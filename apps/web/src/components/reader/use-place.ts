"use client";

import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { takeJumped } from "@/lib/places";
import { placeLabel, readPlaces, savePlace, worthReturning, type Place } from "@/lib/reading";

/** What a viewer's scrolling box holds: PDF pages, text for reading, or a document that can also be typed in. */
export type ScrollKind = "pdf" | "text" | "doc";

export const kindOf = (el: HTMLElement): ScrollKind => (el.dataset.readerScroll as ScrollKind | undefined) ?? "text";

/** The pages or blocks a file is made of, in order. */
export function itemsOf(scroller: HTMLElement): ArrayLike<Element> {
  if (kindOf(scroller) === "pdf") return scroller.querySelectorAll("[data-page]");
  return (scroller.querySelector("[data-reader-text], .crate-md") ?? scroller).children;
}

/** Where in the view the reading place is taken from: a little down for pages, the top edge for text. */
const lineOf = (scroller: HTMLElement) => (kindOf(scroller) === "pdf" ? 0.4 : 0.02);

export function measure(scroller: HTMLElement): Place | null {
  const items = itemsOf(scroller);
  if (!items.length || !scroller.clientHeight) return null;
  const line = scroller.getBoundingClientRect().top + scroller.clientHeight * lineOf(scroller);
  // The first item that ends below the line; items run down the page, so a binary search finds it.
  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid]!.getBoundingClientRect().bottom > line) hi = mid;
    else lo = mid + 1;
  }
  const r = items[lo]!.getBoundingClientRect();
  const pages = kindOf(scroller) === "pdf";
  const room = scroller.scrollHeight - scroller.clientHeight;
  const end = room <= 2 || scroller.scrollTop >= room - 4;
  return {
    i: lo,
    o: r.height ? Math.min(1, Math.max(0, (line - r.top) / r.height)) : 0,
    n: items.length,
    p: end ? 1 : pages ? Math.min(0.97, (lo + 1) / items.length) : Math.min(0.97, scroller.scrollTop / room),
    ...(pages ? { pages: true as const } : {}),
    t: Date.now(),
  };
}

function restore(scroller: HTMLElement, place: Place) {
  const items = itemsOf(scroller);
  const el = items[Math.min(place.i, items.length - 1)];
  if (!el) return;
  const r = el.getBoundingClientRect();
  const line = scroller.getBoundingClientRect().top + scroller.clientHeight * lineOf(scroller);
  const by = r.top + place.o * r.height - line;
  if (Math.abs(by) > 1) scroller.scrollTop += by;
}

/** Follows the open viewer's scrolling box, which appears once the file has loaded and changes with the view. */
export function useScroller(host: RefObject<HTMLElement | null>): HTMLElement | null {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let frame = 0;
    const look = () => {
      frame = 0;
      // A file shown inside this one, as a card's proof, keeps no place of its own.
      setScroller([...el.querySelectorAll<HTMLElement>("[data-reader-scroll]")].find((x) => !x.closest("[data-glance]")) ?? null);
    };
    const obs = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(look);
    });
    obs.observe(el, { childList: true, subtree: true });
    look();
    return () => {
      obs.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [host]);
  return scroller;
}

/** Files already reopened at their place in this visit, so the note about it shows once. */
const told = new Set<string>();

/**
 * Keeps your place in a file: remembers it as you scroll, returns to it when the file is opened
 * again, and holds it when the view changes size (zoom, full screen, text settings).
 */
export function usePlace(fileId: string, scroller: HTMLElement | null, look: string): Place | null {
  const [now, setNow] = useState<Place | null>(null);
  const last = useRef<Place | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!scroller) return;
    const saved = takeJumped(fileId) ? undefined : readPlaces()[fileId];
    const back = saved && worthReturning(saved) ? saved : null;
    last.current = back;
    // While a file is still laying itself out, keep returning to the place, until the person moves.
    let holdUntil = back ? performance.now() + 2500 : 0;
    let frame = 0;
    let saving = 0;
    let dirty = false;

    const record = () => {
      frame = 0;
      const m = measure(scroller);
      if (!m || performance.now() < holdUntil) return;
      last.current = m;
      dirty = true;
      setNow((p) => (p && p.i === m.i && p.n === m.n && Math.round(p.p * 200) === Math.round(m.p * 200) ? p : m));
      if (!saving) saving = window.setTimeout(save, 500);
    };
    const save = () => {
      window.clearTimeout(saving);
      saving = 0;
      if (dirty && last.current) savePlace(fileId, last.current);
      dirty = false;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(record);
    };
    const moved = () => {
      holdUntil = 0;
    };
    const shape = () => `${scroller.clientWidth}x${scroller.clientHeight}|${kindOf(scroller) === "pdf" ? ((itemsOf(scroller)[0] as HTMLElement | undefined)?.style.width ?? "") : ""}`;
    let was = shape();
    const ro = new ResizeObserver(() => {
      const is = shape();
      const changed = is !== was;
      was = is;
      // A pinch keeps the point under the fingers itself (see the PDF viewer).
      const pinched = performance.now() - Number(scroller.dataset.zoomedAt ?? -1e9) < 300;
      if (last.current && !pinched && (changed || performance.now() < holdUntil)) restore(scroller, last.current);
      else if (!last.current || pinched) onScroll();
    });
    ro.observe(scroller);
    if (scroller.firstElementChild) ro.observe(scroller.firstElementChild);

    if (back) {
      restore(scroller, back);
      setNow(back); // eslint-disable-line react-hooks/set-state-in-effect -- the saved place, read when the file appears
      if (!told.has(fileId)) {
        told.add(fileId);
        toast.show({
          message: back.pages ? `Back to page ${back.i + 1} of ${back.n}, where you stopped.` : back.p >= 0.98 ? "Back to where you stopped." : `Back to where you stopped (${placeLabel(back)}).`,
          action: {
            label: "Start from the top",
            onClick: () => {
              moved();
              scroller.scrollTo({ top: 0 });
            },
          },
        });
      }
    } else {
      told.add(fileId);
      onScroll();
    }

    const acts = ["wheel", "pointerdown", "keydown", "touchstart"] as const;
    for (const a of acts) window.addEventListener(a, moved, { passive: true });
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      save();
      cancelAnimationFrame(frame);
      ro.disconnect();
      for (const a of acts) window.removeEventListener(a, moved);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", save);
    };
  }, [scroller, fileId, toast]);

  // Changing how the text looks moves everything: go back to the same line.
  useEffect(() => {
    if (scroller && last.current) restore(scroller, last.current);
  }, [scroller, look]);

  return scroller ? now : null;
}

/** Goes to a page or block, gliding when it's close. */
export function useGoTo(scroller: HTMLElement | null) {
  return useCallback(
    (i: number) => {
      if (!scroller) return;
      const items = itemsOf(scroller);
      const el = items[Math.max(0, Math.min(items.length - 1, i))];
      if (!el) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const by = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 16;
      scroller.scrollBy({ top: by, behavior: calm || Math.abs(by) > scroller.clientHeight * 2.5 ? "instant" : "smooth" });
    },
    [scroller],
  );
}
