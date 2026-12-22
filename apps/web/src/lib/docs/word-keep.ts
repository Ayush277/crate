import { getSchema, type JSONContent } from "@tiptap/core";
import JSZip from "jszip";
import { docExtensions, isSafeHref } from "./schema";
import { commentForWord } from "./comments";
import { mmToTwips, pageDims, pageFromWord, type PageSetup } from "./page";
import { imageSize, shownSize } from "./word";
import { EMPTY_NOTES, lineText, newNote, partParagraphs, readNotes, setLine, setNote, type HeaderLine } from "./word-parts";

/**
 * Editing a Word file in place without losing what Crate can't edit.
 *
 * Opening reads word/document.xml directly. Every paragraph, table, row and cell remembers which
 * element of the original it came from (the `wx` attribute), and anything Crate can't edit (fields,
 * footnote and comment marks, tracked changes, pictures, text boxes, equations, content controls)
 * becomes a locked piece that carries the original XML. Of those, a picture's size and a footnote's
 * text can be changed, and a tracked change can be accepted or rejected.
 *
 * Saving starts from the original package. A paragraph or table that is exactly as it was opened is
 * written back byte for byte; a changed one is rebuilt from the editor, keeping the original
 * paragraph and run properties where it can. Every other part of the file (styles, headers and
 * footers, footnotes, comments, numbering, themes, settings) is left as it was, apart from the
 * additions new content needs (a link, a list, a picture, a comment).
 */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const XML_NS = "http://www.w3.org/XML/1998/namespace";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WRAP = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

/** Word's required order of children inside paragraph and run properties. */
const PPR_ORDER = "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange".split(" ");
const RPR_ORDER = "rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(" ");

const HIGHLIGHTS: Record<string, string> = {
  yellow: "#FFFF00", green: "#00FF00", cyan: "#00FFFF", magenta: "#FF00FF", blue: "#0000FF", red: "#FF0000", darkBlue: "#000080", darkCyan: "#008080",
  darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#C0C0C0", black: "#000000",
};

type Kind = "paragraph" | `heading:${number}` | "list" | "pageBreak" | "table" | "row" | "cell" | "inline" | "block";

/** What a save needs to rebuild the file: the original package and where each piece came from. */
export interface WordBase {
  id: string;
  zip: JSZip;
  xml: string;
  els: Element[];
  kinds: Kind[];
  /** Each original piece's content as it was opened, to tell whether it changed. */
  prints: Map<string, string>;
  page: PageSetup | null;
  pageJson: string;
  /** numId → is it a numbered (not bulleted) list. */
  ordered: Map<string, boolean>;
  /** Header and footer lines, in the order they appear in the file. */
  headers: HeaderLine[];
  /** Footnote and endnote texts, as opened. */
  notes: Map<string, string>;
}

const kids = (el: Element) => Array.from(el.children);
const child = (el: Element | null | undefined, name: string) => (el ? (kids(el).find((c) => c.localName === name && c.namespaceURI === W) ?? null) : null);
const val = (el: Element | null | undefined, name = "val") => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`) ?? null;
const isW = (el: Element, name: string) => el.localName === name && el.namespaceURI === W;
const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
const textOf = (el: Element) => Array.from(el.getElementsByTagNameNS(W, "*")).filter((e) => e.localName === "t" || e.localName === "delText").map((e) => e.textContent ?? "").join("");
const offs = (v: string | null) => v === "0" || v === "false" || v === "none";

function serialize(doc: Document): string {
  const s = new XMLSerializer().serializeToString(doc);
  return s.startsWith("<?xml") ? s : DECL + s;
}

/** Resolves a relationship target to a package path, relative to word/. */
const EMU = 9525;
/** A picture's size on the page, in CSS pixels. */
function drawnSize(el: Element): { w: number; h: number } | null {
  const e = el.getElementsByTagNameNS("*", "extent")[0];
  const w = Number(e?.getAttribute("cx"));
  const h = Number(e?.getAttribute("cy"));
  return w > 0 && h > 0 ? { w: Math.round(w / EMU), h: Math.round(h / EMU) } : null;
}
function setDrawnSize(el: Element, w: number, h: number) {
  const was = drawnSize(el);
  if (!was || !(w > 0) || !(h > 0) || (was.w === Math.round(w) && was.h === Math.round(h))) return;
  const set = (e: Element | undefined) => {
    e?.setAttribute("cx", String(Math.round(w * EMU)));
    e?.setAttribute("cy", String(Math.round(h * EMU)));
  };
  set(el.getElementsByTagNameNS("*", "extent")[0]);
  const sp = el.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/picture", "spPr")[0];
  set(sp?.getElementsByTagNameNS("*", "ext")[0]);
}

const partPath = (target: string) => (target.startsWith("/") ? target.slice(1) : `word/${target}`).replace(/\/[^/]+\/\.\.\//g, "/");

/* ---------- Opening ---------- */

export async function openDocxForEditing(bytes: Uint8Array): Promise<{ content: JSONContent; base: WordBase }> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw new Error("There's no document inside this file.");
  const doc = parse(xml);
  if (doc.getElementsByTagName("parsererror").length) throw new Error("The document inside this file isn't valid XML.");
  const body = doc.getElementsByTagNameNS(W, "body")[0];
  if (!body) throw new Error("The document has no body.");

  const read = async (p: string) => ((await zip.file(p)?.async("string")) ?? "");
  const [relsXml, stylesXml, numberingXml, commentsXml, footXml, endXml, settingsXml] = await Promise.all([read("word/_rels/document.xml.rels"), read("word/styles.xml"), read("word/numbering.xml"), read("word/comments.xml"), read("word/footnotes.xml"), read("word/endnotes.xml"), read("word/settings.xml")]);
  const notes = new Map([...(footXml ? readNotes(parse(footXml), "f") : []), ...(endXml ? readNotes(parse(endXml), "e") : [])]);

  const rels = new Map<string, string>();
  if (relsXml) for (const r of Array.from(parse(relsXml).getElementsByTagNameNS(PKG, "Relationship"))) rels.set(r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? "");

  // Style id → heading level, from each style's name ("heading 2", "Title").
  const headingOf = new Map<string, number>();
  if (stylesXml) {
    for (const s of Array.from(parse(stylesXml).getElementsByTagNameNS(W, "style"))) {
      const id = val(s, "styleId");
      const name = (val(child(s, "name")) ?? "").toLowerCase();
      const m = /^heading (\d)$/.exec(name);
      if (id && m && Number(m[1]) <= 4) headingOf.set(id, Number(m[1]));
      if (id && name === "title") headingOf.set(id, 1);
    }
  }

  // numId → numbered or bulleted, from the level-0 format of its abstract definition.
  const ordered = new Map<string, boolean>();
  if (numberingXml) {
    const n = parse(numberingXml);
    const abstract = new Map<string, Element>();
    for (const a of Array.from(n.getElementsByTagNameNS(W, "abstractNum"))) abstract.set(val(a, "abstractNumId") ?? "", a);
    for (const num of Array.from(n.getElementsByTagNameNS(W, "num"))) {
      const a = abstract.get(val(child(num, "abstractNumId")) ?? "");
      const lvl = a ? kids(a).find((l) => isW(l, "lvl") && val(l, "ilvl") === "0") : null;
      const fmt = val(child(lvl, "numFmt")) ?? "bullet";
      ordered.set(val(num, "numId") ?? "", fmt !== "bullet" && fmt !== "none");
    }
  }

  const comments = new Map<string, string>();
  if (commentsXml) for (const c of Array.from(parse(commentsXml).getElementsByTagNameNS(W, "comment"))) comments.set(val(c, "id") ?? "", `${val(c, "author") ? `${val(c, "author")}: ` : ""}${textOf(c)}`);

  // Pictures, read once so locked pieces can show them.
  const pictures = new Map<string, string>();
  await Promise.all(
    [...rels.entries()].map(async ([id, target]) => {
      if (!/\.(png|jpe?g|gif|bmp|webp)$/i.test(target)) return;
      const f = zip.file(partPath(target));
      if (!f) return;
      const b64 = await f.async("base64");
      if (b64.length > 6_000_000) return;
      const ext = target.split(".").pop()!.toLowerCase();
      pictures.set(id, `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b64}`);
    }),
  );

  // The same file always gets the same id, so a draft recovered later still finds its pieces.
  let hash = 0x811c9dc5;
  for (let i = 0; i < xml.length; i++) hash = Math.imul(hash ^ xml.charCodeAt(i), 0x01000193);
  const id = `${(hash >>> 0).toString(36)}${xml.length.toString(36)}`;
  const els: Element[] = [];
  const kinds: Kind[] = [];
  const reg = (el: Element, kind: Kind) => {
    els.push(el);
    kinds.push(kind);
    return `${id}:${els.length - 1}`;
  };
  let fieldDepth = 0;
  let noteNo = 0;

  const locked = (el: Element, kindHint?: string): JSONContent => {
    const blip = el.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "blip")[0];
    const embed = blip?.getAttributeNS(R, "embed") ?? blip?.getAttribute("r:embed") ?? null;
    let kind = kindHint ?? "other";
    let label = textOf(el);
    let title = "";
    const more: Record<string, unknown> = {};
    const has = (n: string) => el.getElementsByTagNameNS(W, n).length > 0 || isW(el, n);
    if (el.localName === "oMath" || el.localName === "oMathPara") {
      kind = "math";
      label = Array.from(el.getElementsByTagNameNS("*", "t")).map((t) => t.textContent ?? "").join("") || "Equation";
    } else if (has("footnoteReference") || has("endnoteReference")) {
      kind = "note";
      label = String(++noteNo);
      const ref = el.getElementsByTagNameNS(W, "footnoteReference")[0] ?? el.getElementsByTagNameNS(W, "endnoteReference")[0]!;
      const key = `${ref.localName === "footnoteReference" ? "f" : "e"}${val(ref, "id") ?? ""}`;
      title = notes.get(key) ?? "";
      if (notes.has(key)) more.note = key;
    } else if (has("commentReference")) {
      kind = "comment";
      const cid = val(el.getElementsByTagNameNS(W, "commentReference")[0]!, "id") ?? "";
      title = comments.get(cid) ?? "Comment";
      label = "";
    } else if (["commentRangeStart", "commentRangeEnd", "bookmarkStart", "bookmarkEnd", "permStart", "permEnd"].includes(el.localName)) {
      kind = "mark";
      label = "";
    } else if (isW(el, "ins") || isW(el, "moveTo")) {
      kind = "ins";
      title = `Tracked insertion${val(el, "author") ? ` by ${val(el, "author")}` : ""}`;
      more.inner = innerOf(el);
    } else if (isW(el, "del") || isW(el, "moveFrom")) {
      kind = "del";
      title = `Tracked deletion${val(el, "author") ? ` by ${val(el, "author")}` : ""}`;
      more.inner = innerOf(el);
    } else if (embed && pictures.has(embed)) {
      kind = "image";
      title = "Picture";
      Object.assign(more, drawnSize(el));
    } else if (has("drawing") || has("pict") || has("object")) {
      kind = "image";
      label = label ? `Text box: ${label}` : el.getElementsByTagNameNS("*", "chart").length ? "Chart" : "Shape";
      title = "Kept as it is in Word";
    } else if (has("fldChar") || has("instrText") || isW(el, "fldSimple")) {
      kind = "field";
      title = "Field, kept as it is in Word";
    } else if (has("br")) {
      kind = "field";
      label = val(el.getElementsByTagNameNS(W, "br")[0]!, "type") === "column" ? "Column break" : "Page break";
    } else if (has("sym") || has("ptab")) {
      kind = "field";
      label = label || "•";
    } else if (!label && kindHint !== "field") kind = "mark";
    return { type: "wordInline", attrs: { wx: reg(el, "inline"), kind, label, title, img: kind === "image" && embed ? (pictures.get(embed) ?? null) : null, ...more } };
  };

  /** What a tracked change holds, as it would be with the tracking taken off. */
  const innerOf = (change: Element): string | null => {
    const plain = change.cloneNode(true) as Element;
    for (const t of Array.from(plain.getElementsByTagNameNS(W, "delText"))) {
      const now = plain.ownerDocument.createElementNS(W, "w:t");
      now.setAttributeNS(XML_NS, "xml:space", "preserve");
      now.textContent = t.textContent;
      t.replaceWith(now);
    }
    const kept = { fieldDepth, noteNo };
    const inner = inline(plain);
    ({ fieldDepth, noteNo } = kept);
    return inner.length ? JSON.stringify(inner) : null;
  };

  const runMarks = (rPr: Element | null): JSONContent["marks"] => {
    if (!rPr) return [];
    const marks: NonNullable<JSONContent["marks"]> = [];
    const on = (n: string) => {
      const e = child(rPr, n);
      return !!e && !offs(val(e));
    };
    if (on("b")) marks.push({ type: "bold" });
    if (on("i")) marks.push({ type: "italic" });
    const u = child(rPr, "u");
    if (u && !offs(val(u))) marks.push({ type: "underline" });
    if (on("strike") || on("dstrike")) marks.push({ type: "strike" });
    const va = val(child(rPr, "vertAlign"));
    if (va === "superscript") marks.push({ type: "superscript" });
    if (va === "subscript") marks.push({ type: "subscript" });
    const style: Record<string, string> = {};
    const colour = val(child(rPr, "color"));
    if (colour && /^[0-9a-f]{6}$/i.test(colour)) style.color = `#${colour.toUpperCase()}`;
    const sz = Number(val(child(rPr, "sz")));
    if (sz > 0) style.fontSize = `${sz / 2}pt`;
    const font = val(child(rPr, "rFonts"), "ascii") ?? val(child(rPr, "rFonts"), "hAnsi");
    if (font) style.fontFamily = font;
    if (Object.keys(style).length) marks.push({ type: "textStyle", attrs: style });
    const hl = val(child(rPr, "highlight"));
    const fill = val(child(rPr, "shd"), "fill");
    if (hl && HIGHLIGHTS[hl]) marks.push({ type: "highlight", attrs: { color: HIGHLIGHTS[hl] } });
    else if (fill && /^[0-9a-f]{6}$/i.test(fill)) marks.push({ type: "highlight", attrs: { color: `#${fill.toUpperCase()}` } });
    marks.push({ type: "wordRun", attrs: { rpr: new XMLSerializer().serializeToString(rPr) } });
    return marks;
  };

  const TEXTISH = new Set(["rPr", "t", "tab", "br", "cr", "noBreakHyphen", "softHyphen", "lastRenderedPageBreak"]);
  const run = (r: Element, extra: NonNullable<JSONContent["marks"]> = []): JSONContent[] => {
    const parts = kids(r);
    const fieldy = parts.some((c) => isW(c, "fldChar") || isW(c, "instrText"));
    const plain = parts.every((c) => c.namespaceURI === W && TEXTISH.has(c.localName) && !(isW(c, "br") && val(c, "type") && val(c, "type") !== "textWrapping"));
    if (fieldy || fieldDepth > 0 || !plain) {
      for (const c of parts) if (isW(c, "fldChar")) fieldDepth = Math.max(0, fieldDepth + (val(c, "fldCharType") === "begin" ? 1 : val(c, "fldCharType") === "end" ? -1 : 0));
      return extra.length ? [] : [locked(r, fieldy || fieldDepth > 0 ? "field" : undefined)];
    }
    const marks = [...(runMarks(child(r, "rPr")) ?? []), ...extra];
    const out: JSONContent[] = [];
    for (const c of parts) {
      const text = isW(c, "t") ? (c.textContent ?? "") : isW(c, "tab") ? "\t" : isW(c, "noBreakHyphen") ? "\u2011" : isW(c, "softHyphen") ? "\u00AD" : null;
      if (text) out.push({ type: "text", text, ...(marks.length ? { marks } : {}) });
      else if (isW(c, "br") || isW(c, "cr")) out.push({ type: "hardBreak" });
    }
    return out;
  };

  const inline = (p: Element): JSONContent[] => {
    const out: JSONContent[] = [];
    for (const c of kids(p)) {
      if (isW(c, "pPr") || isW(c, "proofErr")) continue;
      if (isW(c, "r")) out.push(...run(c));
      else if (isW(c, "hyperlink")) {
        const rid = c.getAttributeNS(R, "id") ?? c.getAttribute("r:id");
        const anchor = val(c, "anchor");
        const href = rid ? rels.get(rid) : anchor ? `#${anchor}` : null;
        const simple = kids(c).every((k) => isW(k, "r") || isW(k, "proofErr"));
        const before = fieldDepth;
        const pieces = simple && href && isSafeHref(href) ? kids(c).filter((k) => isW(k, "r")).flatMap((k) => run(k, [{ type: "link", attrs: { href } }])) : null;
        if (pieces && pieces.length && pieces.every((x) => x.type !== "wordInline") && fieldDepth === before) out.push(...pieces);
        else out.push(locked(c));
      } else out.push(locked(c));
    }
    return out;
  };

  const paraAttrs = (pPr: Element | null) => {
    const attrs: Record<string, unknown> = {};
    const jc = val(child(pPr, "jc"));
    if (jc === "center" || jc === "right" || jc === "both" || jc === "end") attrs.textAlign = jc === "both" ? "justify" : jc === "end" ? "right" : jc;
    const sp = child(pPr, "spacing");
    const line = Number(val(sp, "line"));
    if (line > 0 && (val(sp, "lineRule") ?? "auto") === "auto" && line !== 240) attrs.lineHeight = String(Math.round((line / 240) * 100) / 100);
    return attrs;
  };

  const isPageBreak = (p: Element) => {
    const rs = kids(p).filter((c) => !isW(c, "pPr"));
    return rs.length > 0 && rs.every((r) => isW(r, "r") && kids(r).every((k) => isW(k, "rPr") || (isW(k, "br") && val(k, "type") === "page") || isW(k, "lastRenderedPageBreak"))) && rs.some((r) => kids(r).some((k) => isW(k, "br")));
  };

  const blocks = (parent: Element, skipLastSect: boolean): JSONContent[] => {
    const out: JSONContent[] = [];
    let stack: { list: JSONContent; level: number; numId: string; ordered: boolean }[] = [];
    const children = kids(parent);
    for (const [i, c] of children.entries()) {
      if (skipLastSect && i === children.length - 1 && isW(c, "sectPr")) continue;
      if (isW(c, "p")) {
        const pPr = child(c, "pPr");
        if (isPageBreak(c) && !kids(c).some((k) => isW(k, "pPr") && child(k, "sectPr"))) {
          stack = [];
          out.push({ type: "pageBreak", attrs: { wx: reg(c, "pageBreak") } });
          continue;
        }
        const level = headingOf.get(val(child(pPr, "pStyle")) ?? "");
        const numPr = child(pPr, "numPr");
        const numId = val(child(numPr, "numId"));
        const ilvl = Math.min(8, Number(val(child(numPr, "ilvl")) ?? 0) || 0);
        const listed = !level && numId && numId !== "0";
        const content = inline(c);
        const node: JSONContent = level
          ? { type: "heading", attrs: { level, ...paraAttrs(pPr), wx: reg(c, `heading:${level}`) }, content }
          : { type: "paragraph", attrs: { ...paraAttrs(pPr), wx: reg(c, listed ? "list" : "paragraph") }, content };
        if (!content.length) delete node.content;
        if (!listed) {
          stack = [];
          out.push(node);
          continue;
        }
        const isOrdered = ordered.get(numId) ?? false;
        while (stack.length && stack.at(-1)!.level > ilvl) stack.pop();
        let top = stack.at(-1);
        if (top && top.level === ilvl && (top.ordered !== isOrdered || (ilvl === 0 && top.numId !== numId))) {
          stack.pop();
          top = stack.at(-1);
        }
        if (!top || top.level < ilvl) {
          const list: JSONContent = { type: isOrdered ? "orderedList" : "bulletList", content: [] };
          if (top) {
            const lastItem = top.list.content!.at(-1)!;
            lastItem.content!.push(list);
          } else out.push(list);
          stack.push({ list, level: ilvl, numId, ordered: isOrdered });
          top = stack.at(-1)!;
        }
        top.list.content!.push({ type: "listItem", content: [node] });
      } else if (isW(c, "tbl")) {
        stack = [];
        out.push(table(c));
      } else {
        stack = [];
        const label = textOf(c).replace(/\s+/g, " ").trim();
        out.push({ type: "wordBlock", attrs: { wx: reg(c, "block"), label: label.slice(0, 400), kind: isW(c, "sdt") ? "control" : label ? "other" : "mark" } });
      }
    }
    return out;
  };

  const table = (tbl: Element): JSONContent => {
    const node: JSONContent = { type: "table", attrs: { wx: reg(tbl, "table") }, content: [] };
    const open = new Map<number, JSONContent>(); // grid column → cell still being merged down
    for (const tr of kids(tbl).filter((k) => isW(k, "tr"))) {
      const header = !!child(child(tr, "trPr"), "tblHeader");
      const row: JSONContent = { type: "tableRow", attrs: { wx: reg(tr, "row") }, content: [] };
      let col = Number(val(child(child(tr, "trPr"), "gridBefore")) ?? 0) || 0;
      for (const tc of kids(tr).filter((k) => isW(k, "tc"))) {
        const tcPr = child(tc, "tcPr");
        const span = Number(val(child(tcPr, "gridSpan")) ?? 1) || 1;
        const vm = child(tcPr, "vMerge");
        const merge = vm ? (val(vm) ?? "continue") : null;
        if (merge === "continue" && open.has(col)) {
          const above = open.get(col)!;
          above.attrs!.rowspan = Number(above.attrs!.rowspan ?? 1) + 1;
          col += span;
          continue;
        }
        const content = blocks(tc, false);
        const cell: JSONContent = { type: header ? "tableHeader" : "tableCell", attrs: { colspan: span, rowspan: 1, wx: reg(tc, "cell") }, content: content.length ? content : [{ type: "paragraph" }] };
        if (merge === "restart") open.set(col, cell);
        else open.delete(col);
        row.content!.push(cell);
        col += span;
      }
      if (!row.content!.length) row.content!.push({ type: "tableCell", content: [{ type: "paragraph" }] });
      node.content!.push(row);
    }
    if (!node.content!.length) return { type: "wordBlock", attrs: { wx: node.attrs!.wx, label: "Table", kind: "other" } };
    return node;
  };

  const raw: JSONContent = { type: "doc", content: blocks(body, true) };
  if (!raw.content!.length) raw.content = [{ type: "paragraph" }];

  const headers: HeaderLine[] = [];
  const seen = new Set<string>();
  const evenToo = /<w:evenAndOddHeaders(?:\s*\/>|\s+w:val="(?:1|true|on)")/.test(settingsXml);
  for (const [s, sect] of Array.from(doc.getElementsByTagNameNS(W, "sectPr")).entries()) {
    const first = child(sect, "titlePg");
    for (const ref of kids(sect)) {
      if (!isW(ref, "headerReference") && !isW(ref, "footerReference")) continue;
      const pages = (val(ref, "type") ?? "default") as HeaderLine["pages"];
      if ((pages === "first" && (!first || offs(val(first)))) || (pages === "even" && !evenToo)) continue;
      const target = rels.get(ref.getAttributeNS(R, "id") ?? ref.getAttribute("r:id") ?? "");
      const path = target ? partPath(target) : "";
      const x = path && !seen.has(path) ? await read(path) : "";
      if (!x) continue;
      seen.add(path);
      const where = isW(ref, "headerReference") ? "header" : "footer";
      for (const [i, p] of partParagraphs(parse(x).documentElement).entries()) headers.push({ key: `${path}#${i}`, where, pages, section: s + 1, text: lineText(p) });
    }
  }

  const page = await readWordPage(zip, xml);
  if (page) raw.attrs = { page };
  // Normalise through the editor's schema so the prints match what the editor hands back.
  const content = getSchema(docExtensions()).nodeFromJSON(raw).toJSON() as JSONContent;
  const base: WordBase = { id, zip, xml, els, kinds, prints: new Map(), page, pageJson: JSON.stringify(content.attrs?.page ?? null), ordered, headers, notes };
  walkPrints(content, id, (wx, print) => base.prints.set(wx, print));
  return { content, base };
}

/** Each original piece in the document, with what it looks like in its place. */
function walkPrints(doc: JSONContent, id: string, visit: (wx: string, print: string, node: JSONContent) => void) {
  const walk = (n: JSONContent, ctx: string) => {
    const wx = n.attrs?.wx as string | undefined;
    if (wx && wx.startsWith(`${id}:`)) visit(wx, `${ctx}|${JSON.stringify(n)}`, n);
    const listy = n.type === "bulletList" || n.type === "orderedList";
    for (const c of n.content ?? []) walk(c, listy ? `${ctx}${n.type === "orderedList" ? "o" : "b"}` : n.type === "listItem" ? ctx : n.type === "blockquote" ? `${ctx}q` : n.type === "doc" ? "" : ctx);
  };
  walk(doc, "");
}

async function readWordPage(zip: JSZip, xml: string): Promise<PageSetup | null> {
  const sects = xml.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g);
  const sect = sects?.[sects.length - 1];
  if (!sect) return null;
  const attr = (tag: string, name: string) => Number(sect.match(new RegExp(`<w:${tag}\\b[^>]*\\bw:${name}="(\\d+)"`))?.[1] ?? NaN);
  const w = attr("pgSz", "w");
  const h = attr("pgSz", "h");
  if (!w || !h) return null;
  const landscape = /<w:pgSz\b[^>]*w:orient="landscape"/.test(sect) || w > h;
  const margin = attr("pgMar", "left") || 1440;
  const part = async (kind: "header" | "footer") => {
    const rid = sect.match(new RegExp(`<w:${kind}Reference\\b[^>]*w:type="default"[^>]*r:id="([^"]+)"|<w:${kind}Reference\\b[^>]*r:id="([^"]+)"[^>]*w:type="default"`));
    const id = rid?.[1] ?? rid?.[2];
    const rels = (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";
    const target = id ? rels.match(new RegExp(`Id="${id}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${id}"`)) : null;
    const t = target?.[1] ?? target?.[2];
    const x = t ? ((await zip.file(partPath(t))?.async("string")) ?? "") : "";
    return { xml: x, text: [...x.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("").trim() };
  };
  const header = await part("header");
  const footer = await part("footer");
  const numbers = /\bPAGE\b/.test(footer.xml);
  const footerText = numbers ? footer.text.replace(/\b(page|of)\b/gi, "").replace(/\d+/g, "").replace(/\s+/g, " ").trim() : footer.text;
  return pageFromWord(w, h, landscape, margin, header.text, footerText, numbers);
}

/* ---------- Saving ---------- */

export async function saveDocxKeeping(base: WordBase, json: JSONContent): Promise<Blob> {
  const zip = base.zip;
  const doc = parse(base.xml);
  const body = doc.getElementsByTagNameNS(W, "body")[0]!;
  const lastSect = kids(body).filter((k) => isW(k, "sectPr")).at(-1) ?? null;
  for (const k of kids(body)) if (k !== lastSect) k.remove();

  const read = async (p: string) => (await zip.file(p)?.async("string")) ?? null;
  const out = new JSZip();
  // A fresh copy of the package, so a failed save can't leave the base half changed.
  await Promise.all(Object.values(zip.files).filter((f) => !f.dir).map(async (f) => out.file(f.name, await f.async("uint8array"))));

  const relsDoc = parse((await read("word/_rels/document.xml.rels")) ?? `<Relationships xmlns="${PKG}"/>`);
  const typesDoc = parse((await read("[Content_Types].xml")) ?? `<Types xmlns="${CT}"/>`);
  const stylesXml = await read("word/styles.xml");
  const stylesDoc = stylesXml ? parse(stylesXml) : null;
  const numbering: { doc: Document | null } = { doc: null };
  const commentsAdded: { id: number; text: string }[] = [];
  let relSeq = 0;
  let mediaSeq = 0;
  let changeSeq = 0;
  let touchedStyles = false;

  const W_ = (name: string, attrs: Record<string, string> = {}, ...children: (Node | null)[]) => {
    const e = doc.createElementNS(W, `w:${name}`);
    for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, `w:${k}`, v);
    for (const c of children) if (c) e.appendChild(c);
    return e;
  };
  const clone = (el: Element) => doc.importNode(el, true) as Element;
  const order = (el: Element, list: string[]) => {
    const rank = (c: Element) => {
      const i = list.indexOf(c.localName);
      return i < 0 ? list.length : i;
    };
    const sorted = kids(el).map((c, i) => [c, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]);
    for (const [c] of sorted) el.appendChild(c);
  };
  const setChild = (parent: Element, name: string, attrs: Record<string, string> | null) => {
    for (const c of kids(parent)) if (isW(c, name)) c.remove();
    if (attrs) parent.appendChild(W_(name, attrs));
  };

  const addRel = (type: string, target: string, external = false) => {
    const root = relsDoc.documentElement;
    let id = `rIdCrate${++relSeq}`;
    while (Array.from(root.children).some((r) => r.getAttribute("Id") === id)) id = `rIdCrate${++relSeq}`;
    const r = relsDoc.createElementNS(PKG, "Relationship");
    r.setAttribute("Id", id);
    r.setAttribute("Type", `${REL}/${type}`);
    r.setAttribute("Target", target);
    if (external) r.setAttribute("TargetMode", "External");
    root.appendChild(r);
    return id;
  };
  const ensureType = (kind: "Default" | "Override", key: string, type: string) => {
    const root = typesDoc.documentElement;
    const attr = kind === "Default" ? "Extension" : "PartName";
    if (Array.from(root.children).some((c) => c.localName === kind && c.getAttribute(attr)?.toLowerCase() === key.toLowerCase())) return;
    const e = typesDoc.createElementNS(CT, kind);
    e.setAttribute(attr, key);
    e.setAttribute("ContentType", type);
    root.appendChild(e);
  };

  // Heading styles: the file's own "heading N" style, or a plain one added if it has none.
  const headingStyle = (level: number) => {
    const styles = stylesDoc ? Array.from(stylesDoc.getElementsByTagNameNS(W, "style")) : [];
    const found = styles.find((s) => (val(child(s, "name")) ?? "").toLowerCase() === `heading ${level}`);
    if (found) return val(found, "styleId")!;
    const sid = `Heading${level}`;
    if (stylesDoc && !styles.some((s) => val(s, "styleId") === sid)) {
      const x = parse(`<w:style ${WRAP} w:type="paragraph" w:styleId="${sid}"><w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${level - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[0, 32, 28, 26, 24][level]}"/></w:rPr></w:style>`).documentElement;
      stylesDoc.documentElement.appendChild(stylesDoc.importNode(x, true));
      touchedStyles = true;
    }
    return sid;
  };

  // New lists get their own numbering; lists that came from the file keep theirs.
  const abstractFor = new Map<boolean, string>();
  const newNum = async (isOrdered: boolean) => {
    if (!numbering.doc) {
      const x = await read("word/numbering.xml");
      numbering.doc = parse(x ?? `<w:numbering ${WRAP}/>`);
      if (!x) {
        addRel("numbering", "numbering.xml");
        ensureType("Override", "/word/numbering.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml");
      }
    }
    const nd: Document = numbering.doc;
    const root = nd.documentElement;
    const ids = (tag: string, attr: string) => Array.from(nd.getElementsByTagNameNS(W, tag)).map((e) => Number(val(e, attr)) || 0);
    let aid = abstractFor.get(isOrdered);
    if (!aid) {
      aid = String(Math.max(0, ...ids("abstractNum", "abstractNumId")) + 1);
      const lvls = Array.from({ length: 9 }, (_, l) => {
        const fmt = isOrdered ? ["decimal", "lowerLetter", "lowerRoman"][l % 3] : "bullet";
        const text = isOrdered ? `%${l + 1}.` : ["•", "◦", "▪"][l % 3];
        return `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (l + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
      }).join("");
      const a = nd.importNode(parse(`<w:abstractNum ${WRAP} w:abstractNumId="${aid}"><w:multiLevelType w:val="hybridMultilevel"/>${lvls}</w:abstractNum>`).documentElement, true);
      const firstNum = kids(root).find((k) => isW(k, "num"));
      root.insertBefore(a, firstNum ?? null);
      abstractFor.set(isOrdered, aid);
    }
    const numId = String(Math.max(0, ...ids("num", "numId")) + 1);
    const num = nd.importNode(parse(`<w:num ${WRAP} w:numId="${numId}"><w:abstractNumId w:val="${aid}"/></w:num>`).documentElement, true);
    const cleanup = kids(root).find((k) => isW(k, "numIdMacAtCleanup"));
    root.insertBefore(num, cleanup ?? null);
    base.ordered.set(numId, isOrdered);
    return numId;
  };

  const validWx = (n: JSONContent) => {
    const wx = n.attrs?.wx as string | undefined;
    if (!wx || !wx.startsWith(`${base.id}:`)) return null;
    const i = Number(wx.slice(base.id.length + 1));
    return Number.isInteger(i) && base.els[i] ? i : null;
  };
  const used = new Set<number>();
  // Untouched pieces, found the same way they were printed when the file was opened.
  const same = new Set<string>();
  walkPrints(json, base.id, (wx, print) => {
    if (base.prints.get(wx) === print) same.add(wx);
  });
  const firstUse = (i: number | null) => {
    if (i === null || used.has(i)) return false;
    used.add(i);
    return true;
  };

  /* Footnotes: changed ones are rewritten, new ones added */
  const noteDocs = new Map<string, Document>();
  const noteDoc = async (kind: "footnotes" | "endnotes") => {
    let d = noteDocs.get(kind);
    if (!d) {
      const x = await read(`word/${kind}.xml`);
      d = parse(x ?? EMPTY_NOTES);
      if (!x) {
        addRel(kind, `${kind}.xml`);
        ensureType("Override", `/word/${kind}.xml`, `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml`);
      }
      noteDocs.set(kind, d);
    }
    return d;
  };
  const noteStyle = stylesDoc ? (Array.from(stylesDoc.getElementsByTagNameNS(W, "style")).find((s) => (val(child(s, "name")) ?? "").toLowerCase() === "footnote text") ?? null) : null;
  const newNotes = new Map<JSONContent, number>();
  const visitNotes = async (n: JSONContent): Promise<void> => {
    if (n.type === "wordInline" && n.attrs?.kind === "note") {
      const key = n.attrs.note as string | null;
      const text = String(n.attrs.title ?? "");
      if (key && base.notes.has(key)) {
        if (base.notes.get(key) !== text) {
          const d = await noteDoc(key[0] === "f" ? "footnotes" : "endnotes");
          const el = kids(d.documentElement).find((e) => val(e, "id") === key.slice(1));
          if (el) setNote(el, text);
        }
      } else if (validWx(n) === null && !newNotes.has(n)) {
        const d = await noteDoc("footnotes");
        const next = Math.max(0, ...kids(d.documentElement).map((e) => Number(val(e, "id")) || 0)) + 1;
        d.documentElement.appendChild(newNote(d, next, text, noteStyle ? val(noteStyle, "styleId") : null));
        newNotes.set(n, next);
      }
    }
    for (const c of n.content ?? []) await visitNotes(c);
  };
  await visitNotes(json);

  /* Runs */
  const commentIdBase = Math.max(-1, ...Array.from(doc.getElementsByTagNameNS(W, "commentRangeStart")).map((e) => Number(val(e, "id")) || 0), ...(((await read("word/comments.xml")) ?? "").match(/w:id="(\d+)"/g) ?? []).map((m) => Number(m.slice(6, -1)))) + 1;
  const rPrFor = (marks: NonNullable<JSONContent["marks"]>) => {
    const by = new Map(marks.map((m) => [m.type, m]));
    const raw = by.get("wordRun")?.attrs?.rpr as string | undefined;
    const rPr = raw ? clone(parse(raw).documentElement) : W_("rPr");
    // The stored properties carry their own namespace declarations; the document already has them.
    for (const at of Array.from(rPr.attributes)) if (at.name.startsWith("xmlns")) rPr.removeAttributeNode(at);
    for (const n of ["b", "bCs", "i", "iCs", "u", "strike", "dstrike", "color", "sz", "szCs", "highlight", "shd", "vertAlign"]) setChild(rPr, n, null);
    const style = (by.get("textStyle")?.attrs ?? {}) as { color?: string | null; fontSize?: string | null; fontFamily?: string | null };
    if (by.has("bold")) rPr.appendChild(W_("b"));
    if (by.has("italic")) rPr.appendChild(W_("i"));
    if (by.has("underline")) rPr.appendChild(W_("u", { val: "single" }));
    if (by.has("strike")) rPr.appendChild(W_("strike"));
    if (by.has("superscript")) rPr.appendChild(W_("vertAlign", { val: "superscript" }));
    else if (by.has("subscript")) rPr.appendChild(W_("vertAlign", { val: "subscript" }));
    const colour = /^#([0-9a-f]{6})$/i.exec(style.color ?? "")?.[1];
    if (colour) rPr.appendChild(W_("color", { val: colour.toUpperCase() }));
    const pt = Number(String(style.fontSize ?? "").replace(/pt$/, "").replace(/px$/, ""));
    if (pt > 0) {
      const half = String(Math.round((String(style.fontSize).endsWith("px") ? pt * 0.75 : pt) * 2));
      rPr.appendChild(W_("sz", { val: half }));
      rPr.appendChild(W_("szCs", { val: half }));
    }
    let fonts = child(rPr, "rFonts");
    const family = by.has("code") ? "Courier New" : style.fontFamily ? style.fontFamily.split(",")[0]!.replace(/["']/g, "").trim() : null;
    if (family) {
      if (!fonts) rPr.appendChild((fonts = W_("rFonts")));
      for (const k of ["ascii", "hAnsi", "cs"]) fonts.setAttributeNS(W, `w:${k}`, family);
    } else if (fonts) {
      for (const k of ["ascii", "hAnsi", "cs"]) fonts.removeAttributeNS(W, k);
      if (!fonts.attributes.length) fonts.remove();
    }
    const hl = by.get("highlight");
    if (hl) {
      const c = String(hl.attrs?.color ?? "#FFFF00").toUpperCase();
      const named = Object.entries(HIGHLIGHTS).find(([, h]) => h === c)?.[0];
      rPr.appendChild(named ? W_("highlight", { val: named }) : W_("shd", { val: "clear", color: "auto", fill: c.replace("#", "") }));
    }
    if (by.has("link") && !child(rPr, "rStyle")) {
      rPr.appendChild(W_("rStyle", { val: "Hyperlink" }));
      if (!colour) rPr.appendChild(W_("color", { val: "0563C1" }));
      if (!by.has("underline")) rPr.appendChild(W_("u", { val: "single" }));
    }
    order(rPr, RPR_ORDER);
    return rPr.children.length ? rPr : null;
  };
  const textRun = (text: string, rPr: Element | null) => {
    const r = W_("r", {}, rPr);
    let buf = "";
    const flush = () => {
      if (!buf) return;
      const t = W_("t");
      if (/^\s|\s$/.test(buf)) t.setAttributeNS(XML_NS, "xml:space", "preserve");
      t.textContent = buf;
      r.appendChild(t);
      buf = "";
    };
    for (const ch of text) {
      if (ch === "\t" || ch === "\u2011" || ch === "\u00AD") {
        flush();
        r.appendChild(W_(ch === "\t" ? "tab" : ch === "\u2011" ? "noBreakHyphen" : "softHyphen"));
      } else buf += ch;
    }
    flush();
    return r;
  };
  const runs = (nodes: JSONContent[] | undefined, p: Element) => {
    let link: { href: string; el: Element } | null = null;
    let note: { text: string; id: number } | null = null;
    const closeNote = () => {
      if (!note) return;
      p.appendChild(W_("commentRangeEnd", { id: String(note.id) }));
      p.appendChild(W_("r", {}, W_("rPr", {}, W_("rStyle", { val: "CommentReference" })), W_("commentReference", { id: String(note.id) })));
      note = null;
    };
    for (const n of nodes ?? []) {
      const marks = n.marks ?? [];
      const href = marks.find((m) => m.type === "link")?.attrs?.href as string | undefined;
      const noteMark = marks.find((m) => m.type === "note");
      const noteText = noteMark ? commentForWord(noteMark.attrs ?? {}) : "";
      if (note && note.text !== noteText) closeNote();
      if (noteText && !note) {
        note = { text: noteText, id: commentIdBase + commentsAdded.length };
        commentsAdded.push({ id: note.id, text: noteText });
        p.appendChild(W_("commentRangeStart", { id: String(note.id) }));
      }
      if (link && link.href !== href) link = null;
      let target: Element = p;
      if (href && isSafeHref(href) && n.type === "text") {
        if (!link) {
          const h: Element = href.startsWith("#") ? W_("hyperlink", { anchor: href.slice(1), history: "1" }) : W_("hyperlink", { history: "1" });
          if (!href.startsWith("#")) h.setAttributeNS(R, "r:id", addRel("hyperlink", href, true));
          p.appendChild(h);
          link = { href, el: h };
        }
        target = link.el;
      }
      if (n.type === "text") target.appendChild(textRun(n.text ?? "", rPrFor(marks)));
      else if (n.type === "hardBreak") target.appendChild(W_("r", {}, rPrFor(marks), W_("br")));
      else if (n.type === "wordInline") {
        const i = validWx(n);
        if (i !== null) {
          const piece = clone(base.els[i]!);
          if (n.attrs?.kind === "image") setDrawnSize(piece, Number(n.attrs.w), Number(n.attrs.h));
          target.appendChild(piece);
        } else if (newNotes.has(n)) target.appendChild(W_("r", {}, W_("rPr", {}, W_("vertAlign", { val: "superscript" })), W_("footnoteReference", { id: String(newNotes.get(n)) })));
        // From another file, or a draft of an earlier version of this one: rebuilt from what the editor knows.
        else if (n.attrs?.img) {
          const p = image({ type: "image", attrs: { src: n.attrs.img, alt: n.attrs.label, width: n.attrs.w, height: n.attrs.h } });
          if (p?.firstElementChild) target.appendChild(p.firstElementChild);
        } else if (n.attrs?.label && (n.attrs.kind === "ins" || n.attrs.kind === "del")) {
          const r = textRun(String(n.attrs.label), null);
          if (n.attrs.kind === "del") for (const t of kids(r).filter((k) => isW(k, "t"))) {
            const gone = W_("delText");
            gone.setAttributeNS(XML_NS, "xml:space", "preserve");
            gone.textContent = t.textContent;
            t.replaceWith(gone);
          }
          target.appendChild(W_(n.attrs.kind, { id: String(80000 + ++changeSeq), author: / by (.+)$/.exec(String(n.attrs.title))?.[1] ?? "Unknown" }, r));
        } else if (n.attrs?.label) target.appendChild(textRun(String(n.attrs.label), null));
      } else if (n.content) runs(n.content, p);
    }
    closeNote();
  };

  /* Blocks */
  type Ctx = { list?: { ordered: boolean; level: number; numId: string }; quote?: boolean };
  const paragraph = async (n: JSONContent, ctx: Ctx, extraPPr?: (pPr: Element) => void) => {
    const i = validWx(n);
    const first = firstUse(i);
    if (first && same.has(n.attrs!.wx as string)) return clone(base.els[i!]!);
    const orig = i !== null && isW(base.els[i]!, "p") ? base.els[i]! : null;
    const p = W_("p");
    const pPr = orig && child(orig, "pPr") ? clone(child(orig, "pPr")!) : W_("pPr");
    if (!first) setChild(pPr, "sectPr", null);
    const origKind = i !== null ? base.kinds[i] : null;
    if (n.type === "heading") {
      const level = Number(n.attrs?.level ?? 1);
      if (origKind !== `heading:${level}`) setChild(pPr, "pStyle", { val: headingStyle(level) });
    } else if (origKind?.startsWith("heading:")) setChild(pPr, "pStyle", null);
    if (ctx.list) {
      const numPr = W_("numPr", {}, W_("ilvl", { val: String(ctx.list.level) }), W_("numId", { val: ctx.list.numId }));
      setChild(pPr, "numPr", null);
      pPr.appendChild(numPr);
      if (!orig || origKind !== "list") setChild(pPr, "ind", null);
    } else if (child(pPr, "numPr")) {
      setChild(pPr, "numPr", null);
      setChild(pPr, "ind", null);
    }
    const align = n.attrs?.textAlign as string | null | undefined;
    setChild(pPr, "jc", align && align !== "left" ? { val: align === "justify" ? "both" : align } : null);
    const lh = Number(n.attrs?.lineHeight);
    let sp = child(pPr, "spacing");
    if (lh > 0) {
      if (!sp) pPr.appendChild((sp = W_("spacing")));
      sp.setAttributeNS(W, "w:line", String(Math.round(lh * 240)));
      sp.setAttributeNS(W, "w:lineRule", "auto");
    } else if (sp && (val(sp, "lineRule") ?? "auto") === "auto") {
      sp.removeAttributeNS(W, "line");
      sp.removeAttributeNS(W, "lineRule");
      if (!sp.attributes.length) sp.remove();
    }
    if (ctx.quote && !orig) pPr.appendChild(W_("ind", { left: "720" }));
    extraPPr?.(pPr);
    order(pPr, PPR_ORDER);
    if (pPr.children.length) p.appendChild(pPr);
    runs(n.content, p);
    return p;
  };

  const image = (n: JSONContent) => {
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(String(n.attrs?.src ?? ""));
    if (!m) return null;
    const bin = atob(m[2]!);
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    const size = imageSize(bytes);
    if (!size) return null;
    const ext = size.type === "jpg" ? "jpeg" : size.type;
    const name = `crate-image-${Date.now().toString(36)}-${++mediaSeq}.${ext}`;
    out.file(`word/media/${name}`, bytes);
    ensureType("Default", ext, `image/${ext}`);
    const rid = addRel("image", `media/${name}`);
    const shown = shownSize(n, size, 600);
    const cx = Math.round(shown.w * EMU);
    const cy = Math.round(shown.h * EMU);
    const alt = String(n.attrs?.alt ?? "").replace(/[<>&"]/g, "");
    const pid = 90000 + Math.floor(Math.random() * 9000) * 10 + mediaSeq;
    const x = `<w:p ${WRAP}><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pid}" name="Picture ${pid}" descr="${alt}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pid}" name="${name}" descr="${alt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    return doc.importNode(parse(x).documentElement, true) as Element;
  };

  const tableEl = async (n: JSONContent): Promise<Element> => {
    const i = validWx(n);
    const first = firstUse(i);
    if (first && same.has(n.attrs!.wx as string)) return clone(base.els[i!]!);
    const orig = i !== null && isW(base.els[i]!, "tbl") ? base.els[i]! : null;
    const rows = n.content ?? [];
    // Where each cell sits on the grid, so merged cells become Word's gridSpan and vMerge.
    const grid: { cell: JSONContent; start: boolean; colspan: number }[][] = rows.map(() => []);
    rows.forEach((row, r) => {
      let col = 0;
      for (const cell of row.content ?? []) {
        while (grid[r]![col]) col++;
        const cs = Math.max(1, Number(cell.attrs?.colspan ?? 1));
        const rs = Math.max(1, Number(cell.attrs?.rowspan ?? 1));
        for (let dr = 0; dr < rs && r + dr < rows.length; dr++) for (let dc = 0; dc < cs; dc++) grid[r + dr]![col + dc] = { cell, start: dr === 0 && dc === 0, colspan: cs };
        col += cs;
      }
    });
    const width = Math.max(1, ...grid.map((g) => g.length));
    const tbl = W_("tbl");
    const origGrid = orig ? child(orig, "tblGrid") : null;
    tbl.appendChild(orig && child(orig, "tblPr") ? clone(child(orig, "tblPr")!) : W_("tblPr", {}, W_("tblW", { w: "5000", type: "pct" }), W_("tblBorders", {}, ...["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => W_(s, { val: "single", sz: "4", space: "0", color: "BFBFBF" }))), W_("tblLook", { val: "04A0" })));
    if (origGrid && kids(origGrid).length === width) tbl.appendChild(clone(origGrid));
    else tbl.appendChild(W_("tblGrid", {}, ...Array.from({ length: width }, () => W_("gridCol", { w: String(Math.floor(9000 / width)) }))));
    for (const [r, row] of rows.entries()) {
      const ri = validWx(row);
      const origRow = ri !== null && isW(base.els[ri]!, "tr") ? base.els[ri]! : null;
      const tr = W_("tr");
      if (origRow && child(origRow, "trPr")) tr.appendChild(clone(child(origRow, "trPr")!));
      else if ((row.content ?? []).length && (row.content ?? []).every((c) => c.type === "tableHeader")) tr.appendChild(W_("trPr", {}, W_("tblHeader")));
      for (let col = 0; col < width; ) {
        const slot = grid[r]![col];
        if (!slot) {
          tr.appendChild(W_("tc", {}, W_("tcPr"), W_("p")));
          col++;
          continue;
        }
        const ci = validWx(slot.cell);
        const origCell = ci !== null && isW(base.els[ci]!, "tc") ? base.els[ci]! : null;
        const tcPr = origCell && child(origCell, "tcPr") ? clone(child(origCell, "tcPr")!) : W_("tcPr");
        setChild(tcPr, "gridSpan", slot.colspan > 1 ? { val: String(slot.colspan) } : null);
        setChild(tcPr, "vMerge", null);
        const rs = Number(slot.cell.attrs?.rowspan ?? 1);
        if (rs > 1) tcPr.appendChild(W_("vMerge", slot.start ? { val: "restart" } : {}));
        order(tcPr, ["cnfStyle", "tcW", "gridSpan", "hMerge", "vMerge", "tcBorders", "shd", "noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"]);
        const tc = W_("tc", {}, tcPr);
        if (slot.start) {
          firstUse(ci);
          for (const b of await blockEls(slot.cell.content ?? [], {})) tc.appendChild(b);
        }
        if (!kids(tc).some((k) => isW(k, "p")) || !isW(kids(tc).at(-1)!, "p")) tc.appendChild(W_("p"));
        tr.appendChild(tc);
        col += slot.colspan;
      }
      tbl.appendChild(tr);
    }
    return tbl;
  };

  const listNumId = async (list: JSONContent, isOrdered: boolean, parent?: { ordered: boolean; numId: string }) => {
    if (parent && parent.ordered === isOrdered) return parent.numId;
    // The numbering this list had in the file, from its first item that came from there.
    for (const li of list.content ?? []) {
      const i = validWx(li.content?.[0] ?? {});
      const numId = i !== null ? val(child(child(child(base.els[i]!, "pPr"), "numPr"), "numId")) : null;
      if (numId && numId !== "0" && (base.ordered.get(numId) ?? false) === isOrdered) return numId;
    }
    return newNum(isOrdered);
  };

  const blockEls = async (nodes: JSONContent[], ctx: Ctx): Promise<Element[]> => {
    const res: Element[] = [];
    for (const n of nodes) {
      switch (n.type) {
        case "paragraph":
        case "heading":
          res.push(await paragraph(n, ctx));
          break;
        case "bulletList":
        case "orderedList": {
          const isOrdered = n.type === "orderedList";
          const level = ctx.list ? Math.min(8, ctx.list.level + 1) : 0;
          const numId = await listNumId(n, isOrdered, ctx.list);
          for (const li of n.content ?? []) {
            const [head, ...rest] = li.content ?? [];
            if (head) res.push(...(head.type === "paragraph" ? [await paragraph(head, { ...ctx, list: { ordered: isOrdered, level, numId } })] : await blockEls([head], ctx)));
            for (const r of rest) res.push(...(await blockEls([r], r.type === "bulletList" || r.type === "orderedList" ? { ...ctx, list: { ordered: isOrdered, level, numId } } : { ...ctx, list: undefined })));
          }
          break;
        }
        case "taskList":
          for (const li of n.content ?? []) {
            const [head, ...rest] = li.content ?? [];
            if (head) res.push(await paragraph({ ...head, attrs: { ...head.attrs, wx: null }, content: [{ type: "text", text: li.attrs?.checked ? "☒ " : "☐ " }, ...(head.content ?? [])] }, { quote: ctx.quote }));
            res.push(...(await blockEls(rest, ctx)));
          }
          break;
        case "blockquote":
          res.push(...(await blockEls(n.content ?? [], { ...ctx, quote: true })));
          break;
        case "codeBlock":
          for (const line of (n.content ?? []).map((t) => t.text ?? "").join("").split("\n")) {
            res.push(await paragraph({ type: "paragraph", content: line ? [{ type: "text", text: line, marks: [{ type: "code" }] }] : [] }, ctx, (pPr) => pPr.appendChild(W_("shd", { val: "clear", color: "auto", fill: "F2F0EB" }))));
          }
          break;
        case "pageBreak": {
          const i = validWx(n);
          if (firstUse(i) && same.has(n.attrs!.wx as string)) res.push(clone(base.els[i!]!));
          else res.push(W_("p", {}, W_("r", {}, W_("br", { type: "page" }))));
          break;
        }
        case "horizontalRule":
          res.push(W_("p", {}, W_("pPr", {}, W_("pBdr", {}, W_("bottom", { val: "single", sz: "6", space: "1", color: "BBBBBB" })))));
          break;
        case "table":
          res.push(await tableEl(n));
          break;
        case "image": {
          const p = image(n);
          if (p) res.push(p);
          break;
        }
        case "wordBlock": {
          const i = validWx(n);
          if (i !== null && firstUse(i)) res.push(clone(base.els[i]!));
          else if (n.attrs?.label) res.push(await paragraph({ type: "paragraph", content: [{ type: "text", text: String(n.attrs.label) }] }, ctx));
          break;
        }
        case "appBlock":
          res.push(await paragraph({ type: "paragraph", content: [{ type: "text", text: `[Interactive block: ${String(n.attrs?.name ?? "")}]`, marks: [{ type: "italic" }] }] }, ctx));
          break;
        default:
          if (n.content) res.push(...(await blockEls(n.content, ctx)));
      }
    }
    return res;
  };

  for (const el of await blockEls(json.content ?? [], {})) body.insertBefore(el, lastSect);
  if (!kids(body).some((k) => isW(k, "p") || isW(k, "tbl"))) body.insertBefore(W_("p"), lastSect);

  // A copied paragraph brings its footnote mark along; each mark needs a note of its own.
  const marked = new Set<string>();
  for (const ref of ["footnoteReference", "endnoteReference"].flatMap((t) => Array.from(body.getElementsByTagNameNS(W, t)))) {
    const kind = ref.localName === "footnoteReference" ? "footnotes" : "endnotes";
    const key = `${kind}${val(ref, "id")}`;
    if (!marked.has(key)) {
      marked.add(key);
      continue;
    }
    const d = await noteDoc(kind);
    const all = kids(d.documentElement);
    const note = all.find((e) => val(e, "id") === val(ref, "id"))?.cloneNode(true) as Element | undefined;
    if (!note) continue;
    const next = String(Math.max(0, ...all.map((e) => Number(val(e, "id")) || 0)) + 1);
    note.setAttributeNS(W, "w:id", next);
    d.documentElement.appendChild(note);
    ref.setAttributeNS(W, "w:id", next);
    marked.add(`${kind}${next}`);
  }
  for (const [kind, d] of noteDocs) out.file(`word/${kind}.xml`, serialize(d));

  // Page setup, header and footer, only when they were changed in Crate.
  const pageNow = (json.attrs?.page ?? null) as PageSetup | null;
  const lines = (json.attrs?.wordParts ?? null) as Record<string, string> | null;
  if (JSON.stringify(pageNow) !== base.pageJson && pageNow && lastSect) await applyPage(pageNow, base.page, lastSect);
  if (lines) await applyLines(lines);

  if (commentsAdded.length) {
    const x = await read("word/comments.xml");
    const cd = parse(x ?? `<w:comments ${WRAP}/>`);
    if (!x) {
      addRel("comments", "comments.xml");
      ensureType("Override", "/word/comments.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml");
    }
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    for (const c of commentsAdded) {
      const e = cd.createElementNS(W, "w:comment");
      e.setAttributeNS(W, "w:id", String(c.id));
      e.setAttributeNS(W, "w:author", "Crate");
      e.setAttributeNS(W, "w:initials", "CR");
      e.setAttributeNS(W, "w:date", now);
      const p = cd.createElementNS(W, "w:p");
      const r = cd.createElementNS(W, "w:r");
      const t = cd.createElementNS(W, "w:t");
      t.setAttributeNS(XML_NS, "xml:space", "preserve");
      t.textContent = c.text;
      r.appendChild(t);
      p.appendChild(r);
      e.appendChild(p);
      cd.documentElement.appendChild(e);
    }
    out.file("word/comments.xml", serialize(cd));
  }

  async function applyLines(edits: Record<string, string>) {
    const parts = new Map<string, Document>();
    for (const line of base.headers) {
      const text = edits[line.key];
      if (text === undefined || text === line.text) continue;
      const [path, i] = line.key.split("#") as [string, string];
      let d = parts.get(path);
      if (!d) parts.set(path, (d = parse((await read(path))!)));
      const p = partParagraphs(d.documentElement)[Number(i)];
      if (p) setLine(p, text);
    }
    for (const [path, d] of parts) out.file(path, serialize(d));
    for (const kind of ["footer", "header"] as const) {
      const text = edits[`new:${kind}`];
      if (!text) continue;
      const d = parse(`<w:${kind === "header" ? "hdr" : "ftr"} ${WRAP}><w:p/></w:${kind === "header" ? "hdr" : "ftr"}>`);
      setLine(d.documentElement.firstElementChild!, text);
      const name = `${kind}-crate.xml`;
      out.file(`word/${name}`, serialize(d));
      ensureType("Override", `/word/${name}`, `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml`);
      let sect = body.getElementsByTagNameNS(W, "sectPr")[0];
      if (!sect) body.appendChild((sect = W_("sectPr")));
      const ref = W_(`${kind}Reference`, { type: "default" });
      ref.setAttributeNS(R, "r:id", addRel(kind, name));
      sect.insertBefore(ref, sect.firstChild);
    }
  }

  async function applyPage(p: PageSetup, before: PageSetup | null, sect: Element) {
    const paper = (x: PageSetup | null) => JSON.stringify([x?.size, x?.orientation, x?.margin]);
    const { w, h, m } = pageDims(p);
    const pw = Math.min(w, h);
    const ph = Math.max(w, h);
    const land = p.orientation === "landscape";
    const sz = W_("pgSz", { w: String(mmToTwips(land ? ph : pw)), h: String(mmToTwips(land ? pw : ph)), ...(land ? { orient: "landscape" } : {}) });
    const oldMar = child(sect, "pgMar");
    const mar = W_("pgMar", { top: String(mmToTwips(m)), right: String(mmToTwips(m)), bottom: String(mmToTwips(m)), left: String(mmToTwips(m)), header: val(oldMar, "header") ?? "708", footer: val(oldMar, "footer") ?? "708", gutter: val(oldMar, "gutter") ?? "0" });
    // Only when the paper itself was changed: the file's own margins needn't match a preset.
    if (paper(p) !== paper(before)) {
      setChild(sect, "pgSz", null);
      setChild(sect, "pgMar", null);
      sect.appendChild(sz);
      sect.appendChild(mar);
    }
    for (const kind of ["header", "footer"] as const) {
      if (lines) continue; // Written line by line in applyLines.
      const text = kind === "header" ? p.header : p.footer;
      const numbers = kind === "footer" && p.numbers;
      const was = kind === "header" ? (before?.header ?? "") : `${before?.footer ?? ""}|${before?.numbers ?? false}`;
      const now = kind === "header" ? (text ?? "") : `${text ?? ""}|${numbers}`;
      if (was === now) continue;
      const refEl = kids(sect).find((k) => isW(k, `${kind}Reference`) && val(k, "type") === "default");
      const rid = refEl ? (refEl.getAttributeNS(R, "id") ?? refEl.getAttribute("r:id")) : null;
      const rel = rid ? Array.from(relsDoc.documentElement.children).find((r) => r.getAttribute("Id") === rid) : null;
      let path = rel ? partPath(rel.getAttribute("Target") ?? "") : null;
      const tag = kind === "header" ? "hdr" : "ftr";
      const partXml = path ? await read(path) : null;
      const part = parse(partXml ?? `<w:${tag} ${WRAP}/>`);
      const firstPPr = part.getElementsByTagNameNS(W, "pPr")[0] ?? null;
      for (const k of kids(part.documentElement)) k.remove();
      const pe = part.createElementNS(W, "w:p");
      if (firstPPr) pe.appendChild(firstPPr);
      const addText = (s: string) => {
        const r = part.createElementNS(W, "w:r");
        const t = part.createElementNS(W, "w:t");
        t.setAttributeNS(XML_NS, "xml:space", "preserve");
        t.textContent = s;
        r.appendChild(t);
        pe.appendChild(r);
      };
      if (text) addText(text);
      if (numbers) {
        addText(text ? "    Page " : "Page ");
        const f = part.createElementNS(W, "w:fldSimple");
        f.setAttributeNS(W, "w:instr", " PAGE ");
        const r = part.createElementNS(W, "w:r");
        const t = part.createElementNS(W, "w:t");
        t.textContent = "1";
        r.appendChild(t);
        f.appendChild(r);
        pe.appendChild(f);
      }
      part.documentElement.appendChild(pe);
      if (!path) {
        const name = `${kind}-crate.xml`;
        path = `word/${name}`;
        const id = addRel(kind, name);
        ensureType("Override", `/${path}`, `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml`);
        const ref = W_(`${kind}Reference`, { type: "default" });
        ref.setAttributeNS(R, "r:id", id);
        // References come first in a section, headers before footers.
        const after = kind === "footer" ? kids(sect).filter((k) => isW(k, "headerReference")).at(-1)?.nextSibling ?? sect.firstChild : sect.firstChild;
        sect.insertBefore(ref, after ?? null);
      }
      out.file(path, serialize(part));
    }
    order(sect, ["headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar", "paperSrc", "pgBorders", "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter", "docGrid", "printerSettings", "sectPrChange"]);
  }

  out.file("word/document.xml", serialize(doc));
  out.file("word/_rels/document.xml.rels", serialize(relsDoc));
  out.file("[Content_Types].xml", serialize(typesDoc));
  if (touchedStyles && stylesDoc) out.file("word/styles.xml", serialize(stylesDoc));
  if (numbering.doc) out.file("word/numbering.xml", serialize(numbering.doc));
  return out.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression: "DEFLATE" });
}
