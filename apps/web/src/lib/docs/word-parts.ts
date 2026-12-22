/**
 * The parts of a Word file that sit outside its main text: headers, footers and footnotes.
 * Each header or footer paragraph is shown as one line of text in which things that aren't plain
 * text stand as {page}, {pages}, {date}, {tab}, {picture} or {field}. Writing a line back keeps those
 * pieces, and the formatting of the words around them, as Word made them.
 */
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const XML_NS = "http://www.w3.org/XML/1998/namespace";

export interface HeaderLine {
  /** "word/header1.xml#0", or "new:header" for one the file doesn't have yet. */
  key: string;
  where: "header" | "footer";
  pages: "default" | "first" | "even";
  /** From 1. */
  section: number;
  text: string;
}

const is = (el: Element, name: string) => el.namespaceURI === W && el.localName === name;
const val = (el: Element, name: string) => el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`);
const TOKEN = /\{(page|pages|date|tab|picture|field)\}/;

/** A part's own paragraphs, not those inside text boxes. */
export const partParagraphs = (root: Element) =>
  Array.from(root.getElementsByTagNameNS(W, "p")).filter((p) => {
    for (let e = p.parentElement; e && e !== root; e = e.parentElement) if (is(e, "p")) return false;
    return true;
  });

interface Piece {
  name: string | null;
  text: string;
  els: Element[];
}

const fieldName = (code: string) => (/^\s*PAGE\b/i.test(code) ? "page" : /^\s*(NUMPAGES|SECTIONPAGES)\b/i.test(code) ? "pages" : /^\s*(DATE|TIME)\b/i.test(code) ? "date" : "field");

function pieces(p: Element): { list: Piece[]; hidden: Element[] } {
  const list: Piece[] = [];
  const hidden: Element[] = [];
  const text = (el: Element, s: string) => {
    const last = list.at(-1);
    if (last && last.name === null) {
      last.els.push(el);
      last.text += s;
    } else list.push({ name: null, text: s, els: [el] });
  };
  let depth = 0;
  let code = "";
  let field: Element[] = [];
  for (const c of Array.from(p.children)) {
    if (is(c, "pPr") || is(c, "proofErr")) continue;
    const chars = is(c, "r") ? Array.from(c.children).filter((k) => is(k, "fldChar")) : [];
    if (depth || chars.length) {
      field.push(c);
      code += Array.from(c.getElementsByTagNameNS(W, "instrText"), (t) => t.textContent ?? "").join("");
      for (const k of chars) depth += val(k, "fldCharType") === "begin" ? 1 : val(k, "fldCharType") === "end" ? -1 : 0;
      if (depth <= 0) {
        list.push({ name: fieldName(code), text: "", els: field });
        depth = 0;
        code = "";
        field = [];
      }
    } else if (is(c, "fldSimple")) list.push({ name: fieldName(val(c, "instr") ?? ""), text: "", els: [c] });
    else if (is(c, "r")) {
      const rPr = Array.from(c.children).find((k) => is(k, "rPr"));
      for (const k of Array.from(c.children)) {
        if (is(k, "rPr") || is(k, "lastRenderedPageBreak")) continue;
        const one = c.cloneNode(false) as Element;
        if (rPr) one.appendChild(rPr.cloneNode(true));
        one.appendChild(k.cloneNode(true));
        if (is(k, "t")) text(one, k.textContent ?? "");
        else if (is(k, "tab") || is(k, "ptab")) list.push({ name: "tab", text: "", els: [one] });
        else list.push({ name: k.getElementsByTagNameNS("*", "blip").length || is(k, "drawing") || is(k, "pict") ? "picture" : k.localName === "AlternateContent" ? "picture" : "field", text: "", els: [one] });
      }
    } else if (/^(bookmark|comment|perm)/.test(c.localName)) hidden.push(c);
    else {
      const inner = Array.from(c.getElementsByTagNameNS(W, "instrText"), (t) => t.textContent ?? "").join("");
      list.push({ name: inner ? fieldName(inner) : "field", text: "", els: [c] });
    }
  }
  if (field.length) list.push({ name: "field", text: "", els: field });
  return { list, hidden };
}

export const lineText = (p: Element) => pieces(p).list.map((x) => (x.name ? `{${x.name}}` : x.text)).join("");

const el = (doc: Document, name: string, attrs: Record<string, string> = {}, ...kids: (Node | null)[]) => {
  const e = doc.createElementNS(W, `w:${name}`);
  for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, `w:${k}`, v);
  for (const k of kids) if (k) e.appendChild(k);
  return e;
};
export function textRun(doc: Document, text: string, rPr: Element | null): Element {
  const t = el(doc, "t");
  t.setAttributeNS(XML_NS, "xml:space", "preserve");
  t.textContent = text;
  return el(doc, "r", {}, rPr ? rPr.cloneNode(true) : null, t);
}

/** Puts a changed line back into its paragraph. */
export function setLine(p: Element, line: string) {
  const doc = p.ownerDocument;
  const { list, hidden } = pieces(p);
  const props = Array.from(p.children).find((c) => is(c, "pPr")) ?? null;
  const styleOf = (x: Piece | undefined) => (x ? (Array.from(x.els[0]!.children).find((k) => is(k, "rPr")) ?? null) : null);
  const plain = list.find((x) => x.name === null) ?? list.find((x) => x.name === "tab" || x.name === "page");
  const left = [...list];
  const out: Element[] = [];
  let style = styleOf(plain);
  for (const [i, part] of line.split(TOKEN).entries()) {
    if (!part) continue;
    const at = left.findIndex((x) => (i % 2 ? x.name === part : x.name === null && x.text === part));
    if (at >= 0) {
      const [x] = left.splice(at, 1);
      out.push(...x!.els);
      if (!x!.name) style = styleOf(x);
    } else if (i % 2 === 0) {
      // Changed words take the look of the words that were in that place.
      const near = left.find((x) => x.name === null);
      if (near) {
        left.splice(left.indexOf(near), 1);
        style = styleOf(near);
      }
      out.push(textRun(doc, part, style));
    } else if (part === "tab") out.push(el(doc, "r", {}, style ? style.cloneNode(true) : null, el(doc, "tab")));
    else if (part !== "picture" && part !== "field") out.push(el(doc, "fldSimple", { instr: { page: " PAGE ", pages: " NUMPAGES ", date: " DATE " }[part]! }, textRun(doc, part === "date" ? new Date().toLocaleDateString() : "1", style)));
  }
  while (p.firstChild) p.firstChild.remove();
  if (props) p.appendChild(props);
  for (const e of [...out, ...hidden]) p.appendChild(e);
}

/* ---------- Footnotes and endnotes ---------- */

/** id → text ("f2" for footnote 2, "e2" for endnote 2). */
export function readNotes(doc: Document, prefix: "f" | "e"): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of Array.from(doc.documentElement.children)) {
    if (!is(n, "footnote") && !is(n, "endnote")) continue;
    if (val(n, "type") && val(n, "type") !== "normal") continue;
    out.set(`${prefix}${val(n, "id") ?? ""}`, partParagraphs(n).map(noteLine).join("\n"));
  }
  return out;
}
const noteLine = (p: Element) => Array.from(p.getElementsByTagNameNS(W, "t"), (t) => t.textContent ?? "").join("").trim();

export function setNote(note: Element, text: string) {
  const doc = note.ownerDocument;
  const ps = partParagraphs(note);
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    let p = ps[i];
    if (p && noteLine(p) === line.trim()) continue;
    if (!p) {
      const before = ps[i - 1];
      p = el(doc, "p", {}, before ? (Array.from(before.children).find((c) => is(c, "pPr"))?.cloneNode(true) ?? null) : null);
      note.appendChild(p);
      ps.push(p);
    }
    let style: Element | null = null;
    for (const c of Array.from(p.children)) {
      if (!c.getElementsByTagNameNS(W, "t").length) continue;
      style ??= is(c, "r") ? (Array.from(c.children).find((k) => is(k, "rPr")) ?? null) : null;
      c.remove();
    }
    p.appendChild(textRun(doc, `${i === 0 ? " " : ""}${line.trim()}`, style));
  }
  for (const p of ps.slice(lines.length)) p.remove();
}

export function newNote(doc: Document, id: number, text: string, style: string | null): Element {
  const mark = el(doc, "r", {}, el(doc, "rPr", {}, el(doc, "vertAlign", { val: "superscript" })), el(doc, "footnoteRef"));
  const note = el(doc, "footnote", { id: String(id) }, el(doc, "p", {}, style ? el(doc, "pPr", {}, el(doc, "pStyle", { val: style })) : null, mark));
  const lines = text.split("\n");
  note.firstElementChild!.appendChild(textRun(doc, ` ${lines[0]!.trim()}`, null));
  for (const l of lines.slice(1)) note.appendChild(el(doc, "p", {}, style ? el(doc, "pPr", {}, el(doc, "pStyle", { val: style })) : null, textRun(doc, l.trim(), null)));
  return note;
}

/** What Word expects in a footnotes part before any note: the line above the notes. */
export const EMPTY_NOTES = `<w:footnotes xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote></w:footnotes>`;
