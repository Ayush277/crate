"use client";

import { useEffect, useRef } from "react";

/**
 * An exact place in a file: a page and the words on it, a cell, a slide, or a second of a recording.
 * Everything AI says points at one, and pressing it opens the file right there (spot-light.tsx and the
 * viewers do the showing).
 */
export interface Spot {
  /** Page of a PDF, or slide number, from 1. */
  page?: number;
  /** The words to mark. */
  text?: string;
  sheet?: string;
  /** It has only this one sheet, so its name isn't worth saying. */
  only?: true;
  /** A cell or a block of them: B7, or B2:B9. */
  cell?: string;
  /** Seconds into a recording. */
  at?: number;
  /** Places on a scan or photo, which has no words of its own to mark: x, y, w, h in ten-thousandths of it. */
  boxes?: [number, number, number, number][];
}

type Show = (s: Spot) => boolean;
const waiting = new Map<string, Spot>();
const showing = new Map<string, Set<Show>>();

const offer = (id: string, s: Spot): boolean => [...(showing.get(id) ?? [])].reverse().some((f) => f(s));

/** Shows it in the file if it's open; otherwise the file's viewer shows it when it opens. */
export function askSpot(id: string, s: Spot): void {
  if (!offer(id, s)) waiting.set(id, s);
}

/** A viewer that can show places itself. It returns false for the kinds it can't. */
export function useSpot(id: string, ready: boolean, show: Show): void {
  const latest = useRef(show);
  useEffect(() => {
    latest.current = show;
  });
  useEffect(() => {
    if (!ready) return;
    const f: Show = (s) => latest.current(s);
    const set = showing.get(id) ?? new Set();
    showing.set(id, set.add(f));
    // A moment for the page to be laid out first.
    const t = window.setTimeout(() => {
      const s = waiting.get(id);
      if (s && f(s)) waiting.delete(id);
    }, 60);
    return () => {
      window.clearTimeout(t);
      set.delete(f);
    };
  }, [id, ready]);
}

/** A, B, …, Z, AA, AB… */
export function columnName(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** "0-based row and column" from B7, or the first cell of B2:B9. */
export function cellAt(cell: string): { r: number; c: number; r2: number; c2: number } | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?$/i.exec(cell.trim());
  if (!m) return null;
  const col = (l: string) => [...l.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const r = Number(m[2]) - 1;
  const c = col(m[1]!);
  if (r < 0) return null;
  return { r, c, r2: m[4] ? Number(m[4]) - 1 : r, c2: m[3] ? col(m[3]) : c };
}

export function spotLabel(s: Spot, kind?: "slide"): string {
  if (s.cell) return s.sheet && !s.only ? `${s.sheet} · ${s.cell}` : s.cell;
  if (s.at !== undefined) return `${Math.floor(s.at / 60)}:${String(Math.floor(s.at % 60)).padStart(2, "0")}`;
  if (s.page) return `${kind === "slide" ? "Slide" : "Page"} ${s.page}`;
  return "";
}

/** The words of a place as a pattern that ignores how the page broke its lines, longest first. */
export function spotPatterns(text: string): RegExp[] {
  const words = text.trim().split(/\s+/).slice(0, 40);
  const lengths = [words.length, 14, 8, 5].filter((n, i, all) => n <= words.length && all.indexOf(n) === i);
  return lengths.map((n) => new RegExp(words.slice(0, n).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "iu"));
}
