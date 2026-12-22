import type { JSONContent } from "@tiptap/core";
import { display, type Row } from "@/lib/sheets/book";

/** Mail merge: {{Name}} in a document, or Word's own «Name» fields, filled from a sheet's rows. */
export interface People {
  fields: string[];
  rows: Map<string, string>[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_]+/g, " ");
const FIELD = /\{\{\s*([^{}]+?)\s*\}\}|«\s*([^«»]+?)\s*»/g;

/** The first row with anything in it holds the field names. */
export function readPeople(sheet: Row[]): People {
  const filled = sheet.filter((r) => r?.some((c) => c && display(c).trim()));
  const head = (filled[0] ?? []).map((c) => display(c).trim());
  return {
    fields: head.filter(Boolean),
    rows: filled.slice(1).map((r) => new Map(head.flatMap((h, i) => (h ? [[norm(h), display(r[i] ?? null)] as [string, string]] : [])))),
  };
}

/** Every field a document asks for, in order. */
export function fieldsIn(doc: JSONContent): string[] {
  const out = new Map<string, string>();
  fill(doc, (name) => {
    out.set(norm(name), name);
    return "";
  });
  return [...out.values()];
}

export const mergeRow = (doc: JSONContent, row: Map<string, string>): JSONContent => fill(doc, (name) => row.get(norm(name)));

/** A field nothing is known about stays as it's written. */
function fill(node: JSONContent, value: (name: string) => string | undefined): JSONContent {
  if (!node.content) return node;
  const out: JSONContent[] = [];
  const kids = node.content;
  for (let i = 0; i < kids.length; ) {
    const n = kids[i]!;
    // One Word field is several pieces in a row: its code, then what it shows.
    if (n.type === "wordInline" && n.attrs?.kind === "field") {
      let j = i;
      while (kids[j]?.type === "wordInline" && kids[j]!.attrs?.kind === "field") j++;
      const group = kids.slice(i, j);
      const shown = group.flatMap((g) => [...String(g.attrs?.label ?? "").matchAll(FIELD)].map((m) => ({ g, name: m[1] ?? m[2]! })));
      const got = shown.map((s) => value(s.name));
      if (shown.length && got.every((v) => v !== undefined)) for (const [k, v] of got.entries()) { if (v) out.push({ type: "text", text: v, ...(shown[k]!.g.marks ? { marks: shown[k]!.g.marks } : {}) }); }
      else out.push(...group);
      i = j;
      continue;
    }
    if (n.type !== "text") {
      out.push(fill(n, value));
      i++;
      continue;
    }
    // A field can run across words with different formatting, so the text is read as one.
    let j = i;
    while (kids[j]?.type === "text") j++;
    const parts = kids.slice(i, j);
    const text = parts.map((p) => p.text ?? "").join("");
    const slice = (from: number, to: number) => {
      let at = 0;
      for (const p of parts) {
        const s = (p.text ?? "").slice(Math.max(0, from - at), Math.max(0, to - at));
        if (s) out.push({ ...p, text: s });
        at += (p.text ?? "").length;
      }
    };
    let last = 0;
    for (const m of text.matchAll(FIELD)) {
      const v = value(m[1] ?? m[2]!);
      if (v === undefined) continue;
      slice(last, m.index);
      let at = 0;
      const host = parts.find((p) => (at += (p.text ?? "").length) > m.index)!;
      if (v) out.push({ ...host, text: v.replace(/\s*\n\s*/g, ", ") });
      last = m.index + m[0].length;
    }
    slice(last, text.length);
    i = j;
  }
  return { ...node, content: out };
}

/** All the letters in one document, each starting on a new page. */
export const joinDocs = (docs: JSONContent[]): JSONContent => ({ ...docs[0]!, content: docs.flatMap((d, i) => [...(i ? [{ type: "pageBreak" }] : []), ...(d.content ?? [])]) });
