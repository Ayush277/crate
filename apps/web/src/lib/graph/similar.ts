/** Files about the same thing, found by the telling words they share. Worked out on this device. */

export interface Similar {
  a: string;
  b: string;
  /** The words that joined them, most telling first. */
  words: string[];
}

const WORD = /\p{L}{4,24}/gu;
const COMMON = new Set("this that with from have been will your they them their there then than what when where which while were would could should shall about after before between into onto over under also only such some more most other each every many much very just like make made used using they're page pages file files document name date time year month number total amount please note notes table figure chapter section http https www".split(" "));
const READ = 20_000;
const KEEP = 24;

export function similarFiles(docs: readonly { id: string; text: string }[], { least = 0.24, each = 3 } = {}): Similar[] {
  const counts = docs.map((d) => {
    const n = new Map<string, number>();
    for (const [w] of d.text.slice(0, READ).toLowerCase().matchAll(WORD)) if (!COMMON.has(w)) n.set(w, (n.get(w) ?? 0) + 1);
    return n;
  });
  const inFiles = new Map<string, number>();
  for (const n of counts) for (const w of n.keys()) inFiles.set(w, (inFiles.get(w) ?? 0) + 1);

  // Each file is its most telling words: common in it, rare elsewhere. A word in a third of all files says nothing.
  const tooMany = Math.max(6, docs.length / 3);
  const holders = new Map<string, { at: number; weight: number }[]>();
  counts.forEach((n, at) => {
    const best = [...n]
      .filter(([w]) => inFiles.get(w)! > 1 && inFiles.get(w)! <= tooMany)
      .map(([w, c]) => ({ w, weight: (1 + Math.log(c)) * Math.log(1 + docs.length / inFiles.get(w)!) }))
      .sort((x, y) => y.weight - x.weight || (x.w < y.w ? -1 : 1))
      .slice(0, KEEP);
    const length = Math.hypot(...best.map((b) => b.weight)) || 1;
    for (const b of best) {
      const list = holders.get(b.w) ?? [];
      list.push({ at, weight: b.weight / length });
      holders.set(b.w, list);
    }
  });

  const pairs = new Map<number, { score: number; words: { w: string; s: number }[] }>();
  for (const [w, list] of holders)
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const key = list[i]!.at * docs.length + list[j]!.at;
        const p = pairs.get(key) ?? { score: 0, words: [] };
        const s = list[i]!.weight * list[j]!.weight;
        p.score += s;
        p.words.push({ w, s });
        pairs.set(key, p);
      }

  // The closest few for each file, and never on the strength of one or two shared words.
  const used = new Array<number>(docs.length).fill(0);
  const out: Similar[] = [];
  for (const [key, p] of [...pairs].filter(([, p]) => p.score >= least && p.words.length >= 3).sort((x, y) => y[1].score - x[1].score)) {
    const a = Math.floor(key / docs.length);
    const b = key % docs.length;
    if (used[a]! >= each || used[b]! >= each) continue;
    used[a]!++;
    used[b]!++;
    out.push({ a: docs[a]!.id, b: docs[b]!.id, words: p.words.sort((x, y) => y.s - x.s).slice(0, 4).map((x) => x.w) });
  }
  return out;
}
