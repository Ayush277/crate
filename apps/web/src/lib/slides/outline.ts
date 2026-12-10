/**
 * Exact text outline of a PowerPoint (.pptx) deck, read straight from its XML.
 * This is the accessible view of a deck and the fallback when the visual preview can't draw it.
 * Nothing in the file is executed; only text is read.
 */
import JSZip from "jszip";

export type Block = { kind: "para"; text: string; level: number } | { kind: "table"; rows: string[][] };

export interface SlideOutline {
  /** 1-based position in the deck. */
  n: number;
  hidden: boolean;
  title: string;
  blocks: Block[];
  notes: string;
  pictures: number;
  charts: number;
  media: number;
  smartArt: number;
}

export interface Deck {
  /** Slide size in CSS pixels (EMU / 9525). */
  width: number;
  height: number;
  slides: SlideOutline[];
}

export class DeckError extends Error {
  constructor(
    readonly title: string,
    detail: string,
  ) {
    super(detail);
    this.name = "DeckError";
  }
}

const EMU_PER_PX = 9525;
const REL_NOTES = "/notesSlide";
const REL_DIAGRAM_DATA = "/diagramData";

function xml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new DeckError("This presentation couldn't be read", "Part of it isn't valid XML. It may be damaged.");
  return doc;
}

const all = (el: Element | Document, local: string) => Array.from(el.getElementsByTagNameNS("*", local));
const first = (el: Element | Document, local: string) => el.getElementsByTagNameNS("*", local)[0] ?? null;
const kids = (el: Element, local?: string) => Array.from(el.children).filter((c) => !local || c.localName === local);
const relId = (el: Element, name: string) => el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", name) ?? el.getAttribute(`r:${name}`);

/** Resolves a relationship target against the folder of the part that owns it. */
export function resolvePart(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

async function read(zip: JSZip, path: string): Promise<string | null> {
  const f = zip.file(path);
  return f ? f.async("string") : null;
}

interface Rel {
  type: string;
  target: string;
  external: boolean;
}

async function rels(zip: JSZip, part: string): Promise<Map<string, Rel>> {
  const dir = part.split("/").slice(0, -1).join("/");
  const name = part.split("/").at(-1);
  const text = await read(zip, `${dir}/_rels/${name}.rels`);
  const map = new Map<string, Rel>();
  if (!text) return map;
  for (const r of all(xml(text), "Relationship")) {
    const external = r.getAttribute("TargetMode") === "External";
    const target = r.getAttribute("Target") ?? "";
    map.set(r.getAttribute("Id") ?? "", { type: r.getAttribute("Type") ?? "", target: external ? target : resolvePart(part, target), external });
  }
  return map;
}

/** Text of one <a:p>: runs, fields and line breaks. */
function paraText(p: Element): string {
  let s = "";
  for (const c of kids(p)) {
    if (c.localName === "r" || c.localName === "fld") s += first(c, "t")?.textContent ?? "";
    else if (c.localName === "br") s += "\n";
  }
  return s;
}

function textBody(body: Element): Block[] {
  return kids(body, "p")
    .map((p): Block => ({ kind: "para", text: paraText(p), level: Number(first(p, "pPr")?.getAttribute("lvl") ?? 0) || 0 }))
    .filter((b) => b.kind === "para" && b.text.trim() !== "");
}

function placeholderType(sp: Element): string | null {
  const ph = first(sp, "ph");
  return ph ? (ph.getAttribute("type") ?? "body") : null;
}

interface Walk {
  title: string;
  blocks: Block[];
  pictures: number;
  charts: number;
  media: number;
  diagrams: string[];
}

/** Walks a shape tree in document order, including groups. */
function walk(tree: Element, out: Walk) {
  for (const el of kids(tree)) {
    switch (el.localName) {
      case "sp": {
        const body = kids(el, "txBody")[0];
        if (!body) break;
        const blocks = textBody(body);
        const type = placeholderType(el);
        if ((type === "title" || type === "ctrTitle") && !out.title) out.title = blocks.map((b) => (b.kind === "para" ? b.text : "")).join(" ").replace(/\s+/g, " ").trim();
        else out.blocks.push(...blocks);
        break;
      }
      case "grpSp":
        walk(el, out);
        break;
      case "pic":
        if (first(el, "videoFile") || first(el, "audioFile") || first(el, "media")) out.media++;
        else out.pictures++;
        break;
      case "graphicFrame": {
        const data = first(el, "graphicData");
        const uri = data?.getAttribute("uri") ?? "";
        const tbl = data && first(data, "tbl");
        if (tbl) {
          const rows = kids(tbl, "tr").map((tr) =>
            kids(tr, "tc")
              .filter((tc) => !tc.getAttribute("hMerge") && !tc.getAttribute("vMerge"))
              .map((tc) => all(tc, "p").map(paraText).join("\n").trim()),
          );
          if (rows.some((r) => r.some((c) => c))) out.blocks.push({ kind: "table", rows });
        } else if (uri.endsWith("/chart")) out.charts++;
        else if (uri.endsWith("/diagram")) {
          const id = data && first(data, "relIds");
          const dm = id && relId(id, "dm");
          if (dm) out.diagrams.push(dm);
        }
        break;
      }
      case "AlternateContent": {
        // Newer content (e.g. 3D models) with a fallback picture; count once.
        const choice = kids(el, "Choice")[0] ?? kids(el, "Fallback")[0];
        if (choice) walk(choice, out);
        break;
      }
    }
  }
}

export const MAX_SLIDES = 2000;

export async function readDeck(bytes: ArrayBuffer | Uint8Array): Promise<Deck> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (e) {
    throw new DeckError("This presentation couldn't be read", `It may be damaged, password-protected or not really a .pptx file. (${e instanceof Error ? e.message : String(e)})`);
  }
  const presText = await read(zip, "ppt/presentation.xml");
  if (!presText) throw new DeckError("This file has no slides", "It's a ZIP archive but not a PowerPoint deck: there's no ppt/presentation.xml inside.");
  const pres = xml(presText);
  const size = first(pres, "sldSz");
  const width = Math.round(Number(size?.getAttribute("cx") ?? 9144000) / EMU_PER_PX);
  const height = Math.round(Number(size?.getAttribute("cy") ?? 6858000) / EMU_PER_PX);
  const presRels = await rels(zip, "ppt/presentation.xml");
  const ids = all(pres, "sldId");
  if (ids.length > MAX_SLIDES) throw new DeckError("This deck is too large to open here", `It has ${ids.length} slides; Crate opens up to ${MAX_SLIDES}.`);

  const slides: SlideOutline[] = [];
  for (const [i, id] of ids.entries()) {
    const rel = presRels.get(relId(id, "id") ?? "");
    const path = rel && !rel.external ? rel.target : null;
    const text = path ? await read(zip, path) : null;
    if (!path || !text) continue;
    const doc = xml(text);
    const root = doc.documentElement;
    const out: Walk = { title: "", blocks: [], pictures: 0, charts: 0, media: 0, diagrams: [] };
    const tree = first(doc, "spTree");
    if (tree) walk(tree, out);
    const r = await rels(zip, path);

    // SmartArt keeps its text in a separate data part.
    for (const dm of out.diagrams) {
      const target = r.get(dm);
      const data = target && !target.external && target.type.endsWith(REL_DIAGRAM_DATA) ? await read(zip, target.target) : null;
      if (!data) continue;
      for (const pt of all(xml(data), "pt")) {
        const t = first(pt, "t");
        if (t) out.blocks.push(...textBody(t));
      }
    }

    let notes = "";
    const notesRel = [...r.values()].find((x) => x.type.endsWith(REL_NOTES) && !x.external);
    const notesText = notesRel ? await read(zip, notesRel.target) : null;
    if (notesText) {
      const body = all(xml(notesText), "sp").find((sp) => placeholderType(sp) === "body");
      const tb = body && kids(body, "txBody")[0];
      if (tb) notes = textBody(tb).map((b) => (b.kind === "para" ? b.text : "")).join("\n");
    }

    slides.push({
      n: i + 1,
      hidden: root.getAttribute("show") === "0",
      title: out.title,
      blocks: out.blocks,
      notes,
      pictures: out.pictures,
      charts: out.charts,
      media: out.media,
      smartArt: out.diagrams.length,
    });
  }
  if (!slides.length) throw new DeckError("This file has no slides", "The deck's slide list is empty or points to missing parts.");
  return { width, height, slides };
}

/** The outline as Markdown, for copying or saving. */
export function outlineMarkdown(deck: Deck, name: string): string {
  const lines = [`# ${name}`, ""];
  for (const s of deck.slides) {
    lines.push(`## ${s.n}. ${s.title || "Untitled slide"}${s.hidden ? " (hidden)" : ""}`, "");
    for (const b of s.blocks) {
      if (b.kind === "para") lines.push(`${"  ".repeat(b.level)}- ${b.text.replace(/\n/g, " ")}`);
      else {
        const esc = (c: string) => c.replace(/\|/g, "\\|").replace(/\n/g, "<br>");
        const [head, ...rest] = b.rows;
        const cols = Math.max(...b.rows.map((r) => r.length));
        const pad = (r: string[]) => [...r, ...Array<string>(cols - r.length).fill("")];
        lines.push("", `| ${pad(head ?? []).map(esc).join(" | ")} |`, `|${" --- |".repeat(cols)}`, ...rest.map((r) => `| ${pad(r).map(esc).join(" | ")} |`), "");
      }
    }
    if (s.notes) lines.push("", ...s.notes.split("\n").map((l) => `> ${l}`));
    lines.push("");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
