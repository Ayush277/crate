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

/** Frees the worker's memory, e.g. after a long indexing run. */
export async function stopOcr(): Promise<void> {
  const w = worker;
  worker = null;
  if (w) await (await w).terminate();
}
