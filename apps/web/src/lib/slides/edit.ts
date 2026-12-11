/**
 * Text editing for PowerPoint (.pptx) decks. Only the text of paragraphs that were changed is
 * rewritten, inside the deck's own XML; layout, pictures, animations and everything else in the
 * package are left byte-for-byte as they were.
 */
import JSZip from "jszip";
import { DeckError, resolvePart } from "./outline";

const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

export interface EditPara {
  /** `${part}#${index of the a:p in that part}` */
  key: string;
  text: string;
  level: number;
  /** Paragraphs with fields (slide numbers, dates) are shown but not edited. */
  locked: boolean;
}

export interface EditBox {
  name: string;
  paras: EditPara[];
}

export interface EditSlide {
  n: number;
  boxes: EditBox[];
  /** Speaker notes paragraphs; empty when the slide has no notes page. */
  notes: EditPara[];
  hasNotesPage: boolean;
}

function parse(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new DeckError("This presentation couldn't be edited", "Part of it isn't valid XML.");
  return doc;
}

const children = (el: Element, local: string) => Array.from(el.children).filter((c) => c.localName === local);

function paraText(p: Element): string {
  let s = "";
  for (const c of Array.from(p.children)) {
    if (c.localName === "r" || c.localName === "fld") s += c.getElementsByTagNameNS(A, "t")[0]?.textContent ?? "";
    else if (c.localName === "br") s += "\n";
  }
  return s;
}

async function relsOf(zip: JSZip, part: string): Promise<{ id: string; type: string; target: string }[]> {
  const dir = part.split("/").slice(0, -1).join("/");
  const name = part.split("/").at(-1);
  const text = await zip.file(`${dir}/_rels/${name}.rels`)?.async("string");
  if (!text) return [];
  return Array.from(parse(text).getElementsByTagName("Relationship")).map((r) => ({
    id: r.getAttribute("Id") ?? "",
    type: r.getAttribute("Type") ?? "",
    target: r.getAttribute("TargetMode") === "External" ? "" : resolvePart(part, r.getAttribute("Target") ?? ""),
  }));
}

/** Slide parts in deck order, with their notes parts. */
async function slideParts(zip: JSZip): Promise<{ slide: string; notes: string | null }[]> {
  const pres = await zip.file("ppt/presentation.xml")?.async("string");
  if (!pres) throw new DeckError("This presentation couldn't be edited", "It has no ppt/presentation.xml, so it may not be a PowerPoint file.");
  const rels = new Map((await relsOf(zip, "ppt/presentation.xml")).map((r) => [r.id, r.target]));
  const ids = Array.from(parse(pres).getElementsByTagNameNS(P, "sldId")).map((s) => s.getAttributeNS(R, "id") ?? s.getAttribute("r:id") ?? "");
  const out: { slide: string; notes: string | null }[] = [];
  for (const id of ids) {
    const slide = rels.get(id);
    if (!slide || !zip.file(slide)) continue;
    const notes = (await relsOf(zip, slide)).find((r) => r.type.endsWith("/notesSlide"))?.target ?? null;
    out.push({ slide, notes: notes && zip.file(notes) ? notes : null });
  }
  return out;
}

function boxName(body: Element): string {
  let el: Element | null = body.parentElement;
  while (el && el.localName !== "sp" && el.localName !== "graphicFrame") el = el.parentElement;
  const nv = el?.getElementsByTagNameNS(P, "cNvPr")[0];
  return nv?.getAttribute("name") ?? "Text";
}

function boxesOf(doc: Document, part: string, only?: (body: Element) => boolean): EditBox[] {
  const index = new Map(Array.from(doc.getElementsByTagNameNS(A, "p")).map((p, i) => [p, i]));
  const bodies = [...Array.from(doc.getElementsByTagNameNS(P, "txBody")), ...Array.from(doc.getElementsByTagNameNS(A, "txBody"))];
  // Document order, so boxes read top to bottom as in the file.
  bodies.sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  return bodies
    .filter((b) => !only || only(b))
    .map((body) => ({
      name: boxName(body),
      paras: children(body, "p").map((p) => ({
        key: `${part}#${index.get(p)}`,
        text: paraText(p),
        level: Number(children(p, "pPr")[0]?.getAttribute("lvl") ?? 0) || 0,
        locked: children(p, "fld").length > 0,
      })),
    }))
    .filter((b) => b.paras.length);
}

/** Notes pages hold several placeholders; only the "body" one is the speaker notes. */
const notesBody = (body: Element) => {
  let el: Element | null = body.parentElement;
  while (el && el.localName !== "sp") el = el.parentElement;
  return el?.getElementsByTagNameNS(P, "ph")[0]?.getAttribute("type") === "body";
};

export async function readEditable(bytes: ArrayBuffer | Uint8Array): Promise<EditSlide[]> {
  const zip = await JSZip.loadAsync(bytes);
  const out: EditSlide[] = [];
  for (const [i, { slide, notes }] of (await slideParts(zip)).entries()) {
    const doc = parse(await zip.file(slide)!.async("string"));
    const notesDoc = notes ? parse(await zip.file(notes)!.async("string")) : null;
    out.push({
      n: i + 1,
      boxes: boxesOf(doc, slide),
      notes: notesDoc ? boxesOf(notesDoc, notes!, notesBody).flatMap((b) => b.paras) : [],
      hasNotesPage: notesDoc !== null,
    });
  }
  return out;
}

/** Replaces a paragraph's runs with `text`, using the first run's formatting for all of it. */
function setParaText(doc: Document, p: Element, text: string) {
  const runs = Array.from(p.children).filter((c) => c.localName === "r" || c.localName === "br");
  const style = (runs.find((r) => r.localName === "r")?.getElementsByTagNameNS(A, "rPr")[0] ?? null) as Element | null;
  const end = children(p, "endParaRPr")[0] ?? null;
  for (const r of runs) r.remove();
  const rPr = () => {
    if (style) return style.cloneNode(true) as Element;
    const el = doc.createElementNS(A, "a:rPr");
    for (const at of Array.from(end?.attributes ?? [])) el.setAttribute(at.name, at.value);
    if (!el.hasAttribute("lang")) el.setAttribute("lang", "en-US");
    el.setAttribute("dirty", "0");
    return el;
  };
  text.split("\n").forEach((line, i) => {
    if (i > 0) {
      const br = doc.createElementNS(A, "a:br");
      br.appendChild(rPr());
      p.insertBefore(br, end);
    }
    if (!line) return;
    const r = doc.createElementNS(A, "a:r");
    r.appendChild(rPr());
    const t = doc.createElementNS(A, "a:t");
    t.textContent = line;
    r.appendChild(t);
    p.insertBefore(r, end);
  });
}

/** Writes changed paragraph texts (by key) into a copy of the deck. */
export async function applyTextEdits(bytes: ArrayBuffer | Uint8Array, edits: Record<string, string>): Promise<Uint8Array<ArrayBuffer>> {
  const zip = await JSZip.loadAsync(bytes);
  const byPart = new Map<string, Map<number, string>>();
  for (const [key, text] of Object.entries(edits)) {
    const at = key.lastIndexOf("#");
    const part = key.slice(0, at);
    if (!byPart.has(part)) byPart.set(part, new Map());
    byPart.get(part)!.set(Number(key.slice(at + 1)), text);
  }
  for (const [part, changes] of byPart) {
    const file = zip.file(part);
    if (!file) throw new DeckError("This presentation couldn't be saved", `${part} is missing.`);
    const doc = parse(await file.async("string"));
    const paras = Array.from(doc.getElementsByTagNameNS(A, "p"));
    for (const [i, text] of changes) {
      const p = paras[i];
      if (!p || children(p, "fld").length) continue;
      setParaText(doc, p, text.replace(/\r\n?/g, "\n"));
    }
    zip.file(part, DECL + new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, ""), { createFolders: false });
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }) as Promise<Uint8Array<ArrayBuffer>>;
}

// ---------------------------------------------------------------------------------------------
// Slide order: duplicate, delete and move slides, as in Google Slides' filmstrip.

const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const SLIDE_CT = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";

export type SlideOp = { kind: "move"; from: number; to: number } | { kind: "duplicate"; index: number } | { kind: "delete"; index: number };

const write = (zip: JSZip, part: string, doc: Document) =>
  zip.file(part, DECL + new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, ""), { createFolders: false });
const relsPath = (part: string) => `${part.split("/").slice(0, -1).join("/")}/_rels/${part.split("/").at(-1)}.rels`;

/**
 * Applies one change to the order of slides. Slides are reordered in presentation.xml; a copy gets
 * its own slide part (sharing the original's layout, pictures and media); a deleted slide's part
 * and its speaker notes are removed. Everything else in the package is left as it was.
 */
export async function changeSlides(bytes: ArrayBuffer | Uint8Array, op: SlideOp): Promise<Uint8Array<ArrayBuffer>> {
  const zip = await JSZip.loadAsync(bytes);
  const presText = await zip.file("ppt/presentation.xml")?.async("string");
  const relsText = await zip.file("ppt/_rels/presentation.xml.rels")?.async("string");
  const ctText = await zip.file("[Content_Types].xml")?.async("string");
  if (!presText || !relsText || !ctText) throw new DeckError("This presentation couldn't be changed", "Parts every PowerPoint file has are missing.");
  const pres = parse(presText);
  const rels = parse(relsText);
  const ct = parse(ctText);
  const list = pres.getElementsByTagNameNS(P, "sldIdLst")[0];
  const ids = list ? Array.from(list.children).filter((c) => c.localName === "sldId") : [];
  const rid = (el: Element) => el.getAttributeNS(R, "id") ?? el.getAttribute("r:id") ?? "";
  const relFor = (id: string) => Array.from(rels.getElementsByTagNameNS(PR, "Relationship")).find((r) => r.getAttribute("Id") === id) ?? null;
  const partOf = (el: Element) => resolvePart("ppt/presentation.xml", relFor(rid(el))?.getAttribute("Target") ?? "");

  if (op.kind === "move") {
    const el = ids[op.from];
    if (!el || op.to < 0 || op.to >= ids.length || op.to === op.from) return zip.generateAsync({ type: "uint8array" }) as Promise<Uint8Array<ArrayBuffer>>;
    el.remove();
    const rest = Array.from(list!.children).filter((c) => c.localName === "sldId");
    list!.insertBefore(el, rest[op.to] ?? null);
  } else if (op.kind === "delete") {
    if (ids.length < 2) throw new DeckError("This slide can't be deleted", "A presentation needs at least one slide.");
    const el = ids[op.index];
    if (!el) throw new DeckError("This slide can't be deleted", "It isn't in the presentation.");
    const part = partOf(el);
    const notes = (await relsOf(zip, part)).filter((r) => r.type.endsWith("/notesSlide")).map((r) => r.target);
    el.remove();
    relFor(rid(el))?.remove();
    for (const p of [part, ...notes]) {
      zip.remove(p);
      zip.remove(relsPath(p));
      Array.from(ct.getElementsByTagNameNS(CT, "Override"))
        .filter((o) => o.getAttribute("PartName") === `/${p}`)
        .forEach((o) => o.remove());
    }
  } else {
    const el = ids[op.index];
    if (!el) throw new DeckError("This slide can't be copied", "It isn't in the presentation.");
    const part = partOf(el);
    const src = zip.file(part);
    if (!src) throw new DeckError("This slide can't be copied", `${part} is missing.`);
    let n = 1;
    while (zip.file(`ppt/slides/slide${n}.xml`)) n++;
    const copy = `ppt/slides/slide${n}.xml`;
    zip.file(copy, await src.async("uint8array"), { createFolders: false });
    // The copy shares the original's layout and media but not its notes page, which belongs to one slide.
    const srcRels = await zip.file(relsPath(part))?.async("string");
    if (srcRels) {
      const rd = parse(srcRels);
      Array.from(rd.getElementsByTagNameNS(PR, "Relationship"))
        .filter((r) => (r.getAttribute("Type") ?? "").endsWith("/notesSlide"))
        .forEach((r) => r.remove());
      write(zip, relsPath(copy), rd);
    }
    const override = ct.createElementNS(CT, "Override");
    override.setAttribute("PartName", `/${copy}`);
    override.setAttribute("ContentType", SLIDE_CT);
    ct.documentElement.appendChild(override);
    const used = new Set(Array.from(rels.getElementsByTagNameNS(PR, "Relationship")).map((r) => r.getAttribute("Id")));
    let k = 1;
    while (used.has(`rId${k}`)) k++;
    const rel = rels.createElementNS(PR, "Relationship");
    rel.setAttribute("Id", `rId${k}`);
    rel.setAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide");
    rel.setAttribute("Target", `slides/slide${n}.xml`);
    rels.documentElement.appendChild(rel);
    const nextId = Math.max(255, ...ids.map((i) => Number(i.getAttribute("id")) || 0)) + 1;
    const sld = pres.createElementNS(P, "p:sldId");
    sld.setAttribute("id", String(nextId));
    sld.setAttributeNS(R, "r:id", `rId${k}`);
    list!.insertBefore(sld, el.nextSibling);
  }

  write(zip, "ppt/presentation.xml", pres);
  write(zip, "ppt/_rels/presentation.xml.rels", rels);
  write(zip, "[Content_Types].xml", ct);
  // The slide count shown in file properties.
  const app = await zip.file("docProps/app.xml")?.async("string");
  if (app) {
    const count = Array.from(pres.getElementsByTagNameNS(P, "sldId")).length;
    zip.file("docProps/app.xml", app.replace(/<Slides>\d+<\/Slides>/, `<Slides>${count}</Slides>`), { createFolders: false });
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }) as Promise<Uint8Array<ArrayBuffer>>;
}
