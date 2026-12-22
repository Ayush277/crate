/**
 * Where you stopped in each file, kept in this browser only: the page (PDF) or the block (text) at
 * the top of the view, and how far through the file that is. Used to reopen a file at the same place
 * and to show progress on Home.
 */

export const PLACES_KEY = "crate.reading.v1";
const LIMIT = 300;

export interface Place {
  /** The item (page or block) at the top of the view, from 0, and how far into it (0 to 1). */
  i: number;
  o: number;
  /** How many items there were. */
  n: number;
  /** How far through the file, 0 to 1. */
  p: number;
  /** Items are PDF pages. */
  pages?: true;
  /** When it was saved. */
  t: number;
}

const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export function parsePlaces(raw: string | null): Record<string, Place> {
  try {
    const all = JSON.parse(raw ?? "{}") as unknown;
    if (!all || typeof all !== "object" || Array.isArray(all)) return {};
    return Object.fromEntries(
      Object.entries(all as Record<string, Partial<Place>>).filter(([, v]) => !!v && num(v.i, 0, 1e7) && num(v.o, 0, 1) && num(v.n, 1, 1e7) && num(v.p, 0, 1) && num(v.t, 0, 1e15)),
    ) as Record<string, Place>;
  } catch {
    return {};
  }
}

export function readPlaces(): Record<string, Place> {
  try {
    return parsePlaces(localStorage.getItem(PLACES_KEY));
  } catch {
    return {};
  }
}

/** Keeps the newest places only, so the list never grows without end. */
export function withPlace(all: Record<string, Place>, id: string, place: Place): Record<string, Place> {
  const next = { ...all, [id]: place };
  const ids = Object.keys(next);
  if (ids.length <= LIMIT) return next;
  return Object.fromEntries(
    Object.entries(next)
      .sort((a, b) => b[1].t - a[1].t)
      .slice(0, LIMIT),
  );
}

export function savePlace(id: string, place: Place): void {
  try {
    localStorage.setItem(PLACES_KEY, JSON.stringify(withPlace(readPlaces(), id, place)));
  } catch {
    /* Storage blocked: the file simply opens at the top next time. */
  }
}

/** Worth going back to: past the start, and not already finished. */
export const unfinished = (p: Place) => p.p < 0.98 && (p.pages ? p.i > 0 : p.i > 0 || p.o > 0.5);

/** Where a file reopens: anywhere past its start, the last page included. */
export const worthReturning = (p: Place) => p.i > 0 || (!p.pages && p.o > 0.5);

/** "Page 12 of 40", or "35% read" for text. */
export function placeLabel(p: Place): string {
  if (p.p >= 0.98) return "Finished";
  return p.pages ? `Page ${p.i + 1} of ${p.n}` : `${Math.round(p.p * 100)}% read`;
}

/** Minutes left at 220 words a minute, or null when there's little to say. */
export function minutesLeft(words: number, progress: number): number | null {
  const m = Math.ceil((words * (1 - progress)) / 220);
  return words < 200 || progress >= 0.98 ? null : Math.max(1, m);
}

/** Splits text into sentences as [start, end) offsets; very long ones are cut at a comma or a space, because browsers stop speaking them part way. */
export function sentences(text: string, max = 280): [number, number][] {
  const out: [number, number][] = [];
  const push = (from: number, to: number) => {
    while (from < to && /\s/.test(text[from]!)) from++;
    while (to > from && /\s/.test(text[to - 1]!)) to--;
    if (to > from && /[\p{L}\p{N}]/u.test(text.slice(from, to))) out.push([from, to]);
  };
  const cut = (from: number, to: number) => {
    while (to - from > max) {
      const part = text.slice(from, from + max);
      const at = Math.max(part.lastIndexOf(", "), part.lastIndexOf("; "), part.lastIndexOf(": "));
      const end = from + (at > max / 3 ? at + 1 : part.lastIndexOf(" ") > max / 3 ? part.lastIndexOf(" ") : max);
      push(from, end);
      from = end;
    }
    push(from, to);
  };
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    for (const s of new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text)) cut(s.index, s.index + s.segment.length);
  } else {
    for (const m of text.matchAll(/[^.!?।]+[.!?।]*\s*/g)) cut(m.index, m.index + m[0].length);
  }
  return out;
}

/** The language to read text in, when its script gives it away; otherwise null. */
export function scriptLang(text: string): string | null {
  const s = text.slice(0, 2000);
  const count = (re: RegExp) => (s.match(re) ?? []).length;
  const letters = count(/\p{L}/gu);
  if (!letters) return null;
  if (count(/\p{Script=Devanagari}/gu) / letters > 0.4) return "hi";
  if (count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) / letters > 0.1) return "ja";
  if (count(/\p{Script=Han}/gu) / letters > 0.4) return "zh";
  if (count(/\p{Script=Arabic}/gu) / letters > 0.4) return "ar";
  if (count(/\p{Script=Cyrillic}/gu) / letters > 0.4) return "ru";
  return null;
}
