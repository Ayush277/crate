"use client";

import type { FileRecord } from "@crate/file-core";
import { useEffect, useRef } from "react";
import { domMatches, revealRange, showSpot } from "@/lib/find";
import { spotPatterns, useSpot, type Spot } from "@/lib/spot";

/**
 * Shows a place in the open file by marking its words, for every viewer that puts its text on the page:
 * PDFs, Word files, notes, text and code. Sheets, slides and recordings show their own.
 */
export function SpotLight({ file, within = 'section[aria-label="Preview"]' }: { file: FileRecord; /** Where the file is shown. */ within?: string }) {
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  useSpot(file.id, true, (s: Spot) => {
    if (s.cell || s.at !== undefined) return false;
    if (!s.page && !s.text) return true;
    stop.current();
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
      showSpot(null);
    };
    return true;
  });
  return null;
}
