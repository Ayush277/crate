import type { Worker } from "tesseract.js";

/**
 * Reads text in pictures (scanned PDF pages, photos of receipts) with Tesseract.js, entirely on
 * this device: the worker, engine and English data are served by Crate itself (see
 * scripts/copy-vendor.mjs). One worker is kept for the session and reused.
 */
let worker: Promise<Worker> | null = null;

function abs(path: string): string {
  return new URL(path, window.location.origin).href;
}

function getWorker(): Promise<Worker> {
  worker ??= import("tesseract.js").then(({ createWorker, OEM }) =>
    createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: abs("/vendor/tesseract/worker.min.js"),
      corePath: abs("/vendor/tesseract/core"),
      langPath: abs("/vendor/tesseract/lang"),
      workerBlobURL: false,
      gzip: true,
      cacheMethod: "none",
    }),
  );
  worker.catch(() => {
    worker = null;
  });
  return worker;
}

export type OcrImage = HTMLCanvasElement | OffscreenCanvas | ImageBitmap | Blob;

async function toCanvas(image: OcrImage): Promise<HTMLCanvasElement | Blob> {
  if (image instanceof Blob || image instanceof HTMLCanvasElement) return image;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")!.drawImage(image as CanvasImageSource, 0, 0);
  return canvas;
}

/** The text Tesseract reads in an image, tidied: hyphenated line ends joined, blank runs collapsed. */
export async function ocrImage(image: OcrImage): Promise<string> {
  const w = await getWorker();
  const { data } = await w.recognize(await toCanvas(image));
  return data.text
    .replace(/-\n(?=\p{Ll})/gu, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A word in a picture: its line in the text, the word, and its box in ten-thousandths of the picture (x, y, w, h). */
export type WordBox = [line: number, word: string, x: number, y: number, w: number, h: number];

interface RawWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}
interface RawBlock {
  paragraphs: { lines: { words: RawWord[] }[] }[];
}

/** The text of a picture and where each word of it is, so a found word can be marked on the picture itself. */
export async function ocrPage(image: OcrImage): Promise<{ text: string; words: WordBox[] }> {
  const w = await getWorker();
  // Drawn first, so the boxes match the picture the way it is shown (phones store photos turned on their side).
  const source = image instanceof Blob ? await toCanvas(await createImageBitmap(image)) : await toCanvas(image);
  const { width, height } = source as HTMLCanvasElement;
  const { data } = await w.recognize(source, {}, { text: true, blocks: true });
  const lines: string[] = [];
  const words: WordBox[] = [];
  for (const b of (data.blocks ?? []) as RawBlock[])
    for (const p of b.paragraphs) {
      if (lines.length) lines.push("");
      for (const l of p.lines) {
        const row = l.words.filter((x) => x.text.trim());
        if (!row.length) continue;
        const boxed = (x: RawWord, line: number, word = x.text): WordBox => {
          const part = (v: number, of: number) => Math.max(0, Math.min(10_000, Math.round((v / of) * 10_000)));
          return [line, word, part(x.bbox.x0, width), part(x.bbox.y0, height), part(x.bbox.x1 - x.bbox.x0, width), part(x.bbox.y1 - x.bbox.y0, height)];
        };
        const last = lines.length - 1;
        // A word broken over two lines is one word again, with a box on each line.
        if (lines[last] && /\p{L}-$/u.test(lines[last]) && /^\p{Ll}/u.test(row[0]!.text)) {
          const tail = words[words.length - 1]!;
          const whole = tail[1].slice(0, -1) + row[0]!.text;
          lines[last] = lines[last].slice(0, -1) + row[0]!.text;
          tail[1] = whole;
          words.push(boxed(row[0]!, last, whole));
          row.shift();
          if (!row.length) continue;
        }
        lines.push(row.map((x) => x.text).join(" "));
        row.forEach((x) => words.push(boxed(x, lines.length - 1)));
      }
    }
  return { text: lines.join("\n"), words };
}

/** Frees the worker's memory, e.g. after a long indexing run. */
export async function stopOcr(): Promise<void> {
  const w = worker;
  worker = null;
  if (w) await (await w).terminate();
}
