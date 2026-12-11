/**
 * Markdown editing on plain text: each helper takes the document and the selection and returns one
 * replacement plus the selection to leave behind, so the editor applies it as a single undo step.
 */

export interface Edit {
  /** Replace text[from, to) with insert. */
  from: number;
  to: number;
  insert: string;
  /** The selection afterwards, in the new document. */
  anchor: number;
  head: number;
}

/** Bold, italic, strikethrough, inline code: adds the marks, or removes them when already there. */
export function toggleWrap(text: string, from: number, to: number, mark: string, placeholder: string): Edit {
  const sel = text.slice(from, to);
  const m = mark.length;
  if (sel.length >= 2 * m && sel.startsWith(mark) && sel.endsWith(mark)) {
    const inner = sel.slice(m, sel.length - m);
    return { from, to, insert: inner, anchor: from, head: from + inner.length };
  }
  if (text.slice(from - m, from) === mark && text.slice(to, to + m) === mark) {
    return { from: from - m, to: to + m, insert: sel, anchor: from - m, head: from - m + sel.length };
  }
  const inner = sel || placeholder;
  return { from, to, insert: mark + inner + mark, anchor: from + m, head: from + m + inner.length };
}

export type LineKind = "h1" | "h2" | "h3" | "quote" | "bullet" | "number" | "task";

const PREFIX: Record<LineKind, RegExp> = {
  h1: /^#\s+/,
  h2: /^##\s+/,
  h3: /^###\s+/,
  quote: /^>\s?/,
  bullet: /^[-*+]\s+(?!\[[ xX]\])/,
  number: /^\d+[.)]\s+/,
  task: /^[-*+]\s+\[[ xX]\]\s+/,
};
/** Any heading, quote or list marker, removed before another is added. */
const ANY = /^(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/;

function lineBounds(text: string, from: number, to: number): [number, number] {
  const start = text.lastIndexOf("\n", from - 1) + 1;
  const nl = text.indexOf("\n", to > from && text[to - 1] === "\n" ? to - 1 : to);
  return [start, nl === -1 ? text.length : nl];
}

/** Headings, quotes and lists on every line of the selection: toggles off when all already have it. */
export function toggleLines(text: string, from: number, to: number, kind: LineKind): Edit {
  const [start, end] = lineBounds(text, from, to);
  const lines = text.slice(start, end).split("\n");
  const filled = lines.filter((l) => l.trim());
  const indent = (l: string) => l.match(/^\s*/)![0];
  const has = filled.length > 0 && filled.every((l) => PREFIX[kind].test(l.trimStart()));
  let n = 0;
  const next = lines.map((l) => {
    if (!l.trim() && lines.length > 1) return l;
    const ind = indent(l);
    const body = l.slice(ind.length).replace(has ? PREFIX[kind] : ANY, "");
    if (has) return ind + body;
    n++;
    const p = kind === "h1" ? "# " : kind === "h2" ? "## " : kind === "h3" ? "### " : kind === "quote" ? "> " : kind === "bullet" ? "- " : kind === "number" ? `${n}. ` : "- [ ] ";
    return ind + p + body;
  });
  const insert = next.join("\n");
  const caretAtEnd = from === to;
  return { from: start, to: end, insert, anchor: caretAtEnd ? start + insert.length : start, head: start + insert.length };
}

/** A link around the selection (or a placeholder), with the address selected to type over. */
export function makeLink(text: string, from: number, to: number): Edit {
  const label = text.slice(from, to) || "link text";
  const url = "https://";
  const insert = `[${label}](${url})`;
  const at = from + label.length + 3;
  return { from, to, insert, anchor: at, head: at + url.length };
}

/** A block (table, code block, divider) on its own lines, with a blank line before and after. */
export function insertBlock(text: string, from: number, to: number, block: string, select?: [number, number]): Edit {
  const before = text.slice(0, from);
  const after = text.slice(to);
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const insert = lead + block + tail;
  const base = from + lead.length;
  return { from, to, insert, anchor: base + (select?.[0] ?? block.length), head: base + (select?.[1] ?? block.length) };
}

export const TABLE = "| Column | Column |\n| --- | --- |\n| Cell | Cell |";
export const CODE_BLOCK = "```\ncode\n```";
export const DIVIDER = "---";

/** Ticks or unticks the checklist item on a line (1-based), or returns null if it isn't one. */
export function toggleTask(text: string, line: number): string | null {
  const lines = text.split("\n");
  const l = lines[line - 1];
  if (l === undefined) return null;
  const m = l.match(/^(\s*[-*+]\s+\[)([ xX])(\]\s?)/);
  if (!m) return null;
  lines[line - 1] = m[1] + (m[2] === " " ? "x" : " ") + l.slice(m[1]!.length + 1);
  return lines.join("\n");
}

export interface Heading {
  level: number;
  text: string;
  /** 1-based line. */
  line: number;
  /** Matches the id the preview gives the heading. */
  id: string;
}

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[`*_~[\]()<>#!]/g, "")
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") || "section"
  );
}

/** The document's headings, ignoring anything inside fenced code blocks. */
export function outline(text: string): Heading[] {
  const out: Heading[] = [];
  let fence: string | null = null;
  text.split("\n").forEach((l, i) => {
    const f = l.match(/^\s*(```|~~~)/);
    if (f) {
      fence = fence === null ? f[1]! : fence === f[1] ? null : fence;
      return;
    }
    if (fence) return;
    const h = l.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) out.push({ level: h[1]!.length, text: h[2]!.replace(/[*_`~]/g, ""), line: i + 1, id: slug(h[2]!) });
  });
  return out;
}

/** Words (Markdown symbols left out), characters and minutes to read at about 220 words a minute. */
export function stats(text: string): { words: number; chars: number; minutes: number } {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|-]+/g, " ");
  const words = plain.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return { words, chars: text.length, minutes: Math.max(1, Math.round(words / 220)) };
}
