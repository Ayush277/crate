/**
 * Links between files, for the Graph (lib/graph/model.ts has the rest). Two kinds:
 * - drawn links: made by dragging one dot onto another, kept per device with the preferences
 *   as pairs of file ids;
 * - mentions: `[[File name]]` written inside a note, text file or document, found by reading it.
 */

export type LinkPair = readonly [string, string];

/** The same pair always gets the same key, whichever way round it was drawn. */
export const linkKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function hasLink(links: readonly LinkPair[], a: string, b: string): boolean {
  const k = linkKey(a, b);
  return links.some(([x, y]) => linkKey(x, y) === k);
}

export function addLink(links: readonly LinkPair[], a: string, b: string): [string, string][] {
  if (a === b || hasLink(links, a, b)) return links.map(([x, y]) => [x, y]);
  return [...links.map(([x, y]): [string, string] => [x, y]), [a, b]];
}

export function removeLink(links: readonly LinkPair[], a: string, b: string): [string, string][] {
  const k = linkKey(a, b);
  return links.filter(([x, y]) => linkKey(x, y) !== k).map(([x, y]) => [x, y]);
}

/** Drops links whose files no longer exist. */
export function pruneLinks(links: readonly LinkPair[], ids: ReadonlySet<string>): [string, string][] {
  return links.filter(([a, b]) => ids.has(a) && ids.has(b)).map(([a, b]) => [a, b]);
}

/** The names written as `[[Name]]` or `[[Name|label]]` in a piece of text. */
export function wikiNames(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\[\[([^[\]\n|]{1,200})(?:\|[^[\]\n]*)?\]\]/g)) out.add(m[1]!.trim());
  return [...out].filter(Boolean);
}
