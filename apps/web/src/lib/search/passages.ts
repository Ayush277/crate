import { terms, type TextDoc } from "./text";

/**
 * Finds the exact lines that hold what someone typed, in every file at once, by plain matching over
 * text already read on this device (scans included). Nothing is asked of any AI.
 */

/** How a line looked in its file: a heading, a list item, a table row, or plain text. */
export type Look = "h" | "l" | "r" | "p";

export interface LineDoc extends TextDoc {
  /** One letter for each line of each page, when the file told us. */
  looks?: readonly string[] | undefined;
}

export interface FoundLine {
  /** Which line of the page this is, from 0. */
  at: number;
  text: string;
  look: Look;
  marks: [number, number][];
}

export interface Passage {
  page: number | null;
  /** The page's place in the stored text, from 0. */
  index: number;
  lines: FoundLine[];
  /** The best line, as a place in `lines`. */
  best: number;
  /** How many of the typed words are here. */
  words: number;
}

export interface DocFound {
  fileId: string;
  passages: Passage[];
  score: number;
}

export interface Found {
  docs: DocFound[];
  places: number;
  /** "all" when each file has every word; "most" when none does and these come closest. */
  match: "all" | "most";
  /** What was looked for, so a file's own page or cells can be marked the same way. */
  patterns: RegExp[];
}

const SMALL = new Set("the and for are was were with that this from what which who how when where why does did have has had into about your their there them they you can any all not but its our out per of to in on at by is it be as or an a my me we i do show find tell give get much many please file files document documents".split(" "));
const JOINED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const WORDS = /[\p{L}\p{M}\p{N}]+(?:[.,:/-]\p{N}+)*/gu;
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "returned" also finds "returns" and "return"; short words are left whole. */
function stem(w: string): string {
  for (const end of ["ing", "ies", "ed", "es", "s"]) if (w.length - end.length >= 4 && w.endsWith(end)) return w.slice(0, -end.length);
  return w;
}

/** The words to look for. Small ones ("when is the") are left out when there is anything better. */
export function searchWords(query: string): string[] {
  const all = [...new Set((query.toLowerCase().match(WORDS) ?? []).filter((w) => w.length > 1 || /\d/.test(w)))];
  const strong = all.filter((w) => !SMALL.has(w));
  return strong.length ? strong : all;
}

/** One pattern per word. `loose` also finds a word in the middle of another: voice in invoice. */
export function wordPatterns(words: readonly string[], loose = false): RegExp[] {
  return words.map((w) => {
    // 12000 finds 12,000 and the other way round.
    if (/^\d[\d,]*(?:\.\d+)?$/.test(w)) return new RegExp(`(?<![\\d.,])${[...w.replaceAll(",", "")].map(literal).join(",?")}${loose ? "" : "(?!\\d)"}`, "giu");
    if (loose || JOINED.test(w)) return new RegExp(literal(w), "giu");
    return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${literal(stem(w))}[\\p{L}\\p{M}\\p{N}]*`, "giu");
  });
}

/** Where the words are in a line, in order, with overlaps joined. */
export function marksIn(text: string, patterns: readonly RegExp[]): { marks: [number, number][]; words: number } {
  const hits: [number, number][] = [];
  let words = 0;
  for (const re of patterns) {
    re.lastIndex = 0;
    let any = false;
    for (let m = re.exec(text); m && hits.length < 200; m = re.exec(text)) {
      if (!m[0]) break;
      hits.push([m.index, m.index + m[0].length]);
      any = true;
    }
    if (any) words++;
  }
  hits.sort((a, b) => a[0] - b[0]);
  const marks: [number, number][] = [];
  for (const [s, e] of hits) {
    const last = marks[marks.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    // Words next to each other are marked as one stretch, the way a pen would.
    else if (last && /^[ \t,.:–-]{1,2}$/.test(text.slice(last[1], s))) last[1] = e;
    else marks.push([s, e]);
  }
  return { marks, words };
}

const LONG = 300;

/** A long paragraph cut to the part around its first mark, at word ends. `lead` is how much comes before the mark. */
export function around(line: FoundLine, width = LONG, lead = Math.floor(width / 3)): FoundLine {
  if (line.text.length <= width) return line;
  const first = line.marks[0] ?? [0, 0];
  let start = Math.max(0, first[0] - lead);
  let end = Math.min(line.text.length, start + width);
  start = Math.max(0, Math.min(start, end - width));
  if (start) start = Math.min(first[0], line.text.indexOf(" ", start) + 1 || start);
  if (end < line.text.length) end = Math.max(first[1], line.text.lastIndexOf(" ", end));
  const dots = start ? "… " : "";
  const text = dots + line.text.slice(start, end).trimEnd() + (end < line.text.length ? " …" : "");
  const move = dots.length - start;
  return { ...line, text, marks: line.marks.filter(([s, e]) => s >= start && e <= end).map(([s, e]) => [s + move, e + move]) };
}

function lookOf(text: string, given: string | undefined): Look {
  if (given === "h" || given === "l" || given === "r") return given;
  return text.includes("\t") ? "r" : "p";
}

/** The passages of one page: each matching line with a line either side, close ones joined together. */
function passagesOf(page: string, looks: string | undefined, index: number, many: boolean, patterns: RegExp[]): Passage[] {
  const raw = page.split("\n");
  const hit = raw.map((text) => (text.trim() ? marksIn(text, patterns) : { marks: [], words: 0 }));
  const out: Passage[] = [];
  let i = 0;
  while (i < raw.length) {
    if (!hit[i]!.words) {
      i++;
      continue;
    }
    // Rows stand on their own; running text keeps going while the next match is close by.
    const row = lookOf(raw[i]!, looks?.[i]) === "r";
    let last = i;
    if (!row) for (let j = i + 1; j < raw.length && j <= last + 2 && j - i < 5; j++) if (hit[j]!.words && lookOf(raw[j]!, looks?.[j]) !== "r") last = j;
    const near = (from: number, step: 1 | -1) => {
      for (let j = from + step; j >= 0 && j < raw.length && Math.abs(j - from) < 3; j += step) if (raw[j]!.trim()) return j;
      return from;
    };
    const wide = raw[i]!.length > 160;
    const from = row || wide ? i : near(i, -1);
    const to = row || wide ? last : near(last, 1);
    const lines: FoundLine[] = [];
    for (let j = from; j <= to; j++) if (raw[j]!.trim()) lines.push({ at: j, text: raw[j]!, look: lookOf(raw[j]!, looks?.[j]), marks: hit[j]!.marks });
    let best = 0;
    lines.forEach((l, k) => {
      if (hit[l.at]!.words > hit[lines[best]!.at]!.words || !lines[best]!.marks.length) best = l.marks.length ? k : best;
    });
    const seen = new Set<number>();
    patterns.forEach((re, k) => {
      for (const l of lines) {
        re.lastIndex = 0;
        if (re.test(l.text)) seen.add(k);
      }
    });
    out.push({ page: many ? index + 1 : null, index, lines, best, words: seen.size });
    i = last + 1;
  }
  return out;
}

const has = (pages: readonly string[], re: RegExp) =>
  pages.some((p) => {
    re.lastIndex = 0;
    return re.test(p);
  });

/** Words close together on one line are a better find than the same words far apart: up to 60. */
function closeness(p: Passage, need: number): number {
  const { marks, text } = p.lines[p.best]!;
  if (!marks.length || p.words < need) return 0;
  const span = marks[marks.length - 1]![1] - marks[0]![0];
  return need > 1 && marks.length < 2 && !/\s/.test(text.slice(...marks[0]!)) ? 0 : Math.max(10, 60 - Math.floor(span / 4));
}

/** The exact places in every file, best file first and, inside a file, best place first. */
export function findPassages(docs: Iterable<LineDoc>, query: string, perDoc = 60): Found {
  const words = searchWords(query);
  const nothing: Found = { docs: [], places: 0, match: "all", patterns: [] };
  if (!words.length) return nothing;
  const list = [...docs];
  const phrase = terms(query).length > 1 ? query.trim().toLowerCase().replace(/[?"“”]/g, "").replace(/\s+/g, " ") : "";

  const run = (patterns: RegExp[], need: number): DocFound[] =>
    list
      .flatMap((d): DocFound[] => {
        const there = patterns.filter((re) => has(d.pages, re));
        if (there.length < need) return [];
        const all = d.pages.flatMap((p, i) => (has([p], there.length === 1 ? there[0]! : new RegExp(there.map((r) => r.source).join("|"), "iu")) ? passagesOf(p, d.looks?.[i], i, d.pages.length > 1, there) : []));
        if (!all.length) return [];
        const exact = (x: Passage) => (phrase && x.lines.some((l) => l.text.toLowerCase().replace(/\s+/g, " ").includes(phrase)) ? 1 : 0);
        const top = Math.max(...all.map((x) => x.words));
        // When some places have more of the words than others, the weaker ones are only noise.
        const kept = all.filter((x) => x.words === top);
        const ranked = kept.map((x) => ({ x, e: exact(x) * 80 + closeness(x, there.length) })).sort((a, b) => b.e - a.e || a.x.index - b.x.index);
        return [{ fileId: d.fileId, passages: ranked.slice(0, perDoc).map((r) => r.x), score: there.length * 1000 + top * 200 + ranked[0]!.e + Math.min(kept.length, 20) }];
      })
      .sort((a, b) => b.score - a.score);

  const strict = wordPatterns(words);
  let patterns = strict;
  let match: Found["match"] = "all";
  let found = run(strict, words.length);
  if (!found.length) {
    const loose = wordPatterns(words, true);
    found = run(loose, words.length);
    if (found.length) patterns = loose;
  }
  if (!found.length && words.length > 1) {
    match = "most";
    found = run(strict, Math.max(1, Math.ceil(words.length / 2)));
  }
  return { docs: found, places: found.reduce((n, d) => n + d.passages.length, 0), match: found.length ? match : "all", patterns };
}

/** The words to mark when a file opens at this line: enough to be unmistakable, starting near the match. */
export function spotWords(line: FoundLine): string {
  const at = line.marks[0]?.[0] ?? 0;
  const before = line.text.slice(0, at).split(/\s+/).filter(Boolean).slice(-4).join(" ");
  return `${before} ${line.text.slice(at)}`.replace(/\t/g, " ").trim().split(/\s+/).slice(0, 14).join(" ");
}
