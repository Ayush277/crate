import { decodeText, type FileRecord } from "@crate/file-core";
import type { JSONContent } from "@tiptap/core";

/**
 * Word files, Crate documents, slides and text files as numbered pieces of text, and putting changed
 * pieces back without touching anything else in the file.
 */
export interface TextBlock {
  text: string;
  /** Slide number, for presentations. */
  page?: number;
}
export type LineChange = { do: "replace"; at: number; to: string } | { do: "insert"; after: number; as: "text" | "heading" | "bullet"; to: string } | { do: "delete"; at: number };

const LEAF = new Set(["paragraph", "heading", "codeBlock"]);
interface Place {
  node: JSONContent;
  /** From the document down to the node's parent. */
  up: JSONContent[];
}

export const inlineText = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : n.type === "hardBreak" ? "\n" : n.type === "wordInline" ? String(n.attrs?.label ?? "") : (n.content ?? []).map(inlineText).join(""));

/** Every paragraph and heading that has words, in reading order. */
export function docPlaces(doc: JSONContent): Place[] {
  const out: Place[] = [];
  const walk = (n: JSONContent, up: JSONContent[]) => {
    if (LEAF.has(n.type ?? "")) {
      if (inlineText(n).trim()) out.push({ node: n, up });
    } else for (const c of n.content ?? []) walk(c, [...up, n]);
  };
  walk(doc, []);
  return out;
}

// ---------- words that changed ----------

export type DiffPart = { kind: "same" | "in" | "out"; text: string };
const pieces = (s: string) => s.match(/\s+|[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}]/gu) ?? [];

/** Which of `a`'s pieces stay in `b`: the longest run of common pieces, as index pairs. */
function common(a: readonly string[], b: readonly string[]): [number, number][] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e);
  const y = b.slice(s, b.length - e);
  const mid: [number, number][] = [];
  if (x.length && y.length && x.length * y.length <= 4_000_000) {
    const w = y.length + 1;
    const t = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
    for (let i = 0, j = 0; i < x.length && j < y.length; )
      if (x[i] === y[j]) mid.push([s + i++, s + j++]);
      else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) i++;
      else j++;
  }
  return [...Array.from({ length: s }, (_, i): [number, number] => [i, i]), ...mid, ...Array.from({ length: e }, (_, i): [number, number] => [a.length - e + i, b.length - e + i])];
}

export function diffWords(before: string, after: string): DiffPart[] {
  const a = pieces(before);
  const b = pieces(after);
  const out: DiffPart[] = [];
  const add = (kind: DiffPart["kind"], text: string) => {
    if (!text) return;
    const last = out.at(-1);
    if (last?.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  for (const [p, q] of [...common(a, b), [a.length, b.length] as [number, number]]) {
    add("out", a.slice(i, p).join(""));
    add("in", b.slice(j, q).join(""));
    if (p < a.length) add("same", a[p]!);
    i = p + 1;
    j = q + 1;
  }
  return out;
}

/** New words for a paragraph: the ones that stay keep their look, new ones take their neighbour's, and pictures and fields stay put. */
export function rewrite(node: JSONContent, to: string): JSONContent {
  type Bit = { text: string; marks?: JSONContent["marks"]; atom?: JSONContent };
  const bits: Bit[] = (node.content ?? []).flatMap((c): Bit[] => (c.type === "text" ? pieces(c.text ?? "").map((text) => ({ text, marks: c.marks })) : [{ text: inlineText(c) || "\u0000", atom: c }]));
  const next = pieces(to);
  const out: JSONContent[] = [];
  const put = (text: string, marks: JSONContent["marks"]) => {
    if (!text) return;
    text.split("\n").forEach((t, i) => {
      if (i) out.push({ type: "hardBreak" });
      if (!t) return;
      const last = out.at(-1);
      if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(marks ?? [])) last.text += t;
      else out.push({ type: "text", text: t, ...(marks?.length ? { marks } : {}) });
    });
  };
  // Tracked-change, comment and note marks belong to the old words, not to new ones.
  const plain = (marks: JSONContent["marks"]) => marks?.filter((m) => !["comment", "note", "aiText", "ai", "link"].includes(m.type));
  let i = 0;
  let j = 0;
  for (const [p, q] of [...common(bits.map((b) => b.text), next), [bits.length, next.length] as [number, number]]) {
    const like = plain((bits.slice(i, p).find((b) => !b.atom) ?? bits.slice(0, i).findLast((b) => !b.atom) ?? bits.slice(p).find((b) => !b.atom))?.marks);
    put(next.slice(j, q).join(""), like);
    for (const b of bits.slice(i, p)) if (b.atom && b.atom.type !== "hardBreak") out.push(b.atom);
    const b = bits[p];
    if (b?.atom) out.push(b.atom);
    else if (b) put(b.text, b.marks);
    i = p + 1;
    j = q + 1;
  }
  return { ...node, content: out };
}

/** Puts changed, new and removed paragraphs into a document. Numbers mean the places as they were before. */
export function changeDoc(doc: JSONContent, changes: readonly LineChange[]): JSONContent {
  const places = docPlaces(doc);
  const swap = new Map<JSONContent, JSONContent | null>();
  const after = new Map<JSONContent, JSONContent[]>();
  for (const c of changes) {
    const p = places[(c.do === "insert" ? Math.max(1, c.after) : c.at) - 1];
    if (!p) continue;
    if (c.do === "replace") swap.set(p.node, rewrite(p.node, c.to));
    else if (c.do === "delete") {
      const cell = p.up.at(-1);
      // A table cell can't be without a paragraph, so its words go and it stays.
      swap.set(p.node, cell?.type?.startsWith("table") && (cell.content ?? []).length === 1 ? { ...p.node, content: [] } : null);
    } else {
      const item = p.up.findLast((n) => n.type === "listItem" || n.type === "taskItem");
      const look = (p.node.content ?? []).find((x) => x.type === "text")?.marks?.filter((m) => m.type === "wordRun" || m.type === "textStyle");
      const text = c.to.trim();
      const para: JSONContent = { type: "paragraph", content: text ? [{ type: "text", text, ...(look?.length && c.as !== "heading" && p.node.type !== "heading" ? { marks: look } : {}) }] : [] };
      if (c.as === "bullet" && item) after.set(item, [...(after.get(item) ?? []), { type: item.type, ...(item.type === "taskItem" ? { attrs: { checked: false } } : {}), content: [para] }]);
      else {
        // New text goes after the whole list or table, never inside an item it doesn't belong to.
        const at = p.up.findLast((n, i) => i > 0 && (/List$/.test(n.type ?? "") || n.type === "table")) ? p.up.find((n) => /List$/.test(n.type ?? "") || n.type === "table")! : p.node;
        const list = after.get(at) ?? [];
        const last = list.at(-1);
        if (c.as === "bullet" && last?.type === "bulletList") last.content!.push({ type: "listItem", content: [para] });
        else list.push(c.as === "bullet" ? { type: "bulletList", content: [{ type: "listItem", content: [para] }] } : c.as === "heading" ? { ...para, type: "heading", attrs: { level: 2 } } : para);
        after.set(at, list);
      }
    }
  }
  const build = (n: JSONContent): JSONContent[] => {
    const extra = after.get(n) ?? [];
    if (swap.has(n)) return [...(swap.get(n) ? [swap.get(n)!] : []), ...extra];
    if (!n.content || LEAF.has(n.type ?? "")) return [n, ...extra];
    const content = n.content.flatMap(build);
    const gone = !content.length && n.content.length > 0 && n.type !== "doc" && !n.type?.startsWith("table");
    return [...(gone ? [] : [{ ...n, content }]), ...extra];
  };
  const [out] = build(doc);
  return out!.content?.length ? out! : { ...doc, content: [{ type: "paragraph" }] };
}

// ---------- files ----------

const splitLines = (text: string) => ({ eol: text.includes("\r\n") ? "\r\n" : "\n", lines: text.split(/\r?\n/) });

async function openDoc(file: Pick<FileRecord, "formatId">, blob: Blob) {
  if (file.formatId === "docx") return (await import("@/lib/docs/word-keep")).openDocxForEditing(new Uint8Array(await blob.arrayBuffer()));
  const r = (await import("@/lib/docs/schema")).parseDoc(await blob.text());
  if (!r.ok) throw new Error(r.message);
  return { content: r.doc.content, base: null };
}

export async function textBlocks(file: Pick<FileRecord, "formatId">, blob: Blob): Promise<TextBlock[]> {
  if (file.formatId === "docx" || file.formatId === "cratedoc") return docPlaces((await openDoc(file, blob)).content).map((p) => ({ text: inlineText(p.node) }));
  if (file.formatId === "pptx") return (await slideParas(blob)).map(({ text, page }) => ({ text, page }));
  return splitLines(decodeText(new Uint8Array(await blob.arrayBuffer()), Number.MAX_SAFE_INTEGER).text).lines.map((text) => ({ text }));
}

async function slideParas(blob: Blob): Promise<{ key: string; text: string; page: number }[]> {
  const { readEditable } = await import("@/lib/slides/edit");
  return (await readEditable(await blob.arrayBuffer())).flatMap((s) => [...s.boxes.flatMap((b) => b.paras), ...s.notes].filter((p) => p.text.trim() && !p.locked).map((p) => ({ key: p.key, text: p.text, page: s.n })));
}

/** The file with the changes in it. */
export async function changeText(file: Pick<FileRecord, "formatId" | "name">, blob: Blob, changes: readonly LineChange[]): Promise<Blob> {
  if (file.formatId === "docx" || file.formatId === "cratedoc") {
    const { content, base } = await openDoc(file, blob);
    const next = changeDoc(content, changes);
    if (base) return (await import("@/lib/docs/word-keep")).saveDocxKeeping(base, next);
    return (await import("@/lib/docs/schema")).serializeDoc(next);
  }
  if (file.formatId === "pptx") {
    const { applyTextEdits } = await import("@/lib/slides/edit");
    const paras = await slideParas(blob);
    const edits: Record<string, string> = {};
    for (const c of changes) {
      const p = paras[(c.do === "insert" ? c.after : c.at) - 1];
      // A new line on a slide goes under the one it follows, in the same box.
      if (p) edits[p.key] = c.do === "replace" ? c.to : c.do === "delete" ? "" : `${edits[p.key] ?? p.text}\n${c.to}`;
    }
    return new Blob([await applyTextEdits(await blob.arrayBuffer(), edits)], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  }
  const { eol, lines } = splitLines(decodeText(new Uint8Array(await blob.arrayBuffer()), Number.MAX_SAFE_INTEGER).text);
  const out: string[] = [];
  const of = (n: number) => changes.filter((c) => (c.do === "insert" ? c.after : c.at) === n);
  const md = file.formatId === "md";
  const extra = (n: number) => of(n).flatMap((c) => (c.do === "insert" ? [md && c.as === "heading" && !c.to.startsWith("#") ? `## ${c.to}` : c.as === "bullet" && !/^\s*[-*]/.test(c.to) ? `- ${c.to}` : c.to] : []));
  out.push(...extra(0));
  lines.forEach((line, i) => {
    const own = of(i + 1).findLast((c) => c.do !== "insert");
    if (!own) out.push(line);
    else if (own.do === "replace") out.push(own.to);
    out.push(...extra(i + 1));
  });
  return new Blob([out.join("\n").split("\n").join(eol)], { type: blob.type || "text/plain" });
}
