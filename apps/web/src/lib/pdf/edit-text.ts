/**
 * Changes words that are already in a PDF. The old words are taken out of the page's drawing
 * instructions and the new ones put in the same place, so position, colour and size carry over.
 * The letters come from one of the PDF's built-in fonts, since a PDF usually holds only the letters
 * it uses. Text inside pictures, turned text and text in nested drawings is left alone.
 */
import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFRawStream, PDFStream, StandardFonts, type PDFDocument, type PDFFont, type PDFPage } from "@cantoo/pdf-lib";
import { canWrite } from "./stamp";
import { PdfToolError } from "./tools";

type M = readonly [number, number, number, number, number, number];
interface Show {
  start: number;
  end: number;
  op: string;
  args: string[];
}
interface Group {
  shows: Show[];
  x: number;
  y: number;
  size: number;
  font: string;
  rawSize: string;
  tc: string;
  tw: string;
  level: boolean;
}
export interface PdfWord {
  str: string;
  x: number;
  y: number;
  width: number;
  size: number;
}
export interface PdfLine {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  /** Which stretches of the page's text this line is made of. */
  groups: number[];
}

const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const ONE: M = [1, 0, 0, 1, 0, 0];
const SPACE = /[\0\t\n\f\r ]/;
const BREAK = /[\0\t\n\f\r ()<>[\]{}/%]/;

/** Splits drawing instructions into operators with their operands, as written. */
export function* operators(s: string): Generator<Show> {
  let i = 0;
  let args: string[] = [];
  let start = -1;
  const string = () => {
    let depth = 0;
    do {
      if (s[i] === "\\") i++;
      else if (s[i] === "(") depth++;
      else if (s[i] === ")") depth--;
      i++;
    } while (depth && i < s.length);
  };
  const skipValue = () => {
    if (s[i] === "(") string();
    else if (s.startsWith("<<", i)) {
      i += 2;
      while (i < s.length && !s.startsWith(">>", i)) {
        if (SPACE.test(s[i]!)) i++;
        else skipValue();
      }
      i += 2;
    } else if (s[i] === "<") {
      while (i < s.length && s[i] !== ">") i++;
      i++;
    } else if (s[i] === "[") {
      i++;
      while (i < s.length && s[i] !== "]") {
        if (SPACE.test(s[i]!)) i++;
        else skipValue();
      }
      i++;
    } else {
      i++;
      while (i < s.length && !BREAK.test(s[i]!)) i++;
    }
  };
  while (i < s.length) {
    if (SPACE.test(s[i]!)) {
      i++;
      continue;
    }
    if (s[i] === "%") {
      while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++;
      continue;
    }
    const at = i;
    if (start < 0) start = at;
    skipValue();
    const word = s.slice(at, i);
    if (/^[A-Za-z'"]/.test(word) && !/^(true|false|null)$/.test(word)) {
      if (word === "BI") {
        // A picture written straight into the page: skip its bytes.
        const end = /[\s]EI(?=[\s]|$)/g;
        end.lastIndex = Math.max(i, s.indexOf("ID", i));
        const m = end.exec(s);
        i = m ? m.index + m[0].length : s.length;
      }
      yield { start, end: i, op: word, args };
      args = [];
      start = -1;
    } else args.push(word);
  }
}

function readGroups(s: string): Group[] {
  const out: Group[] = [];
  let g = { ctm: ONE, font: "", rawSize: "0", tc: "0", tw: "0", tl: 0, rise: 0 };
  const stack: (typeof g)[] = [];
  let tm = ONE;
  let line = ONE;
  let open: Group | null = null;
  const move = (x: number, y: number) => {
    line = mul([1, 0, 0, 1, x, y], line);
    tm = line;
    open = null;
  };
  for (const o of operators(s)) {
    const n = (i: number) => Number(o.args[i]) || 0;
    switch (o.op) {
      case "q":
        stack.push({ ...g });
        break;
      case "Q":
        g = stack.pop() ?? g;
        break;
      case "cm":
        g.ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], g.ctm);
        break;
      case "BT":
        tm = line = ONE;
        open = null;
        break;
      case "Tf":
        g.font = (o.args[0] ?? "").slice(1);
        g.rawSize = o.args[1] ?? "0";
        break;
      case "Tc":
        g.tc = o.args[0] ?? "0";
        break;
      case "Tw":
        g.tw = o.args[0] ?? "0";
        break;
      case "TL":
        g.tl = n(0);
        break;
      case "Ts":
        g.rise = n(0);
        break;
      case "Td":
        move(n(0), n(1));
        break;
      case "TD":
        g.tl = -n(1);
        move(n(0), n(1));
        break;
      case "Tm":
        tm = line = [n(0), n(1), n(2), n(3), n(4), n(5)];
        open = null;
        break;
      case "T*":
        move(0, -g.tl);
        break;
      case "'":
      case '"':
        if (o.op === '"') {
          g.tw = o.args[0] ?? "0";
          g.tc = o.args[1] ?? "0";
        }
        move(0, -g.tl);
      // falls through
      case "Tj":
      case "TJ": {
        if (!open) {
          const m = mul([1, 0, 0, 1, 0, g.rise], mul(tm, g.ctm));
          open = { shows: [], x: m[4], y: m[5], size: Math.abs(Number(g.rawSize)) * Math.hypot(m[2], m[3]), font: g.font, rawSize: g.rawSize, tc: g.tc, tw: g.tw, level: Math.abs(m[1]) < 1e-3 * Math.abs(m[0]) && m[0] > 0 };
          out.push(open);
        }
        open.shows.push(o);
      }
    }
  }
  return out;
}

function contentOf(doc: PDFDocument, page: PDFPage): string {
  const c = page.node.Contents();
  const parts: PDFStream[] = c instanceof PDFArray ? c.asArray().map((_, i) => c.lookup(i, PDFStream)) : c ? [c] : [];
  return parts
    .map((p) => {
      if (!(p instanceof PDFRawStream)) throw new PdfToolError("This page is written in a way Crate can't edit.");
      const bytes = decodePDFRawStream(p).decode();
      let s = "";
      for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return s;
    })
    .join("\n");
}

/** The lines on a page that can be changed. `words` is what PDF.js reads there, in the PDF's coordinates. */
export function linesOf(doc: PDFDocument, index: number, words: PdfWord[]): PdfLine[] {
  const groups = readGroups(contentOf(doc, doc.getPage(index)));
  const mine = new Map<number, PdfWord[]>();
  for (const w of words) {
    if (!w.str) continue;
    let best = -1;
    groups.forEach((g, i) => {
      if (g.level && Math.abs(g.y - w.y) <= Math.max(0.8, w.size * 0.12) && g.x <= w.x + 1 && Math.abs(g.size - w.size) <= w.size * 0.15 && (best < 0 || g.x >= groups[best]!.x)) best = i;
    });
    if (best >= 0) mine.set(best, [...(mine.get(best) ?? []), w]);
  }
  const bits = [...mine].map(([i, ws]) => {
    ws.sort((a, b) => a.x - b.x);
    return { i, g: groups[i]!, ws, end: Math.max(...ws.map((w) => w.x + w.width)) };
  });
  bits.sort((a, b) => (Math.abs(a.g.y - b.g.y) > 0.8 ? b.g.y - a.g.y : a.g.x - b.g.x));
  const lines: (PdfLine & { end: number })[] = [];
  for (const b of bits) {
    const text = b.ws.map((w) => w.str).join("");
    const last = lines.at(-1);
    const gap = last ? b.g.x - last.end : Infinity;
    if (last && Math.abs(last.y - b.g.y) <= 0.8 && gap < b.g.size * 1.2 && gap > -b.g.size) {
      last.text += (gap > b.g.size * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(text) ? " " : "") + text;
      last.groups.push(b.i);
      last.end = Math.max(last.end, b.end);
      last.width = last.end - last.x;
    } else lines.push({ text, x: b.g.x, y: b.g.y, width: b.end - b.g.x, size: b.g.size, groups: [b.i], end: b.end });
  }
  return lines.filter((l) => l.text.trim()).map(({ end: _, ...l }) => l);
}

/** The built-in font closest to the one a line uses. */
function closest(page: PDFPage, name: string): StandardFonts {
  const fonts = page.node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict);
  const base = fonts?.lookupMaybe(PDFName.of(name), PDFDict)?.lookupMaybe(PDFName.of("BaseFont"), PDFName)?.decodeText() ?? "";
  const bold = /bold|black|heavy|demi/i.test(base);
  const slant = /ital|obli/i.test(base);
  const kind = /cour|mono|consol|menlo/i.test(base) ? "Courier" : /times|roman|serif|georgia|garamond|cambria|palatino|minion|cmr|book/i.test(base) && !/sans/i.test(base) ? "TimesRoman" : "Helvetica";
  const style = `${bold ? "Bold" : ""}${slant ? (kind === "TimesRoman" ? "Italic" : "Oblique") : ""}`;
  return StandardFonts[(kind === "TimesRoman" && style ? `TimesRoman${style}` : `${kind}${style}`) as keyof typeof StandardFonts];
}

/** Writes new words over whole lines. An empty string takes the line away. */
export async function changeLines(doc: PDFDocument, index: number, changes: { line: PdfLine; text: string }[]): Promise<void> {
  const page = doc.getPage(index);
  const source = contentOf(doc, page);
  const groups = readGroups(source);
  const swaps: { start: number; end: number; with: string }[] = [];
  const fonts = new Map<string, { font: PDFFont; key: string }>();
  for (const { line, text } of changes) {
    for (const [n, i] of line.groups.entries()) {
      const g = groups[i];
      if (!g) continue;
      for (const [k, s] of g.shows.entries()) {
        // These two also move to the next line and set spacing, which what follows relies on.
        let code = s.op === "'" ? "T* " : s.op === '"' ? `${s.args[0]} Tw ${s.args[1]} Tc T* ` : "";
        if (n === 0 && k === 0 && text) {
          const name = closest(page, g.font);
          let f = fonts.get(name);
          if (!f) {
            const font = await doc.embedFont(name);
            fonts.set(name, (f = { font, key: page.node.newFontDictionary("Crate", font.ref).toString() }));
          }
          if (!canWrite(f.font, text)) {
            const set = new Set(f.font.getCharacterSet());
            throw new PdfToolError(`Crate can't write ${[...new Set([...text].filter((c) => !set.has(c.codePointAt(0)!)))].slice(0, 5).join(" ")} into a PDF's text yet. English and most European letters work.`);
          }
          code += `0 Tc 0 Tw ${f.key} ${g.rawSize} Tf ${f.font.encodeText(text).toString()} Tj ${PDFName.of(g.font).toString()} ${g.rawSize} Tf ${g.tc} Tc ${g.tw} Tw`;
        }
        swaps.push({ start: s.start, end: s.end, with: code });
      }
    }
  }
  swaps.sort((a, b) => b.start - a.start);
  let out = source;
  for (const s of swaps) out = `${out.slice(0, s.start)} ${s.with} ${out.slice(s.end)}`;
  const bytes = Uint8Array.from(out, (c) => c.charCodeAt(0));
  page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(bytes)));
}
