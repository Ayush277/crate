"use client";

import type { FileRecord } from "@crate/file-core";
import { useEffect, useRef } from "react";
import { domMatches, revealRange, showSpot } from "@/lib/find";
import { spotPatterns, useSpot, type Spot } from "@/lib/spot";

/** Marks places on a picture, drawn over it in the same turn and size it is shown in. Returns what removes them. */
function markPicture(on: HTMLElement, boxes: NonNullable<Spot["boxes"]>): () => void {
  const sheet = document.createElement("div");
  sheet.setAttribute("aria-hidden", "true");
  sheet.className = "crate-marks";
  const parent = on instanceof HTMLImageElement ? on.parentElement! : on;
  const place = () => {
    if (!(on instanceof HTMLImageElement)) return;
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    Object.assign(sheet.style, { inset: "auto", left: `${on.offsetLeft}px`, top: `${on.offsetTop}px`, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: on.style.transform });
  };
  for (const [x, y, w, h] of boxes) {
    const m = document.createElement("span");
    Object.assign(m.style, { left: `${x / 100 - 0.3}%`, top: `${y / 100 - 0.2}%`, width: `${w / 100 + 0.6}%`, height: `${h / 100 + 0.4}%` });
    sheet.append(m);
  }
  parent.append(sheet);
  place();
  const watch = new ResizeObserver(place);
  watch.observe(on);
  const turned = new MutationObserver(place);
  if (on instanceof HTMLImageElement) turned.observe(on, { attributes: true, attributeFilter: ["style"] });
  sheet.firstElementChild?.scrollIntoView({ block: "center", inline: "nearest" });
  return () => {
    watch.disconnect();
    turned.disconnect();
    sheet.remove();
  };
}

/**
 * Shows a place in the open file by marking its words, for every viewer that puts its text on the page:
 * PDFs, Word files, notes, text and code. Sheets, slides and recordings show their own.
 */
export function SpotLight({ file, within = 'section[aria-label="Preview"]' }: { file: FileRecord; /** Where the file is shown. */ within?: string }) {
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  useSpot(file.id, true, (s: Spot) => {
    if (s.cell || s.at !== undefined) return false;
    if (!s.page && !s.text && !s.boxes) return true;
    stop.current();
    let unmark: () => void = () => undefined;
    let went = false;
    let tries = 0;
    let clear = 0;
    const patterns = s.text ? spotPatterns(s.text) : [];
    const look = window.setInterval(() => {
      const root = document.querySelector<HTMLElement>(within);
      const page = s.page ? root?.querySelector<HTMLElement>(`[data-page="${s.page}"]`) : null;
      if (page && !went) {
        went = true;
        page.scrollIntoView({ block: "start" });
      }
      if (s.boxes) {
        const on = page ?? (s.page && s.page > 1 ? null : root?.querySelector<HTMLImageElement>(".crate-checker img"));
        if (on && (!(on instanceof HTMLImageElement) || on.offsetHeight > 0)) {
          unmark = markPicture(on, s.boxes);
          clear = window.setTimeout(() => unmark(), 20_000);
          window.clearInterval(look);
        } else if (++tries > 80) window.clearInterval(look);
        return;
      }
      const where = s.page && root?.querySelector("[data-page]") ? root.querySelector<HTMLElement>(`[data-text-layer="${s.page}"]`) : root;
      const found = where ? patterns.map((p) => domMatches(where, new RegExp(p.source, "giu"), { joinBlocks: true })[0]).find(Boolean) : undefined;
      if (found) {
        showSpot(found);
        revealRange(found);
        clear = window.setTimeout(() => showSpot(null), 9000);
      }
      if (found || ++tries > 50 || (went && !patterns.length)) window.clearInterval(look);
    }, 120);
    stop.current = () => {
      window.clearInterval(look);
      window.clearTimeout(clear);
      unmark();
      showSpot(null);
    };
    return true;
  });
  return null;
}
