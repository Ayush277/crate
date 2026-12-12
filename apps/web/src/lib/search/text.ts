/**
 * Search inside files: plain keyword matching over text Crate extracted on this device.
 * Pure functions, so they are easy to test and run anywhere (main thread or a worker).
 */

/** Text of one file: one entry per PDF page or slide, or a single entry for everything else. */
export interface TextDoc {
  fileId: string;
  pages: string[];
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

export interface TextHit {
  fileId: string;
  score: number;
  /** 1-based page or slide of the best match, when the file has pages. */
  page: number | null;
  snippet: Snippet;
  /** How many times the terms occur in the file. */
  count: number;
}

const WORD = /[\p{L}\p{N}]+/gu;

/** Lower-case words of at least two characters (any single digit counts too). */
export function terms(query: string): string[] {
  const out = (query.toLowerCase().match(WORD) ?? []).filter((t) => t.length > 1 || /\d/.test(t));
  return [...new Set(out)];
}

function countOf(hay: string, needle: string): number {
  let n = 0;
  for (let i = hay.indexOf(needle); i !== -1 && n < 1000; i = hay.indexOf(needle, i + needle.length)) n++;
  return n;
}

/** Up to `width` characters around `at`, cut at word boundaries, with the match separated out. */
export function snippetAt(text: string, at: number, length: number, width = 160): Snippet {
  const side = Math.max(20, Math.floor((width - length) / 2));
  let start = Math.max(0, at - side);
  let end = Math.min(text.length, at + length + side);
  if (start > 0) {
    const space = text.indexOf(" ", start);
    if (space !== -1 && space < at) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);
    if (space > at + length) end = space;
  }
  const clean = (s: string) => s.replace(/\s+/g, " ");
  return {
    before: (start > 0 ? "…" : "") + clean(text.slice(start, at)).trimStart(),
    match: text.slice(at, at + length),
    after: clean(text.slice(at + length, end)).trimEnd() + (end < text.length ? "…" : ""),
  };
}

/**
 * Files containing every word of the query (as a word or the start of one), best first. A file
 * whose text holds the whole query as a phrase ranks above one that only has the words apart.
 */
export function searchText(docs: Iterable<TextDoc>, query: string, limit = 50): TextHit[] {
  const words = terms(query);
  if (!words.length) return [];
  const phrase = query.trim().toLowerCase().replace(/\s+/g, " ");
  const hits: TextHit[] = [];
  for (const doc of docs) {
    const lower = doc.pages.map((p) => p.toLowerCase());
    let total = 0;
    let ok = true;
    for (const w of words) {
      const n = lower.reduce((s, p) => s + countOf(p, w), 0);
      if (!n) {
        ok = false;
        break;
      }
      total += Math.min(n, 20);
    }
    if (!ok) continue;
    // The best page: the phrase if it appears, else the rarest word's first page.
    let page = lower.findIndex((p) => p.includes(phrase));
    let needle = phrase;
    if (page === -1) {
      needle = [...words].sort((a, b) => b.length - a.length)[0]!;
      page = lower.findIndex((p) => p.includes(needle));
    }
    const at = lower[page]!.indexOf(needle);
    const len = needle.length;
    const score = total + (needle === phrase && words.length > 1 ? 25 : 0) + (/^\S/.test(lower[page]!.slice(at - 1, at) || " ") ? 0 : 2);
    hits.push({ fileId: doc.fileId, score, page: doc.pages.length > 1 ? page + 1 : null, snippet: snippetAt(doc.pages[page]!, at, len), count: total });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** A passage of a file, the unit "Ask your files" retrieves and cites. */
export interface Chunk {
  fileId: string;
  page: number | null;
  text: string;
}

/** Splits a file's text into passages of about `size` characters, broken at paragraph or sentence ends. */
export function chunkDoc(doc: TextDoc, size = 1200): Chunk[] {
  const out: Chunk[] = [];
  doc.pages.forEach((raw, i) => {
    const page = doc.pages.length > 1 ? i + 1 : null;
    const text = raw.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    let start = 0;
    while (start < text.length) {
      let end = Math.min(text.length, start + size);
      if (end < text.length) {
        const para = text.lastIndexOf("\n\n", end);
        const stop = Math.max(text.lastIndexOf(". ", end), text.lastIndexOf("\n", end));
        if (para > start + size / 2) end = para;
        else if (stop > start + size / 2) end = stop + 1;
      }
      const piece = text.slice(start, end).trim();
      if (piece) out.push({ fileId: doc.fileId, page, text: piece });
      start = end;
    }
  });
  return out;
}

/**
 * The passages most likely to answer a question: BM25 over the question's words, with very
 * common words ignored. Good enough to pick context without sending whole files anywhere.
 */
export function rankChunks(chunks: Chunk[], question: string, k = 8): Chunk[] {
  const STOP = new Set("the and for are was were with that this from what which who how when where why does did have has had into about your their there them they you can any all not but its our out per of to in on at by is it be as or an a".split(" "));
  const words = terms(question).filter((w) => !STOP.has(w));
  if (!words.length || !chunks.length) return chunks.slice(0, k);
  const lowered = chunks.map((c) => c.text.toLowerCase());
  const avg = lowered.reduce((s, t) => s + t.length, 0) / lowered.length;
  const df = new Map(words.map((w) => [w, lowered.filter((t) => t.includes(w)).length]));
  const N = chunks.length;
  const scored = lowered.map((t, i) => {
    let s = 0;
    for (const w of words) {
      const tf = countOf(t, w);
      if (!tf) continue;
      const idf = Math.log(1 + (N - df.get(w)! + 0.5) / (df.get(w)! + 0.5));
      s += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (t.length / avg))));
    }
    return { i, s };
  });
  return scored
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, k)
    .map((x) => chunks[x.i]!);
}
