import type { FileRecord } from "@crate/file-core";
import type { PDFPageProxy } from "pdfjs-dist";
import { stampOf } from "./index-db";
import type { WordBox } from "./ocr";
import { marksIn } from "./passages";

/**
 * Draws the part of a real PDF page, scan or photo that a search found, with the found words marked
 * the way a highlighter would. Files are opened one at a time and only a few are kept open.
 */

export interface StripWant {
  file: FileRecord;
  /** From 1. */
  page: number;
  /** The line to centre on, from 0. */
  line: number;
  patterns: readonly RegExp[];
  /** Where the words of a scan are. Without them, the page's own text is used. */
  boxes: readonly WordBox[] | null;
  width: number;
  height: number;
}

type Rect = [x: number, y: number, w: number, h: number, line: number];
interface Item {
  line: number;
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  font: string;
}
interface OpenPdf {
  page: (n: number) => Promise<PDFPageProxy>;
  text: Map<number, Promise<Item[]>>;
  close: () => void;
}

const KEEP = 3;
/** The most recent few of something that is slow to open; older ones are closed. */
function kept<T>(close: (v: T) => void) {
  const all = new Map<string, Promise<T>>();
  return (key: string, make: () => Promise<T>): Promise<T> => {
    const old = all.get(key);
    if (old) {
      all.delete(key);
      all.set(key, old);
      return old;
    }
    const made = make();
    made.catch(() => all.delete(key));
    all.set(key, made);
    for (const [k, v] of all) {
      if (all.size <= KEEP) break;
      all.delete(k);
      void v.then(close, () => undefined);
    }
    return made;
  };
}
const pdfs = kept<OpenPdf>((p) => p.close());
const pictures = kept<ImageBitmap | HTMLCanvasElement>((p) => "close" in p && p.close());

async function openPdfFile(blob: Blob): Promise<OpenPdf> {
  const { openPdf } = await import("./extract");
  const task = await openPdf(blob);
  const doc = await task.promise;
  return { page: (n) => doc.getPage(n), text: new Map(), close: () => void task.destroy() };
}

/** The words of a page with their places, in the same lines the search text has. */
async function itemsOf(page: PDFPageProxy): Promise<Item[]> {
  const { Util } = await import("pdfjs-dist");
  const view = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const out: Item[] = [];
  let line = 0;
  for (const it of content.items) {
    if (!("str" in it)) continue;
    const m = Util.transform(view.transform, it.transform) as number[];
    const h = Math.hypot(m[2]!, m[3]!) || it.height;
    out.push({ line, str: it.str, x: m[4]!, y: m[5]! - h * 0.84, w: it.width, h: h * 1.12, font: content.styles[it.fontName]?.fontFamily ?? "sans-serif" });
    if (it.hasEOL) line++;
  }
  // The stored text has no blank lines at its start.
  const lead = out.find((x) => x.str.trim())?.line ?? 0;
  return out.filter((x) => x.line >= lead).map((x) => ({ ...x, line: x.line - lead }));
}

const ruler = () => document.createElement("canvas").getContext("2d")!;

/** The found words of a page as boxes on it. */
function rectsOf(items: readonly Item[], patterns: readonly RegExp[]): Rect[] {
  const ctx = ruler();
  const rects: Rect[] = [];
  const lines = new Map<number, Item[]>();
  for (const x of items) lines.set(x.line, [...(lines.get(x.line) ?? []), x]);
  for (const [line, row] of lines) {
    let text = "";
    const at = row.map((x) => {
      const from = text.length;
      text += `${x.str} `;
      return from;
    });
    for (const [s, e] of marksIn(text, patterns).marks) {
      row.forEach((x, i) => {
        const a = Math.max(0, s - at[i]!);
        const b = Math.min(x.str.length, e - at[i]!);
        if (b <= a) return;
        ctx.font = `100px ${x.font}`;
        const all = ctx.measureText(x.str).width || 1;
        const left = (ctx.measureText(x.str.slice(0, a)).width / all) * x.w;
        const right = (ctx.measureText(x.str.slice(0, b)).width / all) * x.w;
        rects.push([x.x + left, x.y, right - left, x.h, line]);
      });
    }
  }
  return rects;
}

const boxRects = (boxes: readonly WordBox[], patterns: readonly RegExp[], w: number, h: number): Rect[] =>
  boxes.flatMap(([line, word, x, y, bw, bh]): Rect[] => (marksIn(word, patterns).words ? [[(x / 10_000) * w, (y / 10_000) * h, (bw / 10_000) * w, (bh / 10_000) * h, line]] : []));

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** How big to draw the page, and from where, so the found line is readable and in the middle. */
function frame(rects: readonly Rect[], line: number, pageW: number, pageH: number, width: number, height: number, letters: number) {
  const main = rects.filter((r) => r[4] === line);
  const on = main.length ? main : rects.slice(0, 1);
  // As wide as the strip, unless that makes the letters too small to read.
  const scale = Math.max(Math.min(width / pageW, 1.5), Math.min(letters ? 12.5 / letters : 0, 2.4));
  const top = Math.min(...on.map((r) => r[1]));
  const bottom = Math.max(...on.map((r) => r[1] + r[3]));
  const left = Math.min(...on.map((r) => r[0]));
  const right = Math.max(...on.map((r) => r[0] + r[2]));
  const wide = pageW * scale;
  const tall = pageH * scale;
  const x = wide <= width ? (wide - width) / 2 : Math.max(0, Math.min(wide - width, Math.min(left * scale - 24, ((left + right) / 2) * scale - width / 2)));
  const y = tall <= height ? 0 : Math.max(0, Math.min(tall - height, ((top + bottom) / 2) * scale - height / 2));
  return { scale, x, y };
}

function mark(ctx: CanvasRenderingContext2D, rects: readonly Rect[], line: number, scale: number, x: number, y: number, dpr: number) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, -x * dpr, -y * dpr);
  ctx.globalCompositeOperation = "multiply";
  for (const r of rects) {
    ctx.fillStyle = r[4] === line ? "#ffd84d" : "#ffeca3";
    ctx.beginPath();
    ctx.roundRect(r[0] * scale - 2, r[1] * scale - 1, r[2] * scale + 4, r[3] * scale + 2, 3);
    ctx.fill();
  }
  ctx.restore();
}

let queue: Promise<unknown> = Promise.resolve();
/** One drawing at a time, so a long list of results never makes the page stutter. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

/** Draws the strip. False when this file can't show the words itself, so its text is shown instead. */
export function paintStrip(canvas: HTMLCanvasElement, want: StripWant, getBytes: (f: FileRecord) => Promise<Blob | null>, signal: AbortSignal): Promise<boolean> {
  return inTurn(async () => {
    if (signal.aborted) return false;
    const { file, width, height, patterns } = want;
    const key = `${file.id}:${stampOf(file)}`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const load = async () => {
      const blob = await getBytes(file);
      if (!blob) throw new Error("gone");
      return blob;
    };
    const draft = document.createElement("canvas");
    draft.width = Math.round(width * dpr);
    draft.height = Math.round(height * dpr);
    const ctx = draft.getContext("2d")!;
    let rects: Rect[];
    let at: { scale: number; x: number; y: number };

    if (file.formatId === "pdf") {
      const pdf = await pdfs(key, async () => openPdfFile(await load()));
      const page = await pdf.page(want.page);
      const view = page.getViewport({ scale: 1 });
      if (want.boxes) rects = boxRects(want.boxes, patterns, view.width, view.height);
      else {
        let items = pdf.text.get(want.page);
        if (!items) pdf.text.set(want.page, (items = itemsOf(page)));
        rects = rectsOf(await items, patterns);
      }
      if (!rects.length || signal.aborted) return false;
      at = frame(rects, want.line, view.width, view.height, width, height, middle(rects.map((r) => r[3])));
      await page.render({ canvas: draft, viewport: page.getViewport({ scale: at.scale * dpr, offsetX: -at.x * dpr, offsetY: -at.y * dpr }) }).promise;
      page.cleanup();
    } else {
      if (!want.boxes) return false;
      const picture = await pictures(key, async () => (await import("@/lib/tools/picture")).openPicture(await load()));
      rects = boxRects(want.boxes, patterns, picture.width, picture.height);
      if (!rects.length) return false;
      at = frame(rects, want.line, picture.width, picture.height, width, height, middle(rects.map((r) => r[3])));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, draft.width, draft.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(picture, -at.x * dpr, -at.y * dpr, picture.width * at.scale * dpr, picture.height * at.scale * dpr);
    }
    if (signal.aborted) return false;
    mark(ctx, rects, want.line, at.scale, at.x, at.y, dpr);
    canvas.width = draft.width;
    canvas.height = draft.height;
    canvas.getContext("2d")!.drawImage(draft, 0, 0);
    draft.width = draft.height = 0;
    return true;
  });
}
