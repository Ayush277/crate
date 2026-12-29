/**
 * Finding text in a file: one way to match (case, whole words) and one way to show matches,
 * using the browser's CSS highlights so the page itself is never changed.
 */

export interface FindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
}

export const NO_OPTIONS: FindOptions = { caseSensitive: false, wholeWord: false };

/** A pattern for the query, or null when there's nothing to look for. */
export function findPattern(query: string, o: FindOptions): RegExp | null {
  if (!query) return null;
  const body = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, o.caseSensitive ? "gu" : "giu");
}

/** Every match in a string, as [start, end) offsets. */
export function matchesIn(text: string, re: RegExp | null): [number, number][] {
  if (!re) return [];
  const out: [number, number][] = [];
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }
    out.push([m.index, m.index + m[0].length]);
    if (out.length >= 5000) break;
  }
  return out;
}

const BLOCK = /^(P|DIV|LI|TD|TH|H[1-6]|PRE|BLOCKQUOTE|TR|SECTION|ARTICLE|DT|DD|FIGCAPTION|CAPTION)$/;

/** Text matches under an element, as DOM ranges. Text in different blocks never joins into one match. */
export function domMatches(root: Element, re: RegExp | null, opts: { skip?: string; joinBlocks?: boolean } = {}): Range[] {
  if (!re) return [];
  const nodes: { node: Text; start: number }[] = [];
  let text = "";
  let lastBlock: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const el = n.parentElement;
      if (!el || !n.nodeValue) return NodeFilter.FILTER_REJECT;
      if (el.closest("script,style,noscript,[aria-hidden='true'],[data-find-skip]")) return NodeFilter.FILTER_REJECT;
      if (opts.skip && el.closest(opts.skip)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (!opts.joinBlocks) {
      let b: Element | null = n.parentElement;
      while (b && b !== root && !BLOCK.test(b.tagName)) b = b.parentElement;
      if (lastBlock && b !== lastBlock) text += "\n";
      lastBlock = b;
    }
    nodes.push({ node: n, start: text.length });
    text += n.nodeValue;
  }
  const at = (offset: number, end: boolean): [Text, number] => {
    let lo = 0;
    let hi = nodes.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (nodes[mid]!.start < offset || (!end && nodes[mid]!.start === offset)) lo = mid;
      else hi = mid - 1;
    }
    const n = nodes[lo]!;
    return [n.node, Math.min(offset - n.start, n.node.length)];
  };
  return matchesIn(text, re).map(([s, e]) => {
    const r = document.createRange();
    r.setStart(...at(s, false));
    r.setEnd(...at(e, true));
    return r;
  });
}

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const registry = (): HighlightRegistry | null => (typeof CSS !== "undefined" && "highlights" in CSS ? (CSS as unknown as { highlights: HighlightRegistry }).highlights : null);
const HighlightCtor = (): (new (...r: Range[]) => unknown) | null => (typeof window !== "undefined" && "Highlight" in window ? (window as unknown as { Highlight: new (...r: Range[]) => unknown }).Highlight : null);

/** Shows all matches, and the current one more strongly. */
export function showMatches(all: Range[], current: Range | null) {
  const reg = registry();
  const H = HighlightCtor();
  if (!reg || !H) return;
  reg.set("crate-find", new H(...all.filter((r) => r !== current)));
  if (current) reg.set("crate-find-current", new H(current));
  else reg.delete("crate-find-current");
}

export function clearMatches() {
  const reg = registry();
  reg?.delete("crate-find");
  reg?.delete("crate-find-current");
}

const mark = (name: string) => (r: Range | null) => {
  const reg = registry();
  const H = HighlightCtor();
  if (!reg || !H) return;
  if (r) reg.set(name, new H(r));
  else reg.delete(name);
};
/** Marks the sentence being read aloud, or clears it. */
export const showSpoken = mark("crate-speak");
/** Marks the words an answer or a card came from (lib/spot.ts), or clears them. */
export const showSpot = mark("crate-spot");

/** Marks every sentence a person highlighted in a saved page, or clears them. */
export function showLines(all: Range[]) {
  const reg = registry();
  const H = HighlightCtor();
  if (!reg || !H) return;
  if (all.length) reg.set("crate-line", new H(...all));
  else reg.delete("crate-line");
}

/** Scrolls a match to the middle of its scrolling box. */
export function revealRange(r: Range) {
  const el = r.startContainer.parentElement;
  if (!el) return;
  const rect = r.getBoundingClientRect();
  let box: HTMLElement | null = el;
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (!box) return void el.scrollIntoView({ block: "center" });
  const b = box.getBoundingClientRect();
  if (rect.top < b.top + 40 || rect.bottom > b.bottom - 40) box.scrollBy({ top: rect.top - b.top - b.height / 2 });
  if (rect.left < b.left || rect.right > b.right) box.scrollBy({ left: rect.left - b.left - b.width / 2 });
}

/** The parts of a slide's (or any generated) HTML that match, block by block, so a word split by formatting is still found. */
function htmlMatches(root: HTMLElement, re: RegExp): { node: Text; from: number; to: number }[][] {
  const blocks = new Map<Element, Text[]>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    let b: Element = n.parentElement ?? root;
    while (b !== root && b.parentElement && !BLOCK.test(b.tagName)) b = b.parentElement;
    blocks.set(b, [...(blocks.get(b) ?? []), n]);
  }
  const out: { node: Text; from: number; to: number }[][] = [];
  for (const nodes of blocks.values()) {
    for (const [a, z] of matchesIn(nodes.map((n) => n.data).join(""), re)) {
      let at = 0;
      const pieces: { node: Text; from: number; to: number }[] = [];
      for (const node of nodes) {
        const from = Math.max(a - at, 0);
        const to = Math.min(z - at, node.data.length);
        if (from < to) pieces.push({ node, from, to });
        at += node.data.length;
      }
      out.push(pieces);
    }
  }
  return out;
}

const readHtml = (html: string) => new DOMParser().parseFromString(html, "text/html").body;

export function countInHtml(html: string, re: RegExp | null): number {
  // Pictures are inline data; leaving them out keeps this quick.
  return re ? htmlMatches(readHtml(html.replace(/data:[^"')]+/g, "")), re).length : 0;
}

/** The same HTML with its matches marked, and number `current` marked more strongly. */
export function markHtml(html: string, re: RegExp | null, current: number): string {
  if (!re) return html;
  const body = readHtml(html);
  const found = htmlMatches(body, re);
  if (!found.length) return html;
  // Back to front, so earlier offsets in the same text stay right.
  for (let i = found.length - 1; i >= 0; i--)
    for (const { node, from, to } of found[i]!.reverse()) {
      const hit = node.splitText(from);
      hit.splitText(to - from);
      const m = document.createElement("mark");
      m.style.cssText = `background:${i === current ? "#ff9d2e" : "#ffe58a"};color:#000`;
      hit.replaceWith(m);
      m.appendChild(hit);
    }
  return body.innerHTML;
}
