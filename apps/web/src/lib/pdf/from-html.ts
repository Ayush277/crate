/**
 * Makes a real PDF (words you can select and search) from HTML Crate made itself. The browser lays
 * the page out in a hidden frame, then every word, line, box and picture is drawn into the PDF where
 * it landed. Letters the PDF's built-in fonts don't have, such as Hindi, are drawn as pictures.
 */
import { clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb, StandardFonts, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from "@cantoo/pdf-lib";
import { pictureOf } from "./stamp";

export interface Paper {
  /** CSS pixels. */
  width: number;
  height: number;
  margin: number;
  header?: string;
  footer?: string;
  numbers?: boolean;
}
export const A4: Paper = { width: 794, height: 1123, margin: 96 };
export const mm = (n: number) => (n * 96) / 25.4;

const PT = 0.75;
const MAX_PAGES = 1000;
const FACES = { serif: "'Times New Roman',Times,serif", sans: "Helvetica,Arial,sans-serif", mono: "'Courier New',Courier,monospace" };
const CSS = `*{box-sizing:border-box}html,body{margin:0;background:#fff}body{font:16px/1.5 ${FACES.serif};color:#111;overflow-wrap:anywhere}body.sheet{font:12px/1.35 ${FACES.sans}}main>*:first-child{margin-top:0}
h1{font-size:29px;line-height:1.25}h2{font-size:23px;line-height:1.3}h3{font-size:19px}img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left}td p,th p{margin:0}
.sheet table{width:auto}.sheet td,.sheet th{border-color:#bbb;padding:2px 6px;white-space:nowrap}.sheet td.n{text-align:right}.sheet h1{font-size:17px;margin:0 0 8px}
blockquote{border-left:3px solid #bbb;margin-left:0;padding-left:12px;color:#444}pre{background:#f3f1ec;padding:8px;white-space:pre-wrap;font:13px/1.45 ${FACES.mono}}code{font-family:${FACES.mono}}
ul[data-type=taskList],ul.contains-task-list{list-style:none;padding-left:4px}ul[data-type=taskList] li{display:flex;gap:6px}ul[data-type=taskList] p{margin:0}.crate-page-break{height:0;overflow:hidden}`;

interface Word {
  text: string;
  x: number;
  top: number;
  bottom: number;
  width: number;
  size: number;
  face: keyof typeof FACES;
  bold: boolean;
  slant: boolean;
  color: [number, number, number, number];
  lines: { under: boolean; through: boolean };
}
interface Area {
  x: number;
  top: number;
  w: number;
  h: number;
  color: [number, number, number, number];
}
interface Picture {
  x: number;
  top: number;
  w: number;
  h: number;
  img: HTMLImageElement;
}

function rgba(css: string): [number, number, number, number] {
  const m = css.match(/[\d.]+/g)?.map(Number) ?? [];
  return css.startsWith("rgb") ? [m[0]! / 255, m[1]! / 255, m[2]! / 255, m[3] ?? 1] : [0, 0, 0, css === "transparent" ? 0 : 1];
}
const faceOf = (family: string): keyof typeof FACES => (/mono|courier|menlo|consol/i.test(family) ? "mono" : /sans|arial|helvet|system-ui|calibri|verdana|segoe|roboto|inter|tahoma|trebuchet|aptos|open/i.test(family) ? "sans" : "serif");

function collect(root: HTMLElement) {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  const words: Word[] = [];
  const areas: Area[] = [];
  const pictures: Picture[] = [];
  const breaks: number[] = [];
  const keep: [number, number][] = [];
  const area = (x: number, top: number, w: number, h: number, css: string) => {
    const color = rgba(css);
    if (color[3] > 0 && w > 0 && h > 0) areas.push({ x, top, w, h, color });
  };
  const text = (node: Text, el: Element) => {
    const s = win.getComputedStyle(el);
    if (s.visibility === "hidden") return;
    const under = !!el.closest("u,a") || s.textDecorationLine.includes("underline");
    const base = { size: parseFloat(s.fontSize), face: faceOf(s.fontFamily), bold: Number(s.fontWeight) >= 600, slant: s.fontStyle !== "normal", color: rgba(s.color), lines: { under, through: !!el.closest("s,del,strike") } };
    const range = doc.createRange();
    for (const m of (node.nodeValue ?? "").matchAll(/\S+/g)) {
      // A long word can itself wrap, so it's measured letter by letter only when it did.
      const put = (from: number, to: number) => {
        range.setStart(node, from);
        range.setEnd(node, to);
        const rects = range.getClientRects();
        if (rects.length > 1 && to - from > 1) {
          let a = from;
          let top = NaN;
          for (let i = from; i < to; i++) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const t = range.getBoundingClientRect().top;
            if (!Number.isNaN(top) && Math.abs(t - top) > 2) {
              one(a, i);
              a = i;
            }
            top = t;
          }
          one(a, to);
        } else one(from, to);
      };
      const one = (from: number, to: number) => {
        range.setStart(node, from);
        range.setEnd(node, to);
        const r = range.getBoundingClientRect();
        if (r.width) words.push({ ...base, text: node.nodeValue!.slice(from, to), x: r.left, top: r.top, bottom: r.bottom, width: r.width });
      };
      put(m.index, m.index + m[0].length);
    }
  };
  const walk = (el: HTMLElement) => {
    const s = win.getComputedStyle(el);
    if (s.display === "none") return;
    const r = el.getBoundingClientRect();
    if (el.classList.contains("crate-page-break")) return void breaks.push(r.top);
    area(r.left, r.top, r.width, r.height, s.backgroundColor);
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      const w = s[`border${side}Style`] === "none" ? 0 : parseFloat(s[`border${side}Width`]);
      if (w) area(side === "Right" ? r.right - w : r.left, side === "Bottom" ? r.bottom - w : r.top, side === "Top" || side === "Bottom" ? r.width : w, side === "Top" || side === "Bottom" ? w : r.height, s[`border${side}Color`]);
    }
    if (el instanceof win.HTMLImageElement) {
      if (el.naturalWidth) pictures.push({ x: r.left, top: r.top, w: r.width, h: r.height, img: el });
      return;
    }
    if (el instanceof win.HTMLInputElement) {
      if (el.type === "checkbox") {
        const c = "rgb(90,90,90)";
        const b = { x: r.left, y: r.top, n: r.width };
        area(b.x, b.y, b.n, 1, c);
        area(b.x, b.y + b.n - 1, b.n, 1, c);
        area(b.x, b.y, 1, b.n, c);
        area(b.x + b.n - 1, b.y, 1, b.n, c);
        if (el.checked || el.hasAttribute("checked")) area(b.x + 3, b.y + 3, b.n - 6, b.n - 6, c);
      }
      return;
    }
    if (s.display === "table-row") keep.push([r.top, r.bottom]);
    if (/^H[1-6]$/.test(el.tagName)) keep.push([r.top, r.bottom + 40]);
    if (s.display === "list-item" && s.listStyleType !== "none") {
      const first = doc.createRange();
      first.selectNodeContents(el);
      const line = first.getClientRects()[0];
      if (line) {
        const list = el.parentElement!;
        const n = (Number(list.getAttribute("start")) || 1) + Array.from(list.children).filter((c) => c.tagName === "LI").indexOf(el);
        const mark = s.listStyleType === "decimal" ? `${n}.` : /alpha|latin/.test(s.listStyleType) ? `${String.fromCharCode(97 + ((n - 1) % 26))}.` : "•";
        const size = parseFloat(s.fontSize);
        const width = mark.length * size * 0.42;
        words.push({ text: mark, x: r.left - width - size * 0.45, top: line.top, bottom: line.top + Math.min(line.height, size * 1.2), width, size, face: "serif", bold: false, slant: false, color: rgba(s.color), lines: { under: false, through: false } });
      }
    }
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) text(n as Text, el);
      else if (n.nodeType === 1) walk(n as HTMLElement);
    }
  };
  walk(root);
  return { words, areas, pictures, breaks, keep };
}

/** Where each page starts, never through a line, a table row or a picture that fits on a page. */
function pageStarts(end: number, room: number, breaks: number[], solid: [number, number][]): number[] {
  const starts = [0];
  const forced = [...breaks].sort((a, b) => a - b);
  solid.sort((a, b) => a[0] - b[0]);
  while (starts.length < MAX_PAGES) {
    const from = starts.at(-1)!;
    const asked = forced.find((b) => b > from + 1 && b <= from + room);
    if (asked !== undefined) {
      if (asked >= end - 1) break;
      starts.push(asked);
      forced.splice(0, forced.indexOf(asked) + 1);
      continue;
    }
    if (from + room >= end) break;
    let cut = from + room;
    for (let again = true; again; ) {
      again = false;
      for (const [a, b] of solid) {
        if (a >= cut) break;
        if (b > cut + 0.5 && a > from + 1 && b - a <= room) {
          cut = a;
          again = true;
          break;
        }
      }
    }
    starts.push(cut);
  }
  return starts;
}

async function embed(pdf: PDFDocument, img: HTMLImageElement): Promise<PDFImage | null> {
  try {
    if (/^data:image\/jpe?g/i.test(img.src)) return await pdf.embedJpg(img.src);
    const c = document.createElement("canvas");
    const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await pdf.embedPng(c.toDataURL("image/png"));
  } catch {
    return null;
  }
}

export async function htmlToPdf(html: string, title: string, opts: { paper?: Paper; kind?: "doc" | "sheet"; onProgress?: ((done: number, total: number) => void) | undefined } = {}): Promise<{ pdf: Uint8Array<ArrayBuffer>; pages: number; drawnLetters: boolean; lostPictures: number }> {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const paper = opts.paper ?? A4;
  const wide = paper.width - paper.margin * 2;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Same-origin so it can be measured; without allow-scripts nothing in it can run.
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${wide}px;height:1000px;border:0;visibility:hidden`;
  document.body.appendChild(frame);
  try {
    const d = frame.contentDocument!;
    const style = d.createElement("style");
    style.textContent = CSS;
    d.head.appendChild(style);
    d.body.className = opts.kind ?? "doc";
    const main = d.createElement("main");
    const parsed = new DOMParser().parseFromString(html, "text/html");
    parsed.querySelectorAll("script,iframe,object,embed,link,style,video,audio").forEach((n) => n.remove());
    // Pictures come from the file itself; nothing is fetched.
    parsed.querySelectorAll("img").forEach((n) => /^(data|blob):/i.test(n.getAttribute("src") ?? "") || n.remove());
    main.append(...Array.from(parsed.body.childNodes).map((n) => d.importNode(n, true)));
    d.body.appendChild(main);
    await Promise.all(Array.from(d.images).map((i) => i.decode().catch(() => undefined)));

    const over = Math.max(main.scrollWidth, ...Array.from(main.children, (c) => c.scrollWidth));
    if (over > wide) frame.style.width = `${over}px`;
    // A sheet wider than the page is made smaller, down to a readable limit.
    const k = Math.min(1, Math.max(0.35, wide / over));
    const found = collect(main);
    const room = (paper.height - paper.margin * 2) / k;
    const starts = pageStarts(main.getBoundingClientRect().height, room, found.breaks, [...found.words.map((w): [number, number] => [w.top, w.bottom]), ...found.pictures.map((p): [number, number] => [p.top, p.top + p.h]), ...found.keep]);

    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    pdf.setCreator("Crate");
    pdf.setProducer("Crate");
    const fonts = new Map<string, { font: PDFFont; set: Set<number>; ascent: number }>();
    const measure = document.createElement("canvas").getContext("2d")!;
    const fontFor = async (w: Pick<Word, "face" | "bold" | "slant">) => {
      const kind = { serif: "TimesRoman", sans: "Helvetica", mono: "Courier" }[w.face];
      const tail = `${w.bold ? "Bold" : ""}${w.slant ? (w.face === "serif" ? "Italic" : "Oblique") : ""}`;
      const name = StandardFonts[`${kind}${tail}` as keyof typeof StandardFonts];
      let f = fonts.get(name);
      if (!f) {
        const font = await pdf.embedFont(name);
        measure.font = `${w.slant ? "italic " : ""}${w.bold ? 700 : 400} 100px ${FACES[w.face]}`;
        const m = measure.measureText("x");
        fonts.set(name, (f = { font, set: new Set(font.getCharacterSet()), ascent: m.fontBoundingBoxAscent / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) }));
      }
      return f;
    };
    const images = new Map<HTMLImageElement, PDFImage | null>();
    for (const p of found.pictures) if (!images.has(p.img)) images.set(p.img, await embed(pdf, p.img));
    const drawn = new Map<string, { image: PDFImage; width: number; ascent: number; descent: number }>();
    const ph = paper.height * PT;
    const X = (x: number) => (paper.margin + x * k) * PT;

    for (const [i, from] of starts.entries()) {
      const to = Math.min(starts[i + 1] ?? Infinity, from + room + 2);
      const page: PDFPage = pdf.addPage([paper.width * PT, ph]);
      const Y = (y: number) => ph - (paper.margin + (y - from) * k) * PT;
      page.pushOperators(pushGraphicsState(), rectangle(0, Y(to) - 1, paper.width * PT, Y(from) - Y(to) + 2), clip(), endPath());
      for (const a of found.areas) {
        const top = Math.max(a.top, from);
        const bottom = Math.min(a.top + a.h, to);
        if (bottom > top) page.drawRectangle({ x: X(a.x), y: Y(bottom), width: a.w * k * PT, height: (bottom - top) * k * PT, color: rgb(a.color[0], a.color[1], a.color[2]), opacity: a.color[3] });
      }
      for (const p of found.pictures) {
        const image = images.get(p.img);
        if (image && p.top < to && p.top + p.h > from) page.drawImage(image, { x: X(p.x), y: Y(p.top + p.h), width: p.w * k * PT, height: p.h * k * PT });
      }
      for (const w of found.words) {
        if (w.top < from - 0.5 || w.top >= to - 0.5) continue;
        const f = await fontFor(w);
        const base = w.top + (w.bottom - w.top) * f.ascent;
        const color = rgb(w.color[0], w.color[1], w.color[2]);
        if ([...w.text].every((c) => f.set.has(c.codePointAt(0)!))) page.drawText(w.text, { x: X(w.x), y: Y(base), size: w.size * k * PT, font: f.font, color });
        else {
          const css = { font: `${w.slant ? "italic " : ""}${w.bold ? 700 : 400} ${w.size}px ${FACES[w.face]}`, color: `rgb(${w.color.slice(0, 3).map((c) => Math.round(c * 255)).join(",")})` };
          const key = `${css.font}|${css.color}|${w.text}`;
          let pic = drawn.get(key);
          if (!pic) {
            const { png, ...m } = await pictureOf(w.text, css);
            drawn.set(key, (pic = { image: await pdf.embedPng(png), ...m }));
          }
          page.drawImage(pic.image, { x: X(w.x), y: Y(base + pic.descent), width: pic.width * k * PT, height: (pic.ascent + pic.descent) * k * PT });
        }
        for (const [on, y] of [[w.lines.under, base + w.size * 0.12], [w.lines.through, base - w.size * 0.28]] as const) if (on) page.drawRectangle({ x: X(w.x), y: Y(y), width: w.width * k * PT, height: Math.max(0.5, w.size * 0.05 * k * PT), color });
      }
      page.pushOperators(popGraphicsState());
      const small = await fontFor({ face: "sans", bold: false, slant: false });
      const edge = async (text: string, where: "left" | "center" | "right", top: boolean) => {
        const y = top ? ph - paper.margin * PT * 0.55 : paper.margin * PT * 0.5;
        const place = (w: number) => (where === "left" ? paper.margin * PT : where === "right" ? paper.width * PT - paper.margin * PT - w : (paper.width * PT - w) / 2);
        if ([...text].every((c) => small.set.has(c.codePointAt(0)!))) page.drawText(text, { x: place(small.font.widthOfTextAtSize(text, 9)), y, size: 9, font: small.font, color: rgb(0.33, 0.33, 0.33) });
        else {
          const pic = await pictureOf(text, { font: "9px sans-serif", color: "#555" });
          page.drawImage(await pdf.embedPng(pic.png), { x: place(pic.width), y: y - pic.descent, width: pic.width, height: pic.ascent + pic.descent });
        }
      };
      if (paper.header) await edge(paper.header, "center", true);
      if (paper.footer) await edge(paper.footer, "left", false);
      if (paper.numbers) await edge(`Page ${i + 1} of ${starts.length}`, "right", false);
      if (i % 20 === 19) {
        opts.onProgress?.(i + 1, starts.length);
        await new Promise((r) => setTimeout(r));
      }
    }
    return { pdf: (await pdf.save()) as Uint8Array<ArrayBuffer>, pages: starts.length, drawnLetters: drawn.size > 0, lostPictures: [...images.values()].filter((x) => !x).length };
  } finally {
    frame.remove();
  }
}
