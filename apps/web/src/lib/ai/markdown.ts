import type { Bit } from "./assistant";

/** The little Markdown answers use, as blocks to draw. Chips keep their place through it. */
export type Inline = { kind: "text"; text: string; b?: boolean; i?: boolean; code?: boolean } | { kind: "chip"; bit: Exclude<Bit, { kind: "text" }> };
export type Block =
  | { kind: "p"; items: Inline[] }
  | { kind: "h"; level: number; items: Inline[] }
  | { kind: "list"; ordered: boolean; start: number; items: { depth: number; items: Inline[] }[] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][]; right: boolean[] }
  | { kind: "code"; text: string }
  | { kind: "quote"; items: Inline[] }
  | { kind: "rule" };

const OPEN = "\uE000";
const CLOSE = "\uE001";
const CHIP = new RegExp(`${OPEN}(\\d+)${CLOSE}`);

function inline(text: string, chips: readonly Bit[], look: { b?: boolean; i?: boolean } = {}): Inline[] {
  const out: Inline[] = [];
  const re = new RegExp(`${OPEN}(\\d+)${CLOSE}|\`([^\`\n]+)\`|\\*\\*([^\n]+?)\\*\\*(?!\\*)|__([^\n]+?)__|(?<![\\w*])\\*([^*\n]+)\\*(?![\\w*])|(?<![\\w_])_([^_\n]+)_(?![\\w_])|\\[([^\\]\n]+)\\]\\((https?:[^)\\s]+)\\)`, "g");
  let last = 0;
  const say = (t: string) => t && out.push({ kind: "text", text: t, ...look });
  for (const m of text.matchAll(re)) {
    say(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) out.push({ kind: "chip", bit: chips[Number(m[1])] as Exclude<Bit, { kind: "text" }> });
    else if (m[2]) out.push({ kind: "text", text: m[2], code: true, ...look });
    else if (m[3] ?? m[4]) out.push(...inline((m[3] ?? m[4])!, chips, { ...look, b: true }));
    else if (m[5] ?? m[6]) out.push(...inline((m[5] ?? m[6])!, chips, { ...look, i: true }));
    // Links an AI writes aren't checked by anyone, so only their words are shown.
    else if (m[7]) say(m[7]);
  }
  say(text.slice(last));
  return out;
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function blocksOf(bits: readonly Bit[]): Block[] {
  const lines = bits.map((b, i) => (b.kind === "text" ? b.text : `${OPEN}${i}${CLOSE}`)).join("").split("\n");
  const go = (t: string) => inline(t, bits);
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    if (/^\s*```/.test(line)) {
      const from = ++i;
      while (i < lines.length && !/^\s*```/.test(lines[i]!)) i++;
      out.push({ kind: "code", text: lines.slice(from, i).join("\n") });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ kind: "rule" });
      continue;
    }
    const h = /^\s*(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (h) {
      out.push({ kind: "h", level: h[1]!.length, items: go(h[2]!) });
      continue;
    }
    if (line.includes("|") && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "")) {
      const head = cells(line);
      const sides = cells(lines[i + 1]!);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && lines[i]!.includes("|") && lines[i]!.trim(); i++) rows.push(cells(lines[i]!));
      i--;
      const bare = (c: string) => c.replace(new RegExp(CHIP, "g"), "").replace(/[*_]/g, "").trim();
      const right = head.map((_, c) => /-:$/.test(sides[c] ?? "") || (rows.length > 0 && rows.every((r) => /^[-–(]?\s*(?:₹|Rs\.?|\$|€|£)?\s*[\d,.]*\)?%?$/.test(bare(r[c] ?? "")))));
      out.push({ kind: "table", head: head.map(go), rows: rows.map((r) => head.map((_, c) => go(r[c] ?? ""))), right });
      continue;
    }
    const li = /^(\s*)(?:([-*•])|(\d{1,3})[.)])\s+(.*)$/;
    const first = li.exec(line);
    if (first) {
      const items: { depth: number; items: Inline[] }[] = [];
      const texts: { depth: number; text: string }[] = [];
      for (; i < lines.length; i++) {
        const m = li.exec(lines[i]!);
        if (m) texts.push({ depth: Math.min(3, Math.floor(m[1]!.replace(/\t/g, "  ").length / 2)), text: m[4]! });
        else if (lines[i]!.trim() && /^\s{2,}/.test(lines[i]!)) texts.at(-1)!.text += ` ${lines[i]!.trim()}`;
        else if (lines[i]!.trim() || !li.test(lines[i + 1] ?? "")) break;
      }
      i--;
      items.push(...texts.map((t) => ({ depth: t.depth, items: go(t.text) })));
      out.push({ kind: "list", ordered: !!first[3], start: Number(first[3] ?? 1), items });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const text: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]!); i++) text.push(lines[i]!.replace(/^\s*>\s?/, ""));
      i--;
      out.push({ kind: "quote", items: go(text.join("\n")) });
      continue;
    }
    const text = [line];
    while (i + 1 < lines.length && lines[i + 1]!.trim() && !/^\s*(```|#{1,6}\s|>|[-*•]\s|\d{1,3}[.)]\s|\|)/.test(lines[i + 1]!)) text.push(lines[++i]!);
    out.push({ kind: "p", items: go(text.join("\n")) });
  }
  return out;
}

/** An answer as plain words, for copying: sums as their results, places left out. */
export const plainAnswer = (bits: readonly Bit[]): string =>
  bits
    .map((b) => (b.kind === "text" ? b.text : b.kind === "sum" ? b.value : ""))
    .join("")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/[ \t]+$/gm, "")
    .trim();

/** The biggest table in an answer, for saving it as a sheet. */
export function tableIn(bits: readonly Bit[]): string[][] | null {
  const words = (items: Inline[]) => items.map((x) => (x.kind === "text" ? x.text : x.bit.kind === "sum" ? x.bit.value : "")).join("").trim();
  const tables = blocksOf(bits).filter((b): b is Extract<Block, { kind: "table" }> => b.kind === "table");
  const t = tables.sort((a, b) => b.rows.length - a.rows.length)[0];
  return t ? [t.head.map(words), ...t.rows.map((r) => r.map(words))] : null;
}
