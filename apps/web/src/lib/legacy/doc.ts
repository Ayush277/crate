/**
 * A Word 97–2003 document (.doc) as the simple HTML Crate's documents are made from. Reads the text,
 * headings, lists, tables, links, inline pictures and character formatting straight from the binary
 * file ([MS-DOC]); nothing in it runs.
 */
import * as XLSX from "xlsx";
import type { WordImport } from "@/lib/docs/word";

interface CfbApi {
  read: (b: Uint8Array, o: { type: "array" }) => unknown;
  find: (c: unknown, path: string) => { content: ArrayLike<number> } | null;
}
const CFB = (XLSX as unknown as { CFB: CfbApi }).CFB;

export function openOle(bytes: Uint8Array): (name: string) => Uint8Array | null {
  const box = CFB.read(bytes, { type: "array" });
  return (name) => {
    const e = CFB.find(box, `/${name}`);
    return e?.content ? Uint8Array.from(e.content) : null;
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cp1252 = new TextDecoder("windows-1252");
const utf16 = new TextDecoder("utf-16le");
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Walks a list of formatting instructions, giving each one's code and the bytes that follow it. */
function sprms(b: Uint8Array, see: (op: number, at: number, v: DataView) => void) {
  const v = view(b);
  let i = 0;
  while (i + 2 <= b.length) {
    const op = v.getUint16(i, true);
    i += 2;
    const kind = op >> 13;
    let size = [1, 1, 2, 4, 2, 2, -1, 3][kind]!;
    if (size < 0) {
      if (i >= b.length) return;
      if (op === 0xd608) size = i + 2 <= b.length ? v.getUint16(i, true) + 1 : 0;
      else if (op === 0xc615 && b[i] === 255) return;
      else size = b[i]! + 1;
    }
    if (i + size > b.length) return;
    see(op, i, v);
    i += size;
  }
}

interface CharLook {
  bold: boolean;
  italic: boolean;
  under: boolean;
  strike: boolean;
  hidden: boolean;
  raise: 0 | 1 | 2;
  size: number;
  color: string | null;
  picture: number | null;
}
interface ParaLook {
  istd: number;
  inTable: boolean;
  rowEnd: boolean;
  align: number;
  level: number;
  list: number;
  outline: number;
}
const PLAIN: CharLook = { bold: false, italic: false, under: false, strike: false, hidden: false, raise: 0, size: 0, color: null, picture: null };
const ICO = ["", "#000000", "#0000ff", "#00ffff", "#00ff00", "#ff00ff", "#ff0000", "#ffff00", "#ffffff", "#000080", "#008080", "#008000", "#800080", "#800000", "#808000", "#808080", "#c0c0c0"];
const hex = (n: number) => n.toString(16).padStart(2, "0");

function charLook(b: Uint8Array): CharLook {
  const l = { ...PLAIN };
  sprms(b, (op, i, v) => {
    const on = b[i] === 1 || b[i] === 129;
    if (op === 0x0835) l.bold = on;
    else if (op === 0x0836) l.italic = on;
    else if (op === 0x0837) l.strike = on;
    else if (op === 0x083c) l.hidden = on;
    else if (op === 0x2a3e) l.under = b[i] !== 0;
    else if (op === 0x2a48) l.raise = (b[i]! <= 2 ? b[i] : 0) as 0 | 1 | 2;
    else if (op === 0x4a43) l.size = v.getUint16(i, true) / 2;
    else if (op === 0x2a42) l.color = ICO[b[i]!] || null;
    else if (op === 0x6870) l.color = b[i + 3] === 0xff ? null : `#${hex(b[i]!)}${hex(b[i + 1]!)}${hex(b[i + 2]!)}`;
    else if (op === 0x6a03) l.picture = v.getUint32(i, true);
  });
  return l;
}

/** Properties stored per run of file positions, in 512-byte pages listed by a table. */
function runs<T>(doc: Uint8Array, table: Uint8Array, at: number, len: number, read: (page: Uint8Array, k: number, count: number) => T): { from: number; to: number; look: T }[] {
  const out: { from: number; to: number; look: T }[] = [];
  const n = Math.floor((len - 4) / 8);
  const t = view(table);
  const d = view(doc);
  for (let i = 0; i < n; i++) {
    const p = (t.getUint32(at + (n + 1) * 4 + i * 4, true) & 0x3fffff) * 512;
    if (p + 512 > doc.length) continue;
    const page = doc.subarray(p, p + 512);
    const count = page[511]!;
    if ((count + 1) * 4 > 511) continue;
    for (let k = 0; k < count; k++) out.push({ from: d.getUint32(p + k * 4, true), to: d.getUint32(p + k * 4 + 4, true), look: read(page, k, count) });
  }
  return out.sort((a, b) => a.from - b.from);
}

function finder<T>(list: { from: number; to: number; look: T }[], none: T): (at: number) => { look: T; to: number } {
  let last = 0;
  return (at) => {
    const hit = (i: number) => list[i] && list[i]!.from <= at && at < list[i]!.to;
    if (!hit(last)) {
      let lo = 0;
      let hi = list.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (list[mid]!.from <= at) lo = mid;
        else hi = mid - 1;
      }
      last = lo;
    }
    return hit(last) ? list[last]! : { look: none, to: list[last + 1] && list[last + 1]!.from > at ? list[last + 1]!.from : Infinity };
  };
}

/** Whether each list level counts or shows bullets, by the list's number in the file. */
function listKinds(table: Uint8Array, lst: [number, number], lfo: [number, number]): (list: number, level: number) => "ul" | "ol" {
  const kinds = new Map<number, boolean[]>();
  const order: number[] = [];
  try {
    const t = view(table);
    if (lst[1]) {
      const n = t.getUint16(lst[0], true);
      let p = lst[0] + 2 + n * 28;
      for (let i = 0; i < n; i++) {
        const at = lst[0] + 2 + i * 28;
        const levels = table[at + 26]! & 1 ? 1 : 9;
        const bullets: boolean[] = [];
        for (let k = 0; k < levels; k++) {
          bullets.push(table[p + 4] === 23);
          p += 28 + table[p + 24]! + table[p + 25]!;
          p += 2 + t.getUint16(p, true) * 2;
        }
        kinds.set(t.getInt32(at, true), bullets);
      }
    }
    if (lfo[1]) for (let i = 0, n = t.getUint32(lfo[0], true); i < n && i < 5000; i++) order.push(t.getInt32(lfo[0] + 4 + i * 16, true));
  } catch {
    // A damaged list table: the items still show, with bullets.
  }
  return (list, level) => {
    const b = kinds.get(order[list - 1] ?? NaN);
    return b && !(b[level] ?? b[0]) ? "ol" : "ul";
  };
}

/** The headings each style stands for, following "based on". */
function styleLevels(table: Uint8Array, at: number, len: number): number[] {
  const out: number[] = [];
  const base: number[] = [];
  try {
    const t = view(table);
    let p = at + 2 + t.getUint16(at, true);
    for (let i = 0; p + 2 <= at + len && i < 4096; i++) {
      const size = t.getUint16(p, true);
      p += 2;
      if (size >= 4) {
        const sti = t.getUint16(p, true) & 0xfff;
        out[i] = sti >= 1 && sti <= 9 ? sti : sti === 62 ? 1 : 0;
        base[i] = t.getUint16(p + 2, true) >> 4;
      }
      p += size + (size & 1);
    }
  } catch {
    // Without styles the text still reads; it just has no headings.
  }
  return out.map((l, i) => {
    let k = i;
    for (let n = 0; !l && n < 10 && base[k] !== undefined && base[k] !== 0xfff; n++) {
      k = base[k]!;
      if (out[k]) return out[k]!;
    }
    return l;
  });
}

function pictureHtml(data: Uint8Array | null, at: number): string | null {
  if (!data || at + 68 > data.length) return null;
  const part = data.subarray(at, Math.min(data.length, at + view(data).getUint32(at, true)));
  for (let i = 44; i + 8 < part.length; i++) {
    const png = part[i] === 0x89 && part[i + 1] === 0x50 && part[i + 2] === 0x4e && part[i + 3] === 0x47;
    if (!png && !(part[i] === 0xff && part[i + 1] === 0xd8 && part[i + 2] === 0xff)) continue;
    let s = "";
    for (let k = i; k < part.length; k += 0x8000) s += String.fromCharCode(...part.subarray(k, k + 0x8000));
    return `<img src="data:image/${png ? "png" : "jpeg"};base64,${btoa(s)}" alt="">`;
  }
  return null;
}

export function readDoc(bytes: Uint8Array): WordImport {
  const stream = openOle(bytes);
  const doc = stream("WordDocument");
  if (!doc || doc.length < 0x200) throw new Error("There is no Word text in this file.");
  const d = view(doc);
  if (d.getUint16(0, true) !== 0xa5ec) throw new Error("It was made by a version of Word older than Word 97, which Crate can't read.");
  const flags = d.getUint16(10, true);
  if (flags & 0x0100) throw new Error("It is protected with a password. Remove the password in Word first.");
  if (d.getUint16(2, true) < 0xc1) throw new Error("It was made by a version of Word older than Word 97, which Crate can't read.");
  const table = stream(flags & 0x0200 ? "1Table" : "0Table");
  if (!table) throw new Error("Part of the file is missing.");
  const data = stream("Data");
  const pair = (i: number): [number, number] => [d.getUint32(0x9a + i * 8, true), d.getUint32(0x9e + i * 8, true)];
  const t = view(table);

  // The pieces the text is stored in, in reading order.
  const pieces: { cp: number; end: number; at: number; wide: boolean }[] = [];
  const [clx, clxLen] = pair(33);
  for (let p = clx; p < clx + clxLen; ) {
    if (table[p] === 1) p += 3 + t.getUint16(p + 1, true);
    else if (table[p] === 2) {
      const n = (t.getUint32(p + 1, true) - 4) / 12;
      const cps = p + 5;
      for (let i = 0; i < n; i++) {
        const fc = t.getUint32(cps + (n + 1) * 4 + i * 8 + 2, true);
        const narrow = (fc & 0x40000000) !== 0;
        pieces.push({ cp: t.getUint32(cps + i * 4, true), end: t.getUint32(cps + i * 4 + 4, true), at: narrow ? (fc & 0x3fffffff) >>> 1 : fc, wide: !narrow });
      }
      break;
    } else break;
  }
  if (!pieces.length) throw new Error("Its text couldn't be found.");

  const chars = finder(runs(doc, table, ...pair(12), (page, k, count) => {
    const at = page[(count + 1) * 4 + k]! * 2;
    return at ? charLook(page.subarray(at + 1, at + 1 + page[at]!)) : PLAIN;
  }), PLAIN);
  const plain: ParaLook = { istd: 0, inTable: false, rowEnd: false, align: 0, level: 0, list: 0, outline: 9 };
  const paras = finder(runs(doc, table, ...pair(13), (page, k, count) => {
    const at = page[(count + 1) * 4 + k * 13]! * 2;
    if (!at) return plain;
    const long = page[at] === 0;
    const from = at + (long ? 2 : 1);
    const size = long ? page[at + 1]! * 2 : page[at]! * 2 - 1;
    if (size < 2 || from + size > 511) return plain;
    const p = { ...plain, istd: page[from]! | (page[from + 1]! << 8) };
    sprms(page.subarray(from + 2, from + size), (op, i, v) => {
      const b = v.getUint8(i);
      if (op === 0x2416) p.inTable = b === 1;
      else if (op === 0x2417) p.rowEnd = b === 1;
      else if (op === 0x2403 || op === 0x2461) p.align = b;
      else if (op === 0x260a) p.level = b;
      else if (op === 0x460b) p.list = v.getInt16(i, true);
      else if (op === 0x2640) p.outline = b;
    });
    return p;
  }), plain);

  const levels = styleLevels(table, ...pair(1));
  const kind = listKinds(table, pair(73), pair(74));
  const total = d.getUint32(0x4c, true);
  const lost = new Map<string, number>();
  const missing = (what: string) => lost.set(what, (lost.get(what) ?? 0) + 1);

  let html = "";
  let line = "";
  let pictures: string[] = [];
  let cells: string[] = [];
  let cell = "";
  let rows: string[][] = [];
  const open: ("ul" | "ol")[] = [];
  const fields: { code: string; shown: boolean; link: boolean }[] = [];

  const closeLists = (to = 0) => {
    while (open.length > to) html += `</li></${open.pop()}>`;
  };
  const closeTable = () => {
    if (!rows.length && !cells.length) return;
    if (cells.length) rows.push(cells);
    const width = Math.max(...rows.map((r) => r.length));
    html += `<table><tbody>${rows.map((r) => `<tr>${Array.from({ length: width }, (_, i) => `<td>${r[i] || "<p></p>"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    rows = [];
    cells = [];
    cell = "";
  };
  const endField = () => {
    const f = fields.pop();
    if (f?.link) line += "</a>";
  };
  const wrap = (text: string, l: CharLook, heading: boolean) => {
    let out = esc(text);
    const css = [l.color && l.color !== "#000000" ? `color:${l.color}` : "", l.size && !heading && l.size !== 12 ? `font-size:${l.size}pt` : ""].filter(Boolean).join(";");
    if (css) out = `<span style="${css}">${out}</span>`;
    if (l.raise) out = l.raise === 1 ? `<sup>${out}</sup>` : `<sub>${out}</sub>`;
    if (l.strike) out = `<s>${out}</s>`;
    if (l.under && !fields.some((f) => f.link)) out = `<u>${out}</u>`;
    if (l.italic) out = `<em>${out}</em>`;
    if (l.bold && !heading) out = `<strong>${out}</strong>`;
    return out;
  };
  const headingOf = (p: ParaLook) => levels[p.istd] || (p.istd >= 1 && p.istd <= 9 ? p.istd : p.outline < 9 ? p.outline + 1 : 0);
  /** Ends a paragraph: into the table cell being filled, a list, or the page. */
  const endPara = (p: ParaLook) => {
    const align = ["", "center", "right", "justify"][p.align];
    const style = align ? ` style="text-align:${align}"` : "";
    const pics = pictures.join("");
    pictures = [];
    const h = headingOf(p);
    const text = line;
    line = "";
    if (p.inTable) {
      cell += `<p${style}>${text}</p>${pics}`;
      return;
    }
    closeTable();
    if (p.list > 0 && !h && text.trim()) {
      const depth = Math.min(p.level, 8) + 1;
      const tag = kind(p.list, p.level);
      closeLists(depth);
      if (open.length === depth && open[depth - 1] !== tag) closeLists(depth - 1);
      if (open.length === depth) html += "</li><li>";
      while (open.length < depth) {
        const next = open.length === depth - 1 ? tag : "ul";
        html += `<${next}><li>`;
        open.push(next);
      }
      html += `<p>${text}</p>`;
      if (pics) {
        closeLists();
        html += pics;
      }
      return;
    }
    closeLists();
    if (h) html += `<h${Math.min(h, 6)}${style}>${text}</h${Math.min(h, 6)}>`;
    else if (text || !pics) html += `<p${style}>${text}</p>`;
    html += pics;
  };

  for (const piece of pieces) {
    if (piece.cp >= total) break;
    const count = Math.min(piece.end, total) - piece.cp;
    const step = piece.wide ? 2 : 1;
    if (piece.at + count * step > doc.length) throw new Error("The file is cut short.");
    const text = (piece.wide ? utf16 : cp1252).decode(doc.subarray(piece.at, piece.at + count * step));
    for (let i = 0; i < text.length; ) {
      const at = piece.at + i * step;
      const run = chars(at);
      const code = text.charCodeAt(i);
      if (code >= 32 || code === 9) {
        // Letters that share a look go in together.
        let j = i + 1;
        const stop = Math.min(text.length, i + Math.ceil((run.to - at) / step));
        while (j < stop && (text.charCodeAt(j) >= 32 || text.charCodeAt(j) === 9)) j++;
        const f = fields.at(-1);
        const word = text.slice(i, j);
        if (f && !f.shown) f.code += word;
        else if (!run.look.hidden) line += wrap(word.replace(/\t/g, "\u2003"), run.look, headingOf(paras(at).look) > 0);
        i = j;
        continue;
      }
      i++;
      if (code === 13 || code === 12) {
        endPara(paras(at).look);
        if (code === 12 && !rows.length) html += open.length ? "" : '<div data-page-break="true" class="crate-page-break"></div>';
      } else if (code === 7) {
        const p = paras(at).look;
        if (p.rowEnd) {
          rows.push(cells);
          cells = [];
          cell = "";
          line = "";
        } else {
          closeLists();
          endPara({ ...p, inTable: true });
          cells.push(cell);
          cell = "";
        }
      } else if (code === 0x13) fields.push({ code: "", shown: false, link: false });
      else if (code === 0x14) {
        const f = fields.at(-1);
        if (f) {
          f.shown = true;
          const url = /HYPERLINK\s+(?:\\\w\s+)*"([^"]+)"/i.exec(f.code)?.[1];
          if (url && /^(https?:|mailto:)/i.test(url)) {
            f.link = true;
            line += `<a href="${esc(url)}">`;
          }
        }
      } else if (code === 0x15) endField();
      else if (code === 11) line += "<br>";
      else if (code === 0x1e) line += "\u2011";
      else if (code === 1) {
        const pic = run.look.picture === null ? null : pictureHtml(data, run.look.picture);
        if (pic) pictures.push(pic);
        else missing("pictures in an old drawing format");
      } else if (code === 8) missing("drawn shapes and floating pictures");
      else if (code === 2) missing("footnote marks");
      else if (code === 5) missing("comments");
    }
  }
  if (line || pictures.length) endPara(plain);
  closeTable();
  closeLists();
  if (d.getUint32(0x54, true) > 0) missing("headers and footers");
  return { html, notKept: [...lost.keys()], warnings: [], page: null };
}
