/**
 * Editing a PowerPoint (.pptx) deck in place: moving and formatting what's on a slide, adding
 * text, shapes, pictures, tables and slides, and changing the theme. Every change is made to the
 * deck's own XML, and only the parts that changed are written back, so layouts, charts, media
 * and anything Crate doesn't understand stay as they were.
 */
import JSZip from "jszip";
import { DeckError, resolvePart } from "./outline";
import { matchesIn } from "@/lib/find";
import { chartBook, makeChart, readChart, updateChart, type ChartSpec } from "./charts";
import { pictureCrop, readMotion, writeAnimations, writeCrop, writeTransition, type Animation, type Motion, type Transition } from "./motion";
import { drawOutlines, outlineOf, outlineOfPath, STAND_IN } from "./shapes";
import { A, P, R, CT, PR, DECL, EMU, parse, print, kids, kid, all, relsOf, ridOf, hex, emu, fragment, esc, xfrm } from "./xml";

const PRES = "ppt/presentation.xml";
const TYPES = "[Content_Types].xml";
export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** Parts that differ from the file as it was opened; null means removed. */
export type DeckPatch = Record<string, string | Uint8Array | null>;

export type ObjectKind = "text" | "shape" | "picture" | "line" | "table" | "chart" | "group" | "other";
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}
export interface TextStyle {
  /** Points. */
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
  font: string | null;
  align: "l" | "ctr" | "r" | "just";
  anchor: "t" | "ctr" | "b";
  bullets: "none" | "disc" | "number";
}
export interface SlideObject extends Box {
  id: string;
  kind: ObjectKind;
  name: string;
  /** Words of the box, one line per paragraph; null when it holds no editable text. */
  text: string | null;
  /** A placeholder's hint, such as "Add a title", while it's empty. */
  hint: string | null;
  style: TextStyle | null;
  fill: string | null;
}
export interface StyleChange {
  size?: number;
  /** Adds to the size of every run, for A+ and A−. */
  sizeBy?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  font?: string;
  align?: TextStyle["align"];
  anchor?: TextStyle["anchor"];
  bullets?: TextStyle["bullets"];
  /** Hex without #, or null for none. */
  fill?: string | null;
  line?: string | null;
  lineWidth?: number;
}
/** How a stretch of text looks once everything it inherits is counted in. */
export type RunLook = Pick<TextStyle, "size" | "bold" | "italic" | "underline" | "color" | "font">;
export interface RichRun {
  text: string;
  /** Which run of the slide this came from, so whatever Crate doesn't show (links, language, effects) stays. */
  src: number | null;
  look: RunLook;
  change?: StyleChange;
}
export interface RichPara {
  /** Which paragraph of the box this came from. */
  src: number;
  runs: RichRun[];
  align: TextStyle["align"];
  bullets: TextStyle["bullets"];
  level: number;
  /** Pixels from the left for the text, and for the bullet relative to it. */
  left: number;
  hang: number;
  /** Set when alignment, bullets or level were changed. */
  change?: Pick<StyleChange, "align" | "bullets"> & { level?: number };
  /** The look new words get in an empty paragraph. */
  look: RunLook;
}
export interface RichText {
  paras: RichPara[];
  /** How far PowerPoint has shrunk the words to fit their box. */
  shrink: number;
  /** The words as they were when opened, which every `src` counts from however often they're saved since. */
  source: Element | null;
}
export interface FoundText {
  slide: number;
  object: string;
}
export interface SlideRef {
  part: string;
  hidden: boolean;
}
export interface LayoutRef {
  part: string;
  name: string;
}
export interface DeckTheme {
  id: string;
  name: string;
  /** dk1, lt1, dk2, lt2, accent1…accent6 */
  colors: readonly string[];
  heading: string;
  body: string;
}

export const THEMES: readonly DeckTheme[] = [
  { id: "plain", name: "Plain", colors: ["1F2328", "FFFFFF", "44546A", "E7E6E6", "2F6FED", "E8793A", "7A8594", "F2B632", "3BA2C9", "4FA65B"], heading: "Arial", body: "Arial" },
  { id: "ink", name: "Ink", colors: ["F4F5F7", "14161A", "B9C0CC", "22262E", "6EA8FE", "FFB454", "7EE0B8", "FF7A90", "B79CFF", "5AD1E6"], heading: "Arial", body: "Arial" },
  { id: "paper", name: "Paper", colors: ["2B2620", "FBF7EF", "6B4F3A", "EFE6D6", "B5562B", "3F6B5C", "C99A2E", "7A4B66", "4F6D8F", "8A8F3C"], heading: "Georgia", body: "Georgia" },
  { id: "forest", name: "Forest", colors: ["17301F", "FFFFFF", "24553A", "E6F0E8", "2E7D4F", "A3B763", "D98E32", "4B8F9C", "7C6A4D", "C2554D"], heading: "Trebuchet MS", body: "Trebuchet MS" },
  { id: "ocean", name: "Ocean", colors: ["0B2540", "FFFFFF", "0F4C75", "E3F0F8", "1677B8", "14A3A8", "F2A541", "E4576B", "6C63C7", "5B7C99"], heading: "Verdana", body: "Verdana" },
  { id: "berry", name: "Berry", colors: ["2D1230", "FFFFFF", "6A1B5D", "F7E8F3", "B0277E", "5B3FA8", "E9724C", "F0B429", "2A9D8F", "8D6E97"], heading: "Georgia", body: "Verdana" },
];

const OBJECTS = new Set(["sp", "pic", "cxnSp", "graphicFrame", "grpSp"]);
const treeOf = (doc: Document) => {
  const tree = all(doc, "spTree")[0];
  if (!tree) throw new DeckError("This slide can't be edited", "It has no drawing area.");
  return tree;
};
const objectsIn = (tree: Element) => Array.from(tree.children).filter((c) => OBJECTS.has(c.localName));
const cNvPr = (el: Element) => all(el, "cNvPr")[0] ?? null;
const placeholder = (el: Element) => (el.localName === "sp" || el.localName === "pic" || el.localName === "graphicFrame" ? (all(el.children[0]!, "ph")[0] ?? null) : null);

/** Every object with an id that is unique on the slide, even when the file repeats one. */
function identified(tree: Element): Map<string, Element> {
  const out = new Map<string, Element>();
  for (const el of objectsIn(tree)) {
    const id = cNvPr(el)?.getAttribute("id") ?? "0";
    let key = id;
    for (let n = 2; out.has(key); n++) key = `${id}~${n}`;
    out.set(key, el);
  }
  return out;
}

function nextId(tree: Element): number {
  return Math.max(1, ...all(tree, "cNvPr").map((e) => Number(e.getAttribute("id")) || 0)) + 1;
}

function append(tree: Element, el: Element) {
  tree.insertBefore(el, kid(tree, "extLst"));
}

const phType = (ph: Element) => ph.getAttribute("type") ?? "body";
const family = (type: string) => (type === "ctrTitle" || type === "title" ? "title" : ["dt", "ftr", "sldNum"].includes(type) ? type : "body");

/** The matching placeholder on the layout or master that `ph` takes its place and look from. */
function inheritFrom(doc: Document | null, ph: Element, master: boolean): Element | null {
  if (!doc) return null;
  const list = objectsIn(treeOf(doc)).flatMap((el) => {
    const p = placeholder(el);
    return p ? [{ el, p }] : [];
  });
  const idx = ph.getAttribute("idx");
  const type = phType(ph);
  if (!master && idx !== null) {
    const hit = list.find((x) => x.p.getAttribute("idx") === idx);
    if (hit) return hit.el;
  }
  return (list.find((x) => phType(x.p) === type) ?? list.find((x) => family(phType(x.p)) === family(type)) ?? null)?.el ?? null;
}

function xfrmOf(el: Element): Element | null {
  if (el.localName === "graphicFrame") return kid(el, "xfrm");
  return kid(kid(el, el.localName === "grpSp" ? "grpSpPr" : "spPr"), "xfrm");
}

function boxOf(x: Element | null): Box | null {
  const off = kid(x, "off");
  const ext = kid(x, "ext");
  if (!x || !off || !ext) return null;
  const n = (e: Element, a: string) => (Number(e.getAttribute(a)) || 0) / EMU;
  return { x: n(off, "x"), y: n(off, "y"), w: n(ext, "cx"), h: n(ext, "cy"), rot: (Number(x.getAttribute("rot")) || 0) / 60000 };
}

function writeBox(doc: Document, el: Element, b: Box) {
  let x = xfrmOf(el);
  const before = boxOf(x);
  if (!x) {
    if (el.localName === "graphicFrame") {
      x = doc.createElementNS(P, "p:xfrm");
      el.insertBefore(x, el.children[1] ?? null);
    } else {
      const pr = kid(el, el.localName === "grpSp" ? "grpSpPr" : "spPr");
      if (!pr) return;
      x = doc.createElementNS(A, "a:xfrm");
      pr.insertBefore(x, pr.firstChild);
    }
  }
  const part = (name: string, attrs: Record<string, number>) => {
    let e = kid(x, name);
    if (!e) {
      e = doc.createElementNS(A, `a:${name}`);
      x!.insertBefore(e, name === "off" ? x!.firstChild : (kid(x, "off")?.nextSibling ?? null));
    }
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  };
  // A group's children keep their own coordinates; without these the group would only move.
  if (el.localName === "grpSp" && before && !kid(x, "chOff")) {
    for (const [name, a, c] of [["chOff", "x", "y"], ["chExt", "cx", "cy"]] as const) {
      const e = doc.createElementNS(A, `a:${name}`);
      e.setAttribute(a, String(emu(name === "chOff" ? before.x : before.w)));
      e.setAttribute(c, String(emu(name === "chOff" ? before.y : before.h)));
      x.appendChild(e);
    }
  }
  part("off", { x: emu(b.x), y: emu(b.y) });
  part("ext", { cx: Math.max(0, emu(b.w)), cy: Math.max(0, emu(b.h)) });
  const rot = Math.round((((b.rot % 360) + 360) % 360) * 60000);
  if (rot) x.setAttribute("rot", String(rot));
  else x.removeAttribute("rot");
  // A table's size is the sum of its columns and rows.
  const tbl = el.localName === "graphicFrame" ? all(el, "tbl")[0] : null;
  if (tbl && before && before.w > 0 && before.h > 0) {
    const scale = (e: Element, a: string, k: number) => Math.abs(k - 1) > 0.001 && e.setAttribute(a, String(Math.max(1, Math.round((Number(e.getAttribute(a)) || 0) * k))));
    for (const c of all(tbl, "gridCol")) scale(c, "w", b.w / before.w);
    for (const r of kids(tbl, "tr")) scale(r, "h", b.h / before.h);
  }
}

// ---------------------------------------------------------------------------------------------
// Text

const bodyOf = (el: Element) => (el.localName === "sp" ? kid(el, "txBody") : null);

/** A shape's text body, made when it has none. */
function textBody(doc: Document, el: Element): Element {
  const body = bodyOf(el);
  if (body) return body;
  const made = fragment(doc, '<p:txBody><a:bodyPr wrap="square" rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/></a:p></p:txBody>');
  el.insertBefore(made, kid(el, "extLst"));
  return made;
}
const paragraphs = (el: Element) => all(el, "p").filter((e) => e.namespaceURI === A);

function paraText(p: Element): string {
  let s = "";
  for (const c of Array.from(p.children)) {
    if (c.localName === "r" || c.localName === "fld") s += kid(c, "t")?.textContent ?? "";
    else if (c.localName === "br") s += "\n";
  }
  return s;
}

/** Gives `p` new words, all in the formatting its first run had. */
function writePara(doc: Document, p: Element, text: string) {
  const runs = kids(p, "r", "br", "fld");
  const end = kid(p, "endParaRPr");
  const look = kid(runs.find((r) => r.localName !== "br") ?? null, "rPr") ?? end;
  const rPr = () => {
    const e = doc.createElementNS(A, "a:rPr");
    for (const at of Array.from(look?.attributes ?? [])) if (at.name !== "err") e.setAttribute(at.name, at.value);
    for (const c of Array.from(look?.children ?? [])) if (c.localName !== "hlinkClick") e.appendChild(c.cloneNode(true));
    if (!e.hasAttribute("lang")) e.setAttribute("lang", "en-US");
    return e;
  };
  // An emptied paragraph remembers its look, so typing again later matches.
  if (!text && look && look !== end) {
    const keep = doc.createElementNS(A, "a:endParaRPr");
    const from = rPr();
    for (const at of Array.from(from.attributes)) keep.setAttribute(at.name, at.value);
    keep.append(...Array.from(from.children));
    end?.remove();
    p.appendChild(keep);
  }
  runs.forEach((r) => r.remove());
  const before = kid(p, "endParaRPr");
  text.split("\n").forEach((line, i) => {
    if (i) {
      const br = doc.createElementNS(A, "a:br");
      br.appendChild(rPr());
      p.insertBefore(br, before);
    }
    if (!line) return;
    const r = doc.createElementNS(A, "a:r");
    const t = doc.createElementNS(A, "a:t");
    t.textContent = line;
    r.append(rPr(), t);
    p.insertBefore(r, before);
  });
}

/**
 * Puts `text` into a text body. Paragraphs whose words didn't change are left alone, so mixed
 * formatting elsewhere in the box survives an edit.
 */
export function writeBody(doc: Document, body: Element, text: string) {
  const paras = kids(body, "p");
  const old = paras.map(paraText);
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (old.join("\n") === lines.join("\n")) return;
  const heights = old.map((t) => t.split("\n").length);
  if (heights.reduce((a, b) => a + b, 0) === lines.length) {
    let at = 0;
    paras.forEach((p, i) => {
      const next = lines.slice(at, (at += heights[i]!)).join("\n");
      if (next !== old[i]) writePara(doc, p, next);
    });
    return;
  }
  let head = 0;
  let used = 0;
  while (head < paras.length && lines.slice(used, used + heights[head]!).join("\n") === old[head] && used + heights[head]! <= lines.length) used += heights[head++]!;
  let tail = paras.length;
  let left = lines.length;
  while (tail > head && left - heights[tail - 1]! >= used && lines.slice(left - heights[tail - 1]!, left).join("\n") === old[tail - 1]) left -= heights[--tail]!;
  const middle = lines.slice(used, left);
  const spare = paras.slice(head, tail);
  const after = paras[tail] ?? null;
  const model = spare.at(-1) ?? paras[head - 1] ?? paras[tail] ?? null;
  middle.forEach((line, i) => {
    let p = spare[i];
    if (!p) {
      p = model ? (model.cloneNode(true) as Element) : doc.createElementNS(A, "a:p");
      body.insertBefore(p, after);
    }
    if (paraText(p) !== line || !spare[i]) writePara(doc, p, line);
  });
  spare.slice(middle.length).forEach((p) => p.remove());
  if (!kids(body, "p").length) body.appendChild(doc.createElementNS(A, "a:p"));
}

const FILLS = ["noFill", "solidFill", "gradFill", "blipFill", "pattFill", "grpFill"];
const solid = (doc: Document, color: string) => fragment(doc, `<a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>`);

function setRunLook(doc: Document, r: Element, c: StyleChange, size: number) {
  if (c.size !== undefined || c.sizeBy !== undefined) {
    const now = Number(r.getAttribute("sz")) / 100 || size;
    r.setAttribute("sz", String(Math.round(Math.min(400, Math.max(1, c.size ?? now + c.sizeBy!)) * 100)));
  }
  if (c.bold !== undefined) r.setAttribute("b", c.bold ? "1" : "0");
  if (c.italic !== undefined) r.setAttribute("i", c.italic ? "1" : "0");
  if (c.underline !== undefined) r.setAttribute("u", c.underline ? "sng" : "none");
  if (c.color !== undefined) {
    kids(r, ...FILLS).forEach((e) => e.remove());
    const ln = kid(r, "ln");
    r.insertBefore(solid(doc, c.color), ln ? ln.nextSibling : r.firstChild);
  }
  if (c.font !== undefined) {
    kids(r, "latin", "ea", "cs", "sym").forEach((e) => e.remove());
    const next = kids(r, "hlinkClick", "hlinkMouseOver", "rtl", "extLst")[0] ?? null;
    for (const n of ["latin", "cs"]) {
      const f = doc.createElementNS(A, `a:${n}`);
      f.setAttribute("typeface", c.font);
      r.insertBefore(f, next);
    }
  }
}

const RUN_KEYS = ["size", "sizeBy", "bold", "italic", "underline", "color", "font"] as const;

function setParaLook(doc: Document, p: Element, c: Pick<StyleChange, "align" | "bullets">) {
  if (c.align === undefined && c.bullets === undefined) return;
  let pPr = kid(p, "pPr");
  if (!pPr) {
    pPr = doc.createElementNS(A, "a:pPr");
    p.insertBefore(pPr, p.firstChild);
  }
  if (c.align !== undefined) pPr.setAttribute("algn", c.align);
  if (c.bullets !== undefined) {
    Array.from(pPr.children)
      .filter((e) => e.localName.startsWith("bu"))
      .forEach((e) => e.remove());
    const next = kids(pPr, "tabLst", "defRPr", "extLst")[0] ?? null;
    const add = (xml: string) => pPr!.insertBefore(fragment(doc, xml), next);
    const level = Number(pPr.getAttribute("lvl")) || 0;
    if (c.bullets === "none") {
      add("<a:buNone/>");
      pPr.setAttribute("marL", String(level * 457200));
      pPr.setAttribute("indent", "0");
    } else {
      add(c.bullets === "disc" ? '<a:buFont typeface="Arial"/>' : '<a:buFont typeface="+mj-lt"/>');
      add(c.bullets === "disc" ? '<a:buChar char="•"/>' : '<a:buAutoNum type="arabicPeriod"/>');
      pPr.setAttribute("marL", String(342900 + level * 457200));
      pPr.setAttribute("indent", "-342900");
    }
  }
}

function setTextLook(doc: Document, el: Element, c: StyleChange, size: number) {
  for (const p of all(el, "p").filter((e) => e.namespaceURI === A)) {
    if (RUN_KEYS.some((k) => c[k] !== undefined)) {
      for (const r of kids(p, "r", "br", "fld")) {
        let pr = kid(r, "rPr");
        if (!pr) {
          pr = doc.createElementNS(A, "a:rPr");
          pr.setAttribute("lang", "en-US");
          r.insertBefore(pr, r.firstChild);
        }
        setRunLook(doc, pr, c, size);
      }
      let end = kid(p, "endParaRPr");
      if (!end) {
        end = doc.createElementNS(A, "a:endParaRPr");
        end.setAttribute("lang", "en-US");
        p.appendChild(end);
      }
      setRunLook(doc, end, c, size);
    }
    setParaLook(doc, p, c);
  }
  if (c.anchor !== undefined) for (const b of all(el, "bodyPr")) b.setAttribute("anchor", c.anchor);
}

function setShapeLook(doc: Document, el: Element, c: StyleChange) {
  if (el.localName !== "sp" && el.localName !== "cxnSp" && el.localName !== "pic") return;
  const pr = kid(el, "spPr");
  if (!pr) return;
  if (c.fill !== undefined && el.localName === "sp") {
    kids(pr, ...FILLS).forEach((e) => e.remove());
    const at = kids(pr, "custGeom", "prstGeom").at(-1) ?? kid(pr, "xfrm");
    pr.insertBefore(c.fill === null ? doc.createElementNS(A, "a:noFill") : solid(doc, c.fill), at ? at.nextSibling : pr.firstChild);
  }
  if (c.line !== undefined || c.lineWidth !== undefined) {
    let ln = kid(pr, "ln");
    if (!ln) {
      ln = doc.createElementNS(A, "a:ln");
      const at = kids(pr, "xfrm", "custGeom", "prstGeom", ...FILLS).at(-1);
      pr.insertBefore(ln, at ? at.nextSibling : pr.firstChild);
    }
    if (c.lineWidth !== undefined) ln.setAttribute("w", String(Math.round(c.lineWidth * 12700)));
    if (c.line !== undefined) {
      kids(ln, ...FILLS).forEach((e) => e.remove());
      ln.insertBefore(c.line === null ? doc.createElementNS(A, "a:noFill") : solid(doc, c.line), ln.firstChild);
      if (c.line !== null && !ln.hasAttribute("w")) ln.setAttribute("w", "19050");
    }
  }
}

// ---------------------------------------------------------------------------------------------
// What a text box takes from its layout and master

interface Around {
  layout: Document | null;
  master: Document | null;
  pres: Document | null;
  theme: { heading: string; body: string; colors: Record<string, string> };
}

const LEVELS = Array.from({ length: 9 }, (_, i) => `lvl${i + 1}pPr`);

/** Paragraph defaults for each level, nearest first: the box, its layout, its master, the deck. */
function levelSources(el: Element, around: Around): Element[] {
  const ph = placeholder(el);
  const own = kid(bodyOf(el), "lstStyle");
  const styles: (Element | null)[] = [own];
  if (ph) {
    styles.push(kid(bodyOf(inheritFrom(around.layout, ph, false) ?? el), "lstStyle"), kid(bodyOf(inheritFrom(around.master, ph, true) ?? el), "lstStyle"));
    const tx = around.master ? all(around.master, "txStyles")[0] : null;
    const f = family(phType(ph));
    styles.push(kid(tx, f === "title" ? "titleStyle" : f === "body" ? "bodyStyle" : "otherStyle"));
  } else if (around.pres) styles.push(all(around.pres, "defaultTextStyle")[0] ?? null);
  return styles.filter((s): s is Element => s !== null);
}

/** Copies what `from` sets and `to` doesn't. */
function fillIn(to: Element, from: Element) {
  for (const at of Array.from(from.attributes)) if (!to.hasAttribute(at.name)) to.setAttribute(at.name, at.value);
  const group = (n: string) => (FILLS.includes(n) ? "fill" : ["buNone", "buChar", "buAutoNum", "buBlip"].includes(n) ? "bullet" : n);
  const have = new Map(Array.from(to.children).map((c) => [group(c.localName), c]));
  for (const c of Array.from(from.children)) {
    const mine = have.get(group(c.localName));
    if (!mine) to.appendChild(to.ownerDocument.importNode(c, true));
    else if (c.localName === "defRPr") fillIn(mine, c);
  }
}

function mergedLevels(doc: Document, el: Element, around: Around): Element {
  const out = doc.createElementNS(A, "a:lstStyle");
  for (const src of levelSources(el, around))
    for (const name of LEVELS) {
      const from = kid(src, name);
      if (!from) continue;
      const to = kid(out, name);
      if (to) fillIn(to, from);
      else out.appendChild(doc.importNode(from, true));
    }
  return out;
}

function mergedBodyPr(doc: Document, el: Element, around: Around): Element {
  const out = (kid(bodyOf(el), "bodyPr")?.cloneNode(true) as Element | undefined) ?? doc.createElementNS(A, "a:bodyPr");
  const ph = placeholder(el);
  if (ph)
    for (const src of [inheritFrom(around.layout, ph, false), inheritFrom(around.master, ph, true)]) {
      const from = kid(src && bodyOf(src), "bodyPr");
      if (from) fillIn(out, from);
    }
  return out;
}

const isOn = (v: string | null | undefined) => v === "1" || v === "true";

function colorIn(el: Element | null | undefined, around: Around): string | null {
  const c = el?.children[0];
  if (!c) return null;
  if (c.localName === "srgbClr") return `#${c.getAttribute("val")}`;
  if (c.localName === "sysClr") return `#${c.getAttribute("lastClr") ?? "000000"}`;
  if (c.localName !== "schemeClr") return null;
  const v = c.getAttribute("val") ?? "";
  const key = ({ tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" } as Record<string, string>)[v] ?? v;
  return around.theme.colors[key] ?? null;
}

function realFont(name: string | null | undefined, around: Around): string | null {
  if (!name) return null;
  return name.startsWith("+mj") ? around.theme.heading : name.startsWith("+mn") ? around.theme.body : name;
}

function styleOf(el: Element, around: Around): TextStyle | null {
  const body = bodyOf(el);
  if (!body) {
    if (!all(el, "tbl").length) return null;
    const r = all(el, "rPr")[0];
    return { size: (Number(r?.getAttribute("sz")) || 1800) / 100, bold: isOn(r?.getAttribute("b")), italic: isOn(r?.getAttribute("i")), underline: (r?.getAttribute("u") ?? "none") !== "none", color: colorIn(kid(r, "solidFill"), around), font: realFont(kid(r, "latin")?.getAttribute("typeface"), around), align: "l", anchor: "t", bullets: "none" };
  }
  const levels = mergedLevels(el.ownerDocument, el, around);
  const p = kids(body, "p").find((x) => paraText(x)) ?? kid(body, "p");
  const pPr = kid(p, "pPr");
  const level = kid(levels, LEVELS[Number(pPr?.getAttribute("lvl")) || 0]!);
  const def = kid(level, "defRPr");
  const r = kid(p ? kids(p, "r", "fld")[0] : null, "rPr") ?? kid(p, "endParaRPr");
  const attr = (n: string) => r?.getAttribute(n) ?? def?.getAttribute(n) ?? null;
  const bp = mergedBodyPr(el.ownerDocument, el, around);
  const anchor = bp.getAttribute("anchor");
  return {
    size: (Number(attr("sz")) || 1800) / 100,
    bold: isOn(attr("b")),
    italic: isOn(attr("i")),
    underline: (attr("u") ?? "none") !== "none",
    color: colorIn(kid(r, "solidFill") ?? kid(def, "solidFill"), around) ?? colorIn(all(kid(el, "style") ?? el.ownerDocument.createElement("x"), "fontRef")[0], around) ?? around.theme.colors.dk1 ?? null,
    font: realFont(kid(r, "latin")?.getAttribute("typeface") ?? kid(def, "latin")?.getAttribute("typeface"), around) ?? around.theme.body,
    align: alignOf(pPr?.getAttribute("algn") ?? level?.getAttribute("algn") ?? null),
    anchor: anchor === "ctr" || anchor === "b" ? anchor : "t",
    bullets: bulletOf(pPr) ?? bulletOf(level) ?? "none",
  };
}

const bulletOf = (e: Element | null) => (!e ? null : kid(e, "buNone") ? "none" : kid(e, "buAutoNum") ? "number" : kid(e, "buChar") ? "disc" : null);
const alignOf = (v: string | null): TextStyle["align"] => (v === "ctr" || v === "r" ? v : v?.startsWith("just") ? "just" : "l");

/** A box's text with the look of every run, for typing and formatting right on the slide. */
function readRich(el: Element, around: Around): RichText | null {
  const body = bodyOf(el);
  if (!body) return null;
  const levels = mergedLevels(el.ownerDocument, el, around);
  const shapeColor = colorIn(all(kid(el, "style") ?? el.ownerDocument.createElement("x"), "fontRef")[0], around);
  let n = 0;
  const paras = kids(body, "p").map((p, src): RichPara => {
    const pPr = kid(p, "pPr");
    const level = Math.min(8, Number(pPr?.getAttribute("lvl")) || 0);
    const lv = kid(levels, LEVELS[level]!);
    const def = kid(lv, "defRPr");
    const look = (r: Element | null): RunLook => {
      const at = (k: string) => r?.getAttribute(k) ?? def?.getAttribute(k) ?? null;
      return {
        size: (Number(at("sz")) || 1800) / 100,
        bold: isOn(at("b")),
        italic: isOn(at("i")),
        underline: (at("u") ?? "none") !== "none",
        color: colorIn(kid(r, "solidFill") ?? kid(def, "solidFill"), around) ?? shapeColor ?? around.theme.colors.dk1 ?? null,
        font: realFont(kid(r, "latin")?.getAttribute("typeface") ?? kid(def, "latin")?.getAttribute("typeface"), around) ?? around.theme.body,
      };
    };
    const runs = kids(p, "r", "br", "fld").map((r): RichRun => ({ text: r.localName === "br" ? "\n" : (kid(r, "t")?.textContent ?? ""), src: n++, look: look(kid(r, "rPr")) }));
    const px = (k: string) => (Number(pPr?.getAttribute(k) ?? lv?.getAttribute(k)) || 0) / EMU;
    return { src, runs, align: alignOf(pPr?.getAttribute("algn") ?? lv?.getAttribute("algn") ?? null), bullets: bulletOf(pPr) ?? bulletOf(lv) ?? "none", level, left: px("marL"), hang: px("indent"), look: runs.at(-1)?.look ?? look(kid(p, "endParaRPr")) };
  });
  return { source: body, paras, shrink: (Number(kid(mergedBodyPr(el.ownerDocument, el, around), "normAutofit")?.getAttribute("fontScale")) || 100000) / 100000 };
}

function writeRich(doc: Document, body: Element, paras: RichPara[], source: Element) {
  const olds = kids(source, "p").map((p) => doc.importNode(p, true));
  const runs = olds.flatMap((p) => kids(p, "r", "br", "fld"));
  const firstOf = olds.map((p) => runs.indexOf(kids(p, "r", "br", "fld")[0]!));
  const made = paras.map((q) => {
    const old = olds[q.src] ?? olds.at(-1) ?? null;
    const p = doc.createElementNS(A, "a:p");
    const pPr = kid(old, "pPr");
    if (pPr) p.appendChild(pPr.cloneNode(true));
    if (q.change) {
      if (q.change.level !== undefined) {
        const own = kid(p, "pPr") ?? p.insertBefore(doc.createElementNS(A, "a:pPr"), p.firstChild);
        // The new level brings its own indent.
        for (const k of ["marL", "indent"]) own.removeAttribute(k);
        if (q.level) own.setAttribute("lvl", String(q.level));
        else own.removeAttribute("lvl");
      }
      setParaLook(doc, p, q.change);
    }
    /** The run's own properties, from where it came from or else from a neighbour. */
    const rPr = (r: { src: number | null; look: RunLook; change?: StyleChange }, name = "a:rPr") => {
      const e = doc.createElementNS(A, name);
      const near = r.src !== null ? runs[r.src] : runs[firstOf[q.src] ?? -1];
      const from = kid(near ?? null, "rPr") ?? (near ? null : kid(old, "endParaRPr"));
      for (const at of Array.from(from?.attributes ?? [])) if (at.name !== "err") e.setAttribute(at.name, at.value);
      for (const c of Array.from(from?.children ?? [])) if (r.src !== null || c.localName !== "hlinkClick") e.appendChild(c.cloneNode(true));
      if (!e.hasAttribute("lang")) e.setAttribute("lang", "en-US");
      if (r.change) setRunLook(doc, e, r.change, r.look.size);
      return e;
    };
    for (const r of q.runs) {
      const was = r.src === null ? null : runs[r.src];
      if (was?.localName === "fld" && kid(was, "t")?.textContent === r.text) {
        const f = was.cloneNode(true) as Element;
        if (r.change) {
          kid(f, "rPr")?.remove();
          f.insertBefore(rPr(r), f.firstChild);
        }
        p.appendChild(f);
        continue;
      }
      r.text.split("\n").forEach((line, i) => {
        if (i) {
          const br = doc.createElementNS(A, "a:br");
          br.appendChild(rPr(r));
          p.appendChild(br);
        }
        if (!line) return;
        const e = doc.createElementNS(A, "a:r");
        const t = doc.createElementNS(A, "a:t");
        t.textContent = line;
        e.append(rPr(r), t);
        p.appendChild(e);
      });
    }
    const last = q.runs.at(-1);
    const end = kid(old, "endParaRPr");
    // An emptied paragraph remembers its look, so typing again later matches.
    if (!q.runs.some((r) => r.text)) p.appendChild(rPr(last ?? { src: null, look: q.look }, "a:endParaRPr"));
    else if (end) p.appendChild(end.cloneNode(true));
    return p;
  });
  kids(body, "p").forEach((p) => p.remove());
  body.append(...(made.length ? made : [doc.createElementNS(A, "a:p")]));
}

/** Replaces matches inside one paragraph; each takes the look of the words it starts in. Returns how many. */
function replaceIn(p: Element, re: RegExp, to: string, only: number | null): number {
  const cells = kids(p, "r", "br", "fld").map((r) => ({ t: r.localName === "br" ? null : kid(r, "t"), text: r.localName === "br" ? "\n" : (kid(r, "t")?.textContent ?? "") }));
  const found = matchesIn(cells.map((c) => c.text).join(""), re);
  const pick = only === null ? found : found.slice(only, only + 1);
  for (const [a, b] of [...pick].reverse()) {
    let at = 0;
    let put = false;
    for (const c of cells) {
      const from = Math.max(a - at, 0);
      const end = Math.min(b - at, c.text.length);
      at += c.text.length;
      if (from >= end || !c.t) continue;
      c.text = c.text.slice(0, from) + (put ? "" : to) + c.text.slice(end);
      put = true;
      c.t.textContent = c.text;
    }
  }
  return found.length;
}

/**
 * The preview library reads text defaults only from the box itself and draws neither italics nor
 * underlines. This writes the inherited look into a throwaway copy of the slide, and marks
 * slanted and underlined runs in their font name for `finishHtml` to turn into CSS.
 */
function bake(doc: Document, around: Around): Baked {
  const outlines: string[] = [];
  const rows = all(doc, "tr").map((r) => Math.round((Number(r.getAttribute("h")) || 0) / EMU));
  for (const el of all(doc, "sp")) {
    const pr = kid(el, "spPr");
    let g = kid(pr, "prstGeom");
    if (g?.getAttribute("prst") === "line") {
      // Some apps write a line as a shape; the library only draws connectors as lines.
      const line = doc.createElementNS(P, "p:cxnSp");
      line.append(...Array.from(el.childNodes));
      el.replaceWith(line);
      g.setAttribute("prst", "straightConnector1");
      continue;
    }
    plainFill(doc, el, pr);
    const own = kid(pr, "custGeom");
    const ext = kid(kid(pr, "xfrm"), "ext");
    const points = g ? outlineOf(g.getAttribute("prst") ?? "") : own ? outlineOfPath(own, { w: Number(ext?.getAttribute("cx")) || 0, h: Number(ext?.getAttribute("cy")) || 0 }) : null;
    if (!points) continue;
    if (own) {
      g = fragment(doc, '<a:prstGeom prst="star5"><a:avLst/></a:prstGeom>');
      own.replaceWith(g);
    }
    if (!g) continue;
    g.setAttribute("prst", STAND_IN);
    outlines.push(points);
  }
  for (const sp of all(doc, "sp")) {
    const body = bodyOf(sp);
    if (!body) continue;
    const levels = mergedLevels(doc, sp, around);
    const bp = mergedBodyPr(doc, sp, around);
    for (const [k, v] of [["lIns", "91440"], ["tIns", "45720"], ["rIns", "91440"], ["bIns", "45720"]] as const) if (!bp.hasAttribute(k)) bp.setAttribute(k, v);
    kid(body, "lstStyle")?.remove();
    kid(body, "bodyPr")?.remove();
    body.insertBefore(levels, body.firstChild);
    body.insertBefore(bp, body.firstChild);
    const ph = placeholder(sp);
    if (ph && ["body", null].includes(ph.getAttribute("type"))) {
      // The library puts a bullet on every line of a "body" box, even where the slide has none.
      const pr = kid(sp, "spPr");
      const from = xfrmOf(sp) ? null : (xfrmOf(inheritFrom(around.layout, ph, false) ?? sp) ?? xfrmOf(inheritFrom(around.master, ph, true) ?? sp));
      if (pr && from) pr.insertBefore(doc.importNode(from, true), pr.firstChild);
      if (pr && xfrmOf(sp)) ph.setAttribute("type", "obj");
    }
    const shrink = (Number(kid(bp, "normAutofit")?.getAttribute("fontScale")) || 100000) / 100000;
    for (const p of kids(body, "p")) {
      let pPr = kid(p, "pPr");
      if (!pPr) {
        pPr = doc.createElementNS(A, "a:pPr");
        p.insertBefore(pPr, p.firstChild);
      }
      const level = kid(levels, LEVELS[Number(pPr.getAttribute("lvl")) || 0]!);
      if (!pPr.hasAttribute("algn")) pPr.setAttribute("algn", level?.getAttribute("algn") ?? "l");
      if (!kids(p, "r", "fld", "br").length) {
        // An empty line has no bullet, but it does take up its height.
        const end = kid(p, "endParaRPr");
        const gap = fragment(doc, "<a:r><a:rPr/><a:t>\u200b</a:t></a:r>");
        if (end?.hasAttribute("sz")) gap.firstElementChild!.setAttribute("sz", end.getAttribute("sz")!);
        p.insertBefore(gap, end);
        kids(pPr, "buNone", "buChar", "buAutoNum", "buBlip").forEach((e) => e.remove());
        pPr.insertBefore(doc.createElementNS(A, "a:buNone"), kids(pPr, "tabLst", "defRPr", "extLst")[0] ?? null);
      }
      const def = kid(level, "defRPr");
      for (const r of kids(p, "r", "fld", "br")) {
        let pr = kid(r, "rPr");
        if (!pr) {
          pr = doc.createElementNS(A, "a:rPr");
          r.insertBefore(pr, r.firstChild);
        }
        const get = (n: string) => pr!.getAttribute(n) ?? def?.getAttribute(n) ?? null;
        if (shrink !== 1) pr.setAttribute("sz", String(Math.round((Number(get("sz")) || 1800) * shrink)));
        const latin = kid(pr, "latin");
        const name = realFont(latin?.getAttribute("typeface") ?? kid(def, "latin")?.getAttribute("typeface"), around) ?? around.theme.body;
        const marks = `${isOn(get("i")) ? " CrateSlant" : ""}${(get("u") ?? "none") !== "none" ? " CrateLine" : ""}`;
        latin?.remove();
        const f = doc.createElementNS(A, "a:latin");
        f.setAttribute("typeface", name + marks);
        pr.appendChild(f);
      }
    }
  }
  return { outlines, rows };
}

/** The library takes an outline's colour for the fill of a box that has none; this says the fill outright. */
function plainFill(doc: Document, el: Element, pr: Element | null) {
  if (!pr) return;
  // Office keeps the colour a box had before its fill was turned off in here.
  kid(pr, "extLst")?.remove();
  const fill = kids(pr, ...FILLS)[0];
  const stops = fill?.localName === "gradFill" ? all(fill, "gs") : [];
  const middle = stops[Math.floor(stops.length / 2)]?.firstElementChild;
  if (middle) {
    // Gradients aren't drawn; the middle colour is closer than none.
    const flat = doc.createElementNS(A, "a:solidFill");
    flat.append(middle.cloneNode(true));
    fill!.replaceWith(flat);
    return;
  }
  const ln = kid(pr, "ln");
  if (!ln || !kid(ln, "solidFill")) return;
  if (fill && fill.localName !== "noFill") return;
  const ref = kid(kid(el, "style"), "fillRef");
  const themed = !fill && (ref?.getAttribute("idx") ?? "0") !== "0" ? ref!.firstElementChild : null;
  const solid = fragment(doc, '<a:solidFill><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:solidFill>');
  if (themed) solid.replaceChildren(themed.cloneNode(true));
  if (fill) fill.replaceWith(solid);
  else pr.insertBefore(solid, ln);
}

interface Baked {
  outlines: string[];
  /** Heights of every table row on the slide, in order. */
  rows: number[];
}

function finishHtml(html: string, { outlines, rows }: Baked): string {
  let row = 0;
  // Shapes fill their box whatever its proportions, rows keep their heights, and long chart labels aren't cut off.
  const drawn = drawOutlines(html, outlines)
    .replaceAll('<svg viewBox="0 0 100 100"', '<svg preserveAspectRatio="none" viewBox="0 0 100 100"')
    .replace(/<tr(?=[ >])/g, () => `<tr height="${rows[row++] || 1}"`)
    .replaceAll("></td>", ">&nbsp;</td>")
    .replace(/<svg width=/g, '<svg overflow="visible" width=');
  return drawn.replace(/font-family:([^;"]*)/g, (whole, names: string) => {
    if (!/Crate(Slant|Line)/.test(names)) return whole;
    return `font-family:${names.replace(/ Crate(Slant|Line)/g, "")}${names.includes("CrateSlant") ? ";font-style:italic" : ""}${names.includes("CrateLine") ? ";text-decoration:underline" : ""}`;
  });
}

// ---------------------------------------------------------------------------------------------

const HINTS: Record<string, string> = { title: "Add a title", ctrTitle: "Add a title", subTitle: "Add a subtitle", pic: "Picture area", tbl: "Table area", chart: "Chart area" };
const HISTORY = 100;
const CHART = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const PIC_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpeg", "image/gif": "gif" };

export interface Clipping {
  slide: string;
  items: { el: Element; box: Box }[];
  rels: Map<string, { type: string; target: string }>;
}

export type SlideOp = { kind: "move"; from: number; to: number } | { kind: "duplicate"; index: number } | { kind: "delete"; index: number };

export class DeckStudio {
  private patch: DeckPatch = {};
  private past: DeckPatch[] = [];
  private future: DeckPatch[] = [];
  private around = new Map<string, Around>();
  private constructor(private readonly zip: JSZip) {}

  static async open(bytes: ArrayBuffer | Uint8Array | Blob, patch: DeckPatch = {}): Promise<DeckStudio> {
    const s = new DeckStudio(await JSZip.loadAsync(bytes));
    s.patch = { ...patch };
    if (!s.has(PRES) || !s.has(TYPES)) throw new DeckError("This presentation couldn't be edited", "Parts every PowerPoint file has are missing.");
    return s;
  }

  get changes(): DeckPatch {
    return this.patch;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  undo() {
    const p = this.past.pop();
    if (!p) return;
    this.future.push(this.patch);
    this.patch = p;
    this.around.clear();
  }
  redo() {
    const p = this.future.pop();
    if (!p) return;
    this.past.push(this.patch);
    this.patch = p;
    this.around.clear();
  }

  private has(part: string) {
    return part in this.patch ? this.patch[part] !== null : this.zip.file(part) !== null;
  }
  private async text(part: string): Promise<string | null> {
    if (part in this.patch) {
      const v = this.patch[part];
      return typeof v === "string" ? v : null;
    }
    return (await this.zip.file(part)?.async("string")) ?? null;
  }
  private async doc(part: string): Promise<Document> {
    const t = await this.text(part);
    if (t === null) throw new DeckError("This presentation couldn't be edited", `${part} is missing.`);
    return parse(t);
  }
  private async docOr(part: string | null | undefined): Promise<Document | null> {
    const t = part ? await this.text(part) : null;
    return t === null ? null : parse(t);
  }
  private async rels(part: string): Promise<{ id: string; type: string; target: string }[]> {
    const d = await this.docOr(relsOf(part));
    return d
      ? all(d, "Relationship")
          .filter((r) => r.getAttribute("TargetMode") !== "External")
          .map((r) => ({ id: r.getAttribute("Id") ?? "", type: r.getAttribute("Type") ?? "", target: resolvePart(part, r.getAttribute("Target") ?? "") }))
      : [];
  }
  private async related(part: string, type: string) {
    return (await this.rels(part)).find((r) => r.type.endsWith(`/${type}`))?.target ?? null;
  }

  /** One undoable step: everything `fn` writes, or nothing if it fails. */
  private async step<T>(fn: (w: { put: (part: string, v: Document | string | Uint8Array | null) => void }) => Promise<T>): Promise<T> {
    const before = this.patch;
    this.patch = { ...before };
    try {
      const out = await fn({ put: (part, v) => void (this.patch[part] = v !== null && typeof v === "object" && "documentElement" in v ? print(v) : v) });
      this.past.push(before);
      if (this.past.length > HISTORY) this.past.shift();
      this.future = [];
      this.around.clear();
      return out;
    } catch (e) {
      this.patch = before;
      throw e;
    }
  }

  private edit<T>(slide: string, fn: (doc: Document, tree: Element) => Promise<T> | T): Promise<T> {
    return this.step(async ({ put }) => {
      const doc = await this.doc(slide);
      const out = await fn(doc, treeOf(doc));
      put(slide, doc);
      return out;
    });
  }

  // --- reading

  async size(): Promise<{ width: number; height: number }> {
    const s = all(await this.doc(PRES), "sldSz")[0];
    return { width: Math.round((Number(s?.getAttribute("cx")) || 9144000) / EMU), height: Math.round((Number(s?.getAttribute("cy")) || 6858000) / EMU) };
  }

  async slides(): Promise<SlideRef[]> {
    const rels = new Map((await this.rels(PRES)).map((r) => [r.id, r.target]));
    const out: SlideRef[] = [];
    for (const s of all(await this.doc(PRES), "sldId").filter((e) => e.namespaceURI === P)) {
      const part = rels.get(ridOf(s));
      if (!part || !this.has(part)) continue;
      out.push({ part, hidden: /<(?:\w+:)?sld\b[^>]*\bshow="(0|false)"/.test((await this.text(part)) ?? "") });
    }
    return out;
  }

  private async surroundings(slide: string): Promise<Around> {
    const known = this.around.get(slide);
    if (known) return known;
    const layoutPart = await this.related(slide, "slideLayout");
    const masterPart = layoutPart ? await this.related(layoutPart, "slideMaster") : null;
    const themePart = masterPart ? await this.related(masterPart, "theme") : null;
    const theme = await this.docOr(themePart);
    const colors: Record<string, string> = {};
    for (const c of Array.from((theme ? all(theme, "clrScheme")[0] : null)?.children ?? [])) colors[c.localName] = `#${c.children[0]?.getAttribute("lastClr") ?? c.children[0]?.getAttribute("val") ?? "000000"}`;
    const font = (n: string) => (theme ? kid(all(theme, n)[0], "latin")?.getAttribute("typeface") : null) || "Arial";
    const a: Around = { layout: await this.docOr(layoutPart), master: await this.docOr(masterPart), pres: await this.docOr(PRES), theme: { colors, heading: font("majorFont"), body: font("minorFont") } };
    this.around.set(slide, a);
    return a;
  }

  async objects(slide: string): Promise<SlideObject[]> {
    const around = await this.surroundings(slide);
    const out: SlideObject[] = [];
    for (const [id, el] of identified(treeOf(await this.doc(slide)))) {
      const ph = placeholder(el);
      const box = boxOf(xfrmOf(el)) ?? (ph ? (boxOf(xfrmOf(inheritFrom(around.layout, ph, false) ?? el)) ?? boxOf(xfrmOf(inheritFrom(around.master, ph, true) ?? el))) : null);
      if (!box || isOn(cNvPr(el)?.getAttribute("hidden"))) continue;
      const body = bodyOf(el);
      const text = body ? kids(body, "p").map(paraText).join("\n") : null;
      const kind: ObjectKind =
        el.localName === "pic" ? "picture" : el.localName === "cxnSp" ? "line" : el.localName === "grpSp" ? "group" : el.localName === "graphicFrame" ? (all(el, "tbl").length ? "table" : all(el, "chart").length ? "chart" : "other") : ph || isOn(kid(el.children[0]!, "cNvSpPr")?.getAttribute("txBox")) ? "text" : "shape";
      out.push({
        id,
        kind,
        ...box,
        name: cNvPr(el)?.getAttribute("name") || kind,
        text: el.localName === "sp" ? (text ?? "") : null,
        hint: ph && !text ? (HINTS[phType(ph)] ?? "Add text") : null,
        style: styleOf(el, around),
        fill: colorIn(kid(kid(el, "spPr"), "solidFill"), around),
      });
    }
    return out;
  }

  /** What a slide's picture depends on; it only needs drawing again when one of these changes. */
  drawnFrom(part: string): unknown[] {
    const shared = Object.keys(this.patch).filter((k) => /^ppt\/(theme|slideMasters|slideLayouts|charts)\//.test(k)).sort();
    return [this.patch[part], this.patch[relsOf(part)], ...shared.map((k) => this.patch[k])];
  }

  /** Each slide as HTML for the sandboxed preview frame. `hideText` leaves out the words of a box being typed in, and `without` whole objects. */
  async preview(parts: string[], hideText?: string, without: string[] = []): Promise<string[]> {
    const { pptxToHtml } = await import("@jvmr/pptx-to-html");
    const out = new JSZip();
    const add = (part: string) => {
      if (out.file(part)) return false;
      if (part in this.patch) {
        const v = this.patch[part];
        if (v == null) return false;
        out.file(part, v, { createFolders: false });
        return true;
      }
      const f = this.zip.file(part);
      if (!f) return false;
      // Shares the already compressed bytes instead of unpacking and packing them again.
      out.files[part] = f;
      return true;
    };
    const queue = [...parts];
    for (let part = queue.pop(); part; part = queue.pop()) {
      if (!add(part) && !parts.includes(part)) continue;
      add(relsOf(part));
      for (const r of await this.rels(part)) if (!/\/(slide|notesSlide|package|oleObject|video|audio|media|comments)$/.test(r.type) && !(r.type.endsWith("/slideLayout") && part.includes("/slideMasters/"))) queue.push(r.target);
    }
    const baked: Baked[] = [];
    for (const part of parts) {
      const doc = await this.doc(part);
      if (without.length) for (const el of objectsIn(treeOf(doc))) if (without.includes(cNvPr(el)?.getAttribute("id") ?? "")) el.remove();
      const typing = hideText === undefined ? undefined : identified(treeOf(doc)).get(hideText);
      baked.push(bake(doc, await this.surroundings(part)));
      if (typing) bodyOf(typing)?.remove();
      out.file(part, print(doc), { createFolders: false });
    }
    // The preview always reads theme1.xml, which isn't the slides' own theme in every deck.
    const layout = parts[0] ? await this.related(parts[0], "slideLayout") : null;
    const master = layout ? await this.related(layout, "slideMaster") : null;
    const theme = master ? await this.related(master, "theme") : null;
    const themeText = theme ? await this.text(theme) : null;
    if (themeText) out.file("ppt/theme/theme1.xml", themeText, { createFolders: false });
    const { width, height } = await this.size();
    out.file(PRES, `<p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst>${parts.map((_, i) => `<p:sldId id="${256 + i}" r:id="s${i}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${emu(width)}" cy="${emu(height)}"/></p:presentation>`, { createFolders: false });
    out.file(relsOf(PRES), `<Relationships xmlns="${PR}">${parts.map((p, i) => `<Relationship Id="s${i}" Type="${R}/slide" Target="/${p}"/>`).join("")}</Relationships>`, { createFolders: false });
    const html = await pptxToHtml(await out.generateAsync({ type: "arraybuffer", compression: "DEFLATE", compressionOptions: { level: 1 } }), { width, height });
    return html.map((h, i) => finishHtml(h, baked[i] ?? { outlines: [], rows: [] }));
  }

  // --- what's on a slide

  /** Moves, resizes or turns objects. */
  /** Moves objects from wherever they are now, so fast key presses add up. */
  async nudge(slide: string, ids: string[], dx: number, dy: number) {
    const now = (await this.objects(slide)).filter((o) => ids.includes(o.id));
    return this.setBoxes(slide, Object.fromEntries(now.map((o) => [o.id, { x: o.x + dx, y: o.y + dy, w: o.w, h: o.h, rot: o.rot }])));
  }

  setBoxes(slide: string, boxes: Record<string, Box>) {
    return this.edit(slide, (doc, tree) => {
      const map = identified(tree);
      for (const [id, b] of Object.entries(boxes)) {
        const el = map.get(id);
        if (el) writeBox(doc, el, b);
      }
    });
  }

  setText(slide: string, id: string, text: string) {
    return this.edit(slide, (doc, tree) => {
      const el = identified(tree).get(id);
      if (el?.localName !== "sp") return;
      writeBody(doc, textBody(doc, el), text);
    });
  }

  /** The box's words with their formatting, for typing on the slide. */
  async rich(slide: string, id: string): Promise<RichText> {
    const doc = await this.doc(slide);
    const el = identified(treeOf(doc)).get(id);
    const out = el ? readRich(el, await this.surroundings(slide)) : null;
    if (out?.paras.length) return out;
    const s = el ? styleOf(el, await this.surroundings(slide)) : null;
    const look: RunLook = { size: s?.size ?? 18, bold: s?.bold ?? false, italic: s?.italic ?? false, underline: s?.underline ?? false, color: s?.color ?? null, font: s?.font ?? null };
    return { paras: [{ src: 0, runs: [], align: s ? s.align : "ctr", bullets: "none", level: 0, left: 0, hang: 0, look }], shrink: 1, source: null };
  }

  setRich(slide: string, id: string, paras: RichPara[], source: Element | null) {
    return this.edit(slide, (doc, tree) => {
      const el = identified(tree).get(id);
      if (el?.localName !== "sp") return;
      const body = textBody(doc, el);
      writeRich(doc, body, paras, source ?? body);
    });
  }

  /** Where the words appear in the deck, slide by slide, tables and groups included. */
  async find(re: RegExp): Promise<FoundText[]> {
    const out: FoundText[] = [];
    for (const [slide, { part }] of (await this.slides()).entries())
      for (const [object, el] of identified(treeOf(await this.doc(part))))
        for (const p of paragraphs(el)) for (let n = matchesIn(paraText(p), re).length; n > 0; n--) out.push({ slide, object });
    return out;
  }

  /** Replaces every match, or only number `only` of the list `find` gives. Returns how many. */
  replace(re: RegExp, to: string, only: number | null = null): Promise<number> {
    return this.step(async ({ put }) => {
      let seen = 0;
      let done = 0;
      for (const { part } of await this.slides()) {
        const doc = await this.doc(part);
        const before = done;
        for (const [, el] of identified(treeOf(doc)))
          for (const p of paragraphs(el)) {
            const at = only === null ? null : only - seen;
            const n = at !== null && at < 0 ? 0 : replaceIn(p, re, to, at);
            done += at === null ? n : at >= 0 && at < n ? 1 : 0;
            seen += n;
          }
        if (done !== before) put(part, doc);
        if (only !== null && done) break;
      }
      return done;
    });
  }

  async style(slide: string, ids: string[], change: StyleChange) {
    const sizes = new Map((await this.objects(slide)).map((o) => [o.id, o.style?.size ?? 18]));
    return this.edit(slide, (doc, tree) => {
      const map = identified(tree);
      for (const id of ids) {
        const el = map.get(id);
        if (!el) continue;
        setTextLook(doc, el, change, sizes.get(id) ?? 18);
        setShapeLook(doc, el, change);
      }
    });
  }

  arrange(slide: string, ids: string[], where: "front" | "back" | "forward" | "backward") {
    return this.edit(slide, (_doc, tree) => {
      const map = identified(tree);
      const picked = objectsIn(tree).filter((el) => ids.some((id) => map.get(id) === el));
      if (where === "front") picked.forEach((el) => append(tree, el));
      else if (where === "back") {
        const first = objectsIn(tree).find((el) => !picked.includes(el)) ?? null;
        if (first) picked.forEach((el) => tree.insertBefore(el, first));
      } else {
        for (const el of where === "forward" ? picked.reverse() : picked) {
          const list = objectsIn(tree);
          const other = list[list.indexOf(el) + (where === "forward" ? 1 : -1)];
          if (other && !picked.includes(other)) tree.insertBefore(el, where === "forward" ? other.nextSibling : other);
        }
      }
    });
  }

  remove(slide: string, ids: string[]) {
    return this.edit(slide, (doc, tree) => {
      const map = identified(tree);
      const gone = new Set<string>();
      for (const id of ids) {
        const el = map.get(id);
        if (!el) continue;
        all(el, "cNvPr").forEach((c) => gone.add(c.getAttribute("id") ?? ""));
        el.remove();
      }
      // PowerPoint calls a slide damaged when an animation points at something that isn't there.
      if (!all(doc, "timing").some((t) => all(t, "spTgt").some((x) => gone.has(x.getAttribute("spid") ?? "")))) return;
      const m = readMotion(doc);
      writeAnimations(doc, m.kept ? [] : m.animations.filter((x) => !gone.has(x.id)));
    });
  }

  /** Breaks groups open, so each thing inside can be edited by itself. Returns what was inside. */
  ungroup(slide: string, ids: string[]): Promise<string[]> {
    return this.edit(slide, (doc, tree) => {
      const map = identified(tree);
      const made: string[] = [];
      for (const id of ids) {
        const group = map.get(id);
        const x = group?.localName === "grpSp" ? xfrmOf(group) : null;
        if (!group || group.localName !== "grpSp") continue;
        const g = boxOf(x);
        const at = (n: string, a: string) => (Number(kid(x, n)?.getAttribute(a)) || 0) / EMU;
        const inner = g && kid(x, "chExt") ? { x: at("chOff", "x"), y: at("chOff", "y"), w: at("chExt", "cx"), h: at("chExt", "cy") } : g;
        for (const el of objectsIn(group)) {
          const b = boxOf(xfrmOf(el));
          if (b && g && inner) {
            const kx = inner.w ? g.w / inner.w : 1;
            const ky = inner.h ? g.h / inner.h : 1;
            const w = b.w * kx;
            const h = b.h * ky;
            const dx = g.x + (b.x - inner.x) * kx + w / 2 - (g.x + g.w / 2);
            const dy = g.y + (b.y - inner.y) * ky + h / 2 - (g.y + g.h / 2);
            const a = (g.rot * Math.PI) / 180;
            writeBox(doc, el, { x: g.x + g.w / 2 + dx * Math.cos(a) - dy * Math.sin(a) - w / 2, y: g.y + g.h / 2 + dx * Math.sin(a) + dy * Math.cos(a) - h / 2, w, h, rot: b.rot + g.rot });
          }
          // Parts filled "like the group" need the group's fill once it's gone.
          const like = kid(kid(el, "spPr"), "grpFill");
          const fill = kids(kid(group, "grpSpPr") ?? group, ...FILLS)[0];
          if (like && fill) like.replaceWith(fill.cloneNode(true));
          tree.insertBefore(el, group);
          made.push(cNvPr(el)?.getAttribute("id") ?? "");
        }
        group.remove();
      }
      return made.filter(Boolean);
    });
  }

  /** Copies objects out of a slide, to put on this or another slide of the deck later. */
  async take(slide: string, ids: string[]): Promise<Clipping> {
    const map = identified(treeOf(await this.doc(slide)));
    const boxes = new Map((await this.objects(slide)).map((o) => [o.id, o]));
    const items = ids.flatMap((id) => {
      const el = map.get(id);
      const b = boxes.get(id);
      return el && b ? [{ el: el.cloneNode(true) as Element, box: { x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot } }] : [];
    });
    return { slide, items, rels: new Map((await this.rels(slide)).map((r) => [r.id, r])) };
  }

  /** Puts copied objects on a slide, with the pictures and charts they use. */
  paste(slide: string, clip: Clipping, shift = 0): Promise<string[]> {
    return this.step(async ({ put }) => {
      const doc = await this.doc(slide);
      const tree = treeOf(doc);
      const made: string[] = [];
      for (const { el, box } of clip.items) {
        const copy = doc.importNode(el, true) as Element;
        const id = nextId(tree);
        all(copy, "cNvPr").forEach((c, i) => {
          c.setAttribute("id", String(id + i));
          kid(c, "extLst")?.remove();
        });
        writeBox(doc, copy, { ...box, x: box.x + shift, y: box.y + shift });
        if (clip.slide !== slide)
          for (const e of [copy, ...Array.from(copy.getElementsByTagName("*"))])
            for (const at of Array.from(e.attributes)) {
              const r = at.namespaceURI === R ? clip.rels.get(at.value) : null;
              if (r) at.value = await this.relate(put, slide, r.type, r.target);
            }
        append(tree, copy);
        made.push(String(id));
      }
      put(slide, doc);
      return made;
    });
  }

  async duplicate(slide: string, ids: string[]): Promise<string[]> {
    return this.paste(slide, await this.take(slide, ids), 20);
  }

  private add(slide: string, xml: (id: number) => string): Promise<string> {
    return this.edit(slide, (doc, tree) => {
      const id = nextId(tree);
      append(tree, fragment(doc, xml(id)));
      return String(id);
    });
  }

  addText(slide: string, b: Omit<Box, "rot">, text = "") {
    return this.add(
      slide,
      (id) =>
        `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(b)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" rtlCol="0"><a:spAutoFit/></a:bodyPr><a:lstStyle/><a:p>${text ? `<a:r><a:rPr lang="en-US" sz="2400"/><a:t>${esc(text)}</a:t></a:r>` : ""}<a:endParaRPr lang="en-US" sz="2400"/></a:p></p:txBody></p:sp>`,
    );
  }

  addShape(slide: string, preset: string, b: Omit<Box, "rot">) {
    return this.add(
      slide,
      (id) =>
        `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(b)}<a:prstGeom prst="${preset}"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent1"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:endParaRPr lang="en-US"><a:solidFill><a:schemeClr val="bg1"/></a:solidFill></a:endParaRPr></a:p></p:txBody></p:sp>`,
    );
  }

  addLine(slide: string, b: Omit<Box, "rot">, arrow: boolean) {
    return this.add(
      slide,
      (id) =>
        `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="${arrow ? "Arrow" : "Line"} ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(b)}<a:prstGeom prst="${arrow ? "straightConnector1" : "line"}"><a:avLst/></a:prstGeom><a:ln w="28575"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill>${arrow ? '<a:tailEnd type="triangle"/>' : ""}</a:ln></p:spPr></p:cxnSp>`,
    );
  }

  addTable(slide: string, rows: number, cols: number, b: Omit<Box, "rot">) {
    const w = Math.floor(emu(b.w) / cols);
    const h = Math.floor(emu(b.h) / rows);
    const cell = '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></a:txBody><a:tcPr/></a:tc>';
    return this.add(
      slide,
      (id) =>
        `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${w * cols}" cy="${h * rows}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"><a:tableStyleId>{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}</a:tableStyleId></a:tblPr><a:tblGrid>${`<a:gridCol w="${w}"/>`.repeat(cols)}</a:tblGrid>${`<a:tr h="${h}">${cell.repeat(cols)}</a:tr>`.repeat(rows)}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
    );
  }

  /** The words in a table, row by row; cells swallowed by a merge are null. */
  async tableCells(slide: string, id: string): Promise<(string | null)[][]> {
    const el = identified(treeOf(await this.doc(slide))).get(id);
    const tbl = el && all(el, "tbl")[0];
    return tbl ? kids(tbl, "tr").map((tr) => kids(tr, "tc").map((tc) => (isOn(tc.getAttribute("hMerge")) || isOn(tc.getAttribute("vMerge")) ? null : kids(kid(tc, "txBody") ?? tc, "p").map(paraText).join("\n")))) : [];
  }

  setTableCells(slide: string, id: string, cells: (string | null)[][]) {
    return this.edit(slide, (doc, tree) => {
      const el = identified(tree).get(id);
      const tbl = el && all(el, "tbl")[0];
      if (!tbl) return;
      const empty = (tc: Element) => {
        const copy = tc.cloneNode(true) as Element;
        for (const a of ["gridSpan", "rowSpan", "hMerge", "vMerge"]) copy.removeAttribute(a);
        const body = kid(copy, "txBody");
        if (body) writeBody(doc, body, "");
        return copy;
      };
      // The size of `cells` decides how many rows and columns there are.
      const grid = kid(tbl, "tblGrid");
      let rows = kids(tbl, "tr");
      const height = rows.reduce((n, r) => n + (Number(r.getAttribute("h")) || 0), 0);
      const columns = cells[0]?.length ?? 0;
      for (let n = kids(rows[0]!, "tc").length; grid && n < columns; n++) {
        grid.insertBefore(kids(grid, "gridCol").at(-1)!.cloneNode(false), kid(grid, "extLst"));
        for (const r of rows) r.insertBefore(empty(kids(r, "tc").at(-1)!), kid(r, "extLst"));
      }
      for (let n = kids(rows[0]!, "tc").length; grid && n > columns && n > 1; n--) {
        kids(grid, "gridCol").at(-1)?.remove();
        for (const r of rows) kids(r, "tc").at(-1)?.remove();
      }
      for (let n = rows.length; n < cells.length; n++) {
        const r = rows.at(-1)!.cloneNode(false) as Element;
        r.append(...kids(rows.at(-1)!, "tc").map(empty));
        rows.at(-1)!.after(r);
        rows = kids(tbl, "tr");
      }
      rows.slice(Math.max(1, cells.length)).forEach((r) => r.remove());
      const ext = kid(xfrmOf(el), "ext");
      const now = kids(tbl, "tr").reduce((n, r) => n + (Number(r.getAttribute("h")) || 0), 0);
      if (ext && grid) {
        ext.setAttribute("cx", String(kids(grid, "gridCol").reduce((n, c) => n + (Number(c.getAttribute("w")) || 0), 0)));
        ext.setAttribute("cy", String(Math.max(0, (Number(ext.getAttribute("cy")) || 0) + now - height)));
      }
      kids(tbl, "tr").forEach((tr, r) =>
        kids(tr, "tc").forEach((tc, c) => {
          const v = cells[r]?.[c];
          const body = kid(tc, "txBody");
          if (typeof v === "string" && body) writeBody(doc, body, v);
        }),
      );
    });
  }

  private async relate(put: (part: string, v: Document) => void, part: string, type: string, target: string): Promise<string> {
    const at = relsOf(part);
    const doc = (await this.docOr(at)) ?? parse(`<Relationships xmlns="${PR}"/>`);
    const list = all(doc, "Relationship");
    const same = list.find((r) => r.getAttribute("Type") === type && r.getAttribute("TargetMode") !== "External" && resolvePart(part, r.getAttribute("Target") ?? "") === target);
    if (same) return same.getAttribute("Id")!;
    const used = new Set(list.map((r) => r.getAttribute("Id")));
    let n = 1;
    while (used.has(`rId${n}`)) n++;
    const r = doc.createElementNS(PR, "Relationship");
    r.setAttribute("Id", `rId${n}`);
    r.setAttribute("Type", type);
    const from = part.split("/").slice(0, -1);
    const to = target.split("/");
    while (from.length && from[0] === to[0]) {
      from.shift();
      to.shift();
    }
    r.setAttribute("Target", [...from.map(() => ".."), ...to].join("/"));
    doc.documentElement.appendChild(r);
    put(at, doc);
    return `rId${n}`;
  }

  private free(dir: string, name: string, ext: string) {
    let n = 1;
    while (this.has(`${dir}/${name}${n}.${ext}`) || this.zip.file(`${dir}/${name}${n}.${ext}`)) n++;
    return `${dir}/${name}${n}.${ext}`;
  }

  /** Adds a PNG, JPEG or GIF. `b` is where it goes, already in the picture's proportions. */
  addPicture(slide: string, data: Uint8Array, mime: string, b: Omit<Box, "rot">, alt = ""): Promise<string> {
    const ext = PIC_TYPES[mime];
    if (!ext) return Promise.reject(new DeckError("That picture can't be added", "Slides take PNG, JPEG and GIF pictures."));
    return this.step(async ({ put }) => {
      const part = this.free("ppt/media", "image", ext);
      put(part, data);
      const ct = await this.doc(TYPES);
      if (!all(ct, "Default").some((d) => d.getAttribute("Extension")?.toLowerCase() === ext)) {
        const d = ct.createElementNS(CT, "Default");
        d.setAttribute("Extension", ext);
        d.setAttribute("ContentType", mime);
        ct.documentElement.insertBefore(d, ct.documentElement.firstChild);
        put(TYPES, ct);
      }
      const rid = await this.relate(put, slide, `${R}/image`, part);
      const doc = await this.doc(slide);
      const tree = treeOf(doc);
      const id = nextId(tree);
      append(tree, fragment(doc, `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="${esc(alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(b)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`));
      put(slide, doc);
      return String(id);
    });
  }

  // --- charts

  private async chartOf(slide: string, id: string) {
    const el = identified(treeOf(await this.doc(slide))).get(id);
    const rid = el && all(el, "chart")[0] ? ridOf(all(el, "chart")[0]!) : null;
    return rid ? { rid, part: (await this.rels(slide)).find((r) => r.id === rid)?.target ?? null } : null;
  }

  /** A chart's numbers; null when it's a kind Crate shows but can't edit. */
  async chart(slide: string, id: string): Promise<ChartSpec | null> {
    const doc = await this.docOr((await this.chartOf(slide, id))?.part);
    return doc && readChart(doc);
  }

  private async declare(put: (part: string, v: Document) => void, part: string, type: string, ext = false) {
    const ct = await this.doc(TYPES);
    const [name, key, value] = ext ? ["Default", "Extension", part] : ["Override", "PartName", `/${part}`];
    if (all(ct, name).some((d) => d.getAttribute(key)?.toLowerCase() === value.toLowerCase())) return;
    const e = ct.createElementNS(CT, name);
    e.setAttribute(key, value);
    e.setAttribute("ContentType", type);
    ct.documentElement.insertBefore(e, ext ? ct.documentElement.firstChild : null);
    put(TYPES, ct);
  }

  /** Writes a chart part with its workbook. */
  private async putChart(put: (part: string, v: Document | string | Uint8Array) => void, part: string, xml: Document | string, spec: ChartSpec) {
    const doc = typeof xml === "string" ? parse(xml) : xml;
    const old = (await this.rels(part)).find((r) => r.type.endsWith("/package"));
    const book = old && /\.xlsx$/i.test(old.target) && (await this.usedBy(old.target)) < 2 ? old.target : this.free("ppt/embeddings", "Microsoft_Excel_Sheet", "xlsx");
    put(book, await chartBook(spec));
    await this.declare(put, "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", true);
    const rid = await this.relate(put, part, `${R}/package`, book);
    let ext = kid(doc.documentElement, "externalData");
    if (!ext) {
      ext = doc.createElementNS(doc.documentElement.namespaceURI, "c:externalData");
      doc.documentElement.insertBefore(ext, kids(doc.documentElement, "printSettings", "userShapes", "extLst")[0] ?? null);
    }
    ext.setAttributeNS(R, "r:id", rid);
    put(part, doc);
  }

  private async usedBy(part: string) {
    let n = 0;
    const names = new Set([...Object.keys(this.zip.files), ...Object.keys(this.patch)]);
    for (const name of names) if (name.endsWith(".rels") && this.has(name) && ((await this.text(name)) ?? "").includes(part.split("/").at(-1)!)) n++;
    return n;
  }

  addChart(slide: string, spec: ChartSpec, b: Omit<Box, "rot">): Promise<string> {
    return this.step(async ({ put }) => {
      const part = this.free("ppt/charts", "chart", "xml");
      await this.putChart(put, part, makeChart(spec), spec);
      await this.declare(put, part, "application/vnd.openxmlformats-officedocument.drawingml.chart+xml");
      const rid = await this.relate(put, slide, `${R}/chart`, part);
      const doc = await this.doc(slide);
      const tree = treeOf(doc);
      const id = nextId(tree);
      append(tree, fragment(doc, `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Chart ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/></p:xfrm><a:graphic><a:graphicData uri="${CHART}"><c:chart xmlns:c="${CHART}" r:id="${rid}"/></a:graphicData></a:graphic></p:graphicFrame>`));
      put(slide, doc);
      return String(id);
    });
  }

  /** Changes a chart's numbers, names or kind. The same kind keeps its look; a new kind takes the theme's. */
  setChart(slide: string, id: string, spec: ChartSpec) {
    return this.step(async ({ put }) => {
      const at = await this.chartOf(slide, id);
      const doc = await this.docOr(at?.part);
      const was = doc && readChart(doc);
      if (!at?.part || !doc || !was) throw new DeckError("This chart can't be edited", "It's a kind Crate can only show.");
      let xml: Document | string = doc;
      if (was.kind === spec.kind) updateChart(doc, spec);
      else xml = makeChart(spec);
      let part = at.part;
      // A duplicated slide shares its charts; changing one mustn't change the other.
      const slideDoc = await this.doc(slide);
      const twice = all(slideDoc, "chart").filter((c) => ridOf(c) === at.rid).length > 1;
      if (twice || (await this.usedBy(part)) > 1) {
        const from = part;
        part = this.free("ppt/charts", "chart", "xml");
        await this.declare(put, part, "application/vnd.openxmlformats-officedocument.drawingml.chart+xml");
        const rels = await this.docOr(relsOf(from));
        if (rels && was.kind === spec.kind) put(relsOf(part), rels);
        const rid = await this.relate(put, slide, `${R}/chart`, part);
        const el = identified(treeOf(slideDoc)).get(id)!;
        all(el, "chart")[0]!.setAttributeNS(R, "r:id", rid);
        put(slide, slideDoc);
      } else if (was.kind !== spec.kind) {
        // Style parts of the old kind don't fit the new one.
        const rels = await this.docOr(relsOf(part));
        if (rels) {
          all(rels, "Relationship").filter((r) => !(r.getAttribute("Type") ?? "").endsWith("/package")).forEach((r) => r.remove());
          put(relsOf(part), rels);
        }
      }
      await this.putChart(put, part, xml, spec);
    });
  }

  // --- pictures and motion

  async picture(slide: string, id: string): Promise<{ blob: Blob; crop: ReturnType<typeof pictureCrop> } | null> {
    const el = identified(treeOf(await this.doc(slide))).get(id);
    const blip = el?.localName === "pic" ? all(el, "blip")[0] : null;
    const part = blip && (await this.rels(slide)).find((r) => r.id === ridOf(blip, "embed"))?.target;
    if (!el || !part || !this.has(part)) return null;
    const own = this.patch[part];
    const bytes = own instanceof Uint8Array ? own : await this.zip.file(part)!.async("uint8array");
    const ext = part.split(".").at(-1)!.toLowerCase();
    return { blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: ext === "svg" ? "image/svg+xml" : `image/${ext === "jpg" ? "jpeg" : ext}` }), crop: pictureCrop(el) };
  }

  /** Shows only part of a picture. What's left keeps its size and place on the slide. */
  setCrop(slide: string, id: string, c: { l: number; t: number; r: number; b: number }) {
    return this.edit(slide, (doc, tree) => {
      const el = identified(tree).get(id);
      const box = el && boxOf(xfrmOf(el));
      if (!el || el.localName !== "pic") return;
      const was = pictureCrop(el);
      writeCrop(doc, el, c);
      if (!box) return;
      const fw = box.w / Math.max(0.01, 1 - was.l - was.r);
      const fh = box.h / Math.max(0.01, 1 - was.t - was.b);
      const w = fw * (1 - c.l - c.r);
      const h = fh * (1 - c.t - c.b);
      const dx = (c.l - was.l) * fw + (w - box.w) / 2;
      const dy = (c.t - was.t) * fh + (h - box.h) / 2;
      const a = (box.rot * Math.PI) / 180;
      writeBox(doc, el, { x: box.x + box.w / 2 + dx * Math.cos(a) - dy * Math.sin(a) - w / 2, y: box.y + box.h / 2 + dx * Math.sin(a) + dy * Math.cos(a) - h / 2, w, h, rot: box.rot });
    });
  }

  async motion(slide: string): Promise<Motion> {
    return readMotion(await this.doc(slide));
  }

  setTransition(slides: string[], t: Transition) {
    return this.step(async ({ put }) => {
      for (const s of slides) {
        const doc = await this.doc(s);
        writeTransition(doc, t);
        put(s, doc);
      }
    });
  }

  setAnimations(slide: string, list: Animation[]) {
    return this.edit(slide, (doc) => writeAnimations(doc, list));
  }

  /** A plain colour behind a slide; null goes back to the layout's own background. */
  setBackground(slides: string[], color: string | null) {
    return this.step(async ({ put }) => {
      for (const s of slides) {
        const doc = await this.doc(s);
        const c = all(doc, "cSld")[0]!;
        kid(c, "bg")?.remove();
        if (color) c.insertBefore(fragment(doc, `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`), c.firstChild);
        put(s, doc);
      }
    });
  }

  // --- the deck

  async layouts(): Promise<LayoutRef[]> {
    const out: LayoutRef[] = [];
    for (const m of (await this.rels(PRES)).filter((r) => r.type.endsWith("/slideMaster")))
      for (const l of (await this.rels(m.target)).filter((r) => r.type.endsWith("/slideLayout"))) {
        const d = await this.docOr(l.target);
        if (d) out.push({ part: l.target, name: all(d, "cSld")[0]?.getAttribute("name") || "Layout" });
      }
    return out;
  }

  layoutOf(slide: string) {
    return this.related(slide, "slideLayout");
  }

  /** Adds an empty slide after `index` with the layout's boxes, ready to type in. Returns its position. */
  addSlide(index: number, layout: string): Promise<number> {
    return this.step(async ({ put }) => {
      const from = await this.doc(layout);
      const doc = parse(`<p:sld xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
      const tree = treeOf(doc);
      for (const el of objectsIn(treeOf(from))) {
        const ph = placeholder(el);
        if (!ph || ["dt", "ftr", "sldNum", "hdr"].includes(phType(ph))) continue;
        const id = nextId(tree);
        const sp = fragment(doc, `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(cNvPr(el)?.getAttribute("name") ?? "Placeholder")}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`);
        const copy = doc.importNode(ph, false) as Element;
        all(sp, "nvPr")[0]!.appendChild(copy);
        append(tree, sp);
      }
      const part = this.free("ppt/slides", "slide", "xml");
      put(part, doc);
      await this.relate(put, part, `${R}/slideLayout`, layout);
      await this.register(put, part, index + 1);
      return index + 1;
    });
  }

  /** Lists a new slide part in the package and puts it at `at`. */
  private async register(put: (part: string, v: Document | string) => void, part: string, at: number, after?: string) {
    const ct = await this.doc(TYPES);
    const o = ct.createElementNS(CT, "Override");
    o.setAttribute("PartName", `/${part}`);
    o.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.presentationml.slide+xml");
    ct.documentElement.appendChild(o);
    put(TYPES, ct);
    const rid = await this.relate(put, PRES, `${R}/slide`, part);
    const pres = await this.doc(PRES);
    let list = all(pres, "sldIdLst").find((e) => e.namespaceURI === P);
    if (!list) {
      list = pres.createElementNS(P, "p:sldIdLst");
      const root = pres.documentElement;
      root.insertBefore(list, kids(root, "sldMasterIdLst", "notesMasterIdLst", "handoutMasterIdLst").at(-1)?.nextSibling ?? root.firstChild);
    }
    const ids = kids(list, "sldId");
    const s = pres.createElementNS(P, "p:sldId");
    s.setAttribute("id", String(Math.max(255, ...ids.map((i) => Number(i.getAttribute("id")) || 0)) + 1));
    s.setAttributeNS(R, "r:id", rid);
    list.insertBefore(s, ids[at] ?? kid(list, "extLst"));
    // Decks divided into sections list every slide a second time.
    const near = (after ? ids.find((i) => ridOf(i) === after) : null) ?? ids[at - 1] ?? ids[0];
    const listed = near && all(pres, "sldId").find((e) => e.namespaceURI !== P && e.getAttribute("id") === near.getAttribute("id"));
    if (listed) {
      const copy = listed.cloneNode(false) as Element;
      copy.setAttribute("id", s.getAttribute("id")!);
      listed.parentNode!.insertBefore(copy, listed.nextSibling);
    }
    put(PRES, pres);
    await this.count(put, kids(list, "sldId").length);
  }

  private async count(put: (part: string, v: string) => void, n: number) {
    const app = await this.text("docProps/app.xml");
    if (app) put("docProps/app.xml", app.replace(/<Slides>\d+<\/Slides>/, `<Slides>${n}</Slides>`));
  }

  /** Moves, copies or deletes a whole slide. */
  changeSlides(op: SlideOp): Promise<void> {
    return this.step(async ({ put }) => {
      const pres = await this.doc(PRES);
      const list = all(pres, "sldIdLst").find((e) => e.namespaceURI === P);
      const ids = list ? kids(list, "sldId") : [];
      const targets = new Map((await this.rels(PRES)).map((r) => [r.id, r.target]));
      if (op.kind === "move") {
        const el = ids[op.from];
        if (!el || op.to < 0 || op.to >= ids.length || op.to === op.from) return;
        el.remove();
        list!.insertBefore(el, kids(list!, "sldId")[op.to] ?? kid(list!, "extLst"));
        put(PRES, pres);
        return;
      }
      const el = ids[op.index];
      const part = el && targets.get(ridOf(el));
      if (!el || !part || !this.has(part)) throw new DeckError(op.kind === "delete" ? "This slide can't be deleted" : "This slide can't be copied", "It isn't in the presentation.");
      if (op.kind === "duplicate") {
        const copy = this.free("ppt/slides", "slide", "xml");
        put(copy, (await this.text(part))!);
        // The copy shares the original's layout and media but not its notes page, which belongs to one slide.
        const rels = await this.docOr(relsOf(part));
        if (rels) {
          all(rels, "Relationship")
            .filter((r) => (r.getAttribute("Type") ?? "").endsWith("/notesSlide"))
            .forEach((r) => r.remove());
          put(relsOf(copy), rels);
        }
        await this.register(put, copy, op.index + 1);
        return;
      }
      if (ids.length < 2) throw new DeckError("This slide can't be deleted", "A presentation needs at least one slide.");
      const notes = (await this.rels(part)).filter((r) => r.type.endsWith("/notesSlide")).map((r) => r.target);
      const id = el.getAttribute("id");
      all(pres, "sldId")
        .filter((e) => e === el || (e.namespaceURI !== P && e.getAttribute("id") === id))
        .forEach((e) => e.remove());
      put(PRES, pres);
      const rels = await this.doc(relsOf(PRES));
      all(rels, "Relationship")
        .filter((r) => r.getAttribute("Id") === ridOf(el))
        .forEach((r) => r.remove());
      put(relsOf(PRES), rels);
      const ct = await this.doc(TYPES);
      for (const p of [part, ...notes]) {
        put(p, null);
        put(relsOf(p), null);
        all(ct, "Override")
          .filter((o) => o.getAttribute("PartName") === `/${p}`)
          .forEach((o) => o.remove());
      }
      put(TYPES, ct);
      await this.count(put, ids.length - 1);
    });
  }

  setHidden(slide: string, hidden: boolean) {
    return this.edit(slide, (doc) => {
      if (hidden) doc.documentElement.setAttribute("show", "0");
      else doc.documentElement.removeAttribute("show");
    });
  }

  /** Speaker notes as text; null when the slide has no notes page and the deck can't make one. */
  async notes(slide: string): Promise<{ text: string; canEdit: boolean }> {
    const part = await this.related(slide, "notesSlide");
    const body = await this.notesBody(part);
    if (body) return { text: kids(body.el, "p").map(paraText).join("\n"), canEdit: true };
    return { text: "", canEdit: !part && (await this.related(PRES, "notesMaster")) !== null };
  }

  private async notesBody(part: string | null) {
    const doc = await this.docOr(part);
    const sp = doc && objectsIn(treeOf(doc)).find((el) => placeholder(el)?.getAttribute("type") === "body");
    const el = sp && bodyOf(sp);
    return doc && el ? { doc, el } : null;
  }

  setNotes(slide: string, text: string) {
    return this.step(async ({ put }) => {
      let part = await this.related(slide, "notesSlide");
      if (!part) {
        const master = await this.related(PRES, "notesMaster");
        if (!master) throw new DeckError("Notes can't be added", "This deck has no notes page.");
        part = this.free("ppt/notesSlides", "notesSlide", "xml");
        put(
          part,
          `${DECL}<p:notes xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`,
        );
        await this.relate(put, part, `${R}/notesMaster`, master);
        await this.relate(put, part, `${R}/slide`, slide);
        await this.relate(put, slide, `${R}/notesSlide`, part);
        const ct = await this.doc(TYPES);
        const o = ct.createElementNS(CT, "Override");
        o.setAttribute("PartName", `/${part}`);
        o.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml");
        ct.documentElement.appendChild(o);
        put(TYPES, ct);
      }
      const body = await this.notesBody(part);
      if (!body) throw new DeckError("Notes can't be changed", "The notes page has no text box.");
      writeBody(body.doc, body.el, text);
      put(part, body.doc);
    });
  }

  /** Recolours the deck and changes its fonts. Colours and fonts set by hand on a slide stay. */
  setTheme(theme: DeckTheme) {
    const names = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"];
    return this.step(async ({ put }) => {
      for (const m of (await this.rels(PRES)).filter((r) => r.type.endsWith("/slideMaster"))) {
        const part = await this.related(m.target, "theme");
        const doc = await this.docOr(part);
        const scheme = doc && all(doc, "clrScheme")[0];
        if (!doc || !scheme || !part) continue;
        scheme.setAttribute("name", theme.name);
        names.forEach((n, i) => {
          const el = kid(scheme, n);
          if (!el) return;
          el.replaceChildren(fragment(doc, `<a:srgbClr val="${theme.colors[i]!}"/>`));
        });
        for (const [n, f] of [["majorFont", theme.heading], ["minorFont", theme.body]] as const) kid(all(doc, n)[0], "latin")?.setAttribute("typeface", f);
        put(part, doc);
      }
    });
  }

  /** The deck with its changes, ready to save. */
  save(): Promise<Uint8Array<ArrayBuffer>> {
    return buildDeck(this.zip, this.patch);
  }
}

async function buildDeck(zip: JSZip, patch: DeckPatch): Promise<Uint8Array<ArrayBuffer>> {
  const out = new JSZip();
  for (const [name, f] of Object.entries(zip.files)) if (!(name in patch)) out.files[name] = f;
  // Content types stay first, as PowerPoint writes them.
  for (const [name, v] of Object.entries(patch)) if (v !== null) out.file(name, v, { createFolders: false });
  const first = out.files[TYPES];
  if (first) out.files = { [TYPES]: first, ...Object.fromEntries(Object.entries(out.files).filter(([n]) => n !== TYPES)) };
  return out.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: PPTX_MIME }) as Promise<Uint8Array<ArrayBuffer>>;
}

/** Applies a set of changed parts to a deck's bytes. */
export async function applyPatch(bytes: Blob | ArrayBuffer | Uint8Array, patch: DeckPatch): Promise<Uint8Array<ArrayBuffer>> {
  return buildDeck(await JSZip.loadAsync(bytes), patch);
}
