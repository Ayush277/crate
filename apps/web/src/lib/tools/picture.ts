/** Small jobs on pictures, all done on this device: opening (iPhone photos too), resizing and fitting a size limit. */

/** The decoder is a separate file, fetched only when someone opens an iPhone photo their browser can't show. */
const HEIF = "/vendor/libheif/libheif-bundle.mjs";

interface HeifImage {
  get_width: () => number;
  get_height: () => number;
  display: (into: ImageData, done: (d: ImageData | null) => void) => void;
}
interface Heif {
  HeifDecoder: new () => { decode: (b: Uint8Array) => HeifImage[] };
}
let heif: Promise<Heif> | null = null;

export async function isHeic(blob: Blob): Promise<boolean> {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const s = String.fromCharCode(...b.subarray(4, 12));
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(s);
}

async function decodeHeic(blob: Blob): Promise<HTMLCanvasElement> {
  heif ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ HEIF).then(async (m: { default: () => Heif | Promise<Heif> }) => m.default());
  heif.catch(() => (heif = null));
  const lib = await heif;
  const image = new lib.HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()))[0];
  if (!image) throw new Error("This iPhone photo couldn't be read. It may be damaged.");
  const canvas = canvasOf(image.get_width(), image.get_height());
  const ctx = canvas.getContext("2d")!;
  const data = ctx.createImageData(canvas.width, canvas.height);
  await new Promise<void>((done, fail) => image.display(data, (d) => (d ? done() : fail(new Error("This iPhone photo couldn't be read.")))));
  ctx.putImageData(data, 0, 0);
  return canvas;
}

export type Picture = ImageBitmap | HTMLCanvasElement;

/** Opens a picture the right way up. */
export async function openPicture(blob: Blob): Promise<Picture> {
  try {
    return await createImageBitmap(blob);
  } catch {
    if (await isHeic(blob)) return decodeHeic(blob);
    throw new Error("This picture couldn't be read. It may be damaged, or a kind your browser can't show.");
  }
}

export function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Draws a picture (or part of it) at a size, halving as it goes so small results stay sharp. */
export function drawAt(src: CanvasImageSource & { width: number; height: number }, w: number, h: number, crop: Crop = { x: 0, y: 0, w: src.width, h: src.height }, back: string | null = "#ffffff"): HTMLCanvasElement {
  let from: CanvasImageSource = src;
  let { x, y, w: cw, h: ch } = crop;
  while (cw / 2 > w && ch / 2 > h) {
    const half = canvasOf(cw / 2, ch / 2);
    const c = half.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(from, x, y, cw, ch, 0, 0, half.width, half.height);
    [from, x, y, cw, ch] = [half, 0, 0, half.width, half.height];
  }
  const out = canvasOf(w, h);
  const c = out.getContext("2d")!;
  if (back) {
    c.fillStyle = back;
    c.fillRect(0, 0, out.width, out.height);
  }
  c.imageSmoothingQuality = "high";
  c.drawImage(from, x, y, cw, ch, 0, 0, out.width, out.height);
  return out;
}

export function toBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error("This browser couldn't save the picture. It may be too large."))), type, quality));
}

/** Writes the print density into a JPEG, so "35 × 45 mm" prints at that size. */
export async function withDpi(jpeg: Blob, dpi: number): Promise<Blob> {
  const b = new Uint8Array(await jpeg.arrayBuffer());
  if (b[2] !== 0xff || b[3] !== 0xe0 || String.fromCharCode(...b.subarray(6, 10)) !== "JFIF") return jpeg;
  b[13] = 1;
  b[14] = b[16] = dpi >> 8;
  b[15] = b[17] = dpi & 255;
  return new Blob([b], { type: "image/jpeg" });
}

export interface Fitted {
  blob: Blob;
  width: number;
  height: number;
  /** The limit couldn't be met, even at the lowest quality. */
  over: boolean;
}

/**
 * A JPEG no larger than `max` bytes, as close to it as the picture allows. `draw` makes the picture
 * at a size; with `keepSize` only the quality may drop, otherwise the picture gets smaller too.
 */
export async function fitJpeg(draw: (w: number, h: number) => HTMLCanvasElement, w: number, h: number, max: number, keepSize = false): Promise<Fitted> {
  const floor = keepSize ? 0.05 : 0.45;
  for (let k = 1; ; ) {
    const c = draw(w * k, h * k);
    const at = (q: number) => toBlob(c, "image/jpeg", q);
    const done = (blob: Blob, over = false): Fitted => ({ blob, width: c.width, height: c.height, over });
    const best = await at(0.95);
    if (best.size <= max) return done(best);
    let low = await at(floor);
    if (low.size > max) {
      if (keepSize || Math.min(c.width, c.height) < 40) return done(low, true);
      k *= Math.min(0.9, Math.max(0.3, Math.sqrt(max / low.size)));
      continue;
    }
    let [a, b] = [floor, 0.95];
    for (let i = 0; i < 7; i++) {
      const q = (a + b) / 2;
      const t = await at(q);
      if (t.size <= max) [a, low] = [q, t];
      else b = q;
    }
    return done(low);
  }
}

/** A signature photographed on paper, as dark ink on a clear or white ground, cut to the ink. */
export function cleanSignature(src: Picture, strength: number, ground: "clear" | "white", ink: string | null): HTMLCanvasElement | null {
  const k = Math.min(1, 1600 / Math.max(src.width, src.height));
  const c = drawAt(src, src.width * k, src.height * k);
  const { width: w, height: h } = c;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.3 * d[i * 4]! + 0.59 * d[i * 4 + 1]! + 0.11 * d[i * 4 + 2]!;
  const paper = localMean(grey, w, h, Math.max(12, Math.round(Math.min(w, h) / 8)));
  const [ir, ig, ib] = ink ? [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)) : [0, 0, 0];
  const cut = 0.94 - strength * 0.34;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let i = 0; i < grey.length; i++) {
    // How much darker than the paper around it: 0 is paper, 1 is ink.
    const a = Math.min(1, Math.max(0, (cut - grey[i]! / Math.max(1, paper[i]!)) / 0.16));
    if (ink) [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]] = [ir!, ig!, ib!];
    d[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) {
      rows[(i / w) | 0]!++;
      cols[i % w]!++;
    }
  }
  // Specks of dust don't widen the cut: a row or column needs a few dots of ink.
  for (let y = 0; y < h; y++) if (rows[y]! > 2) [y0, y1] = [Math.min(y0, y), y];
  for (let x = 0; x < w; x++) if (cols[x]! > 2) [x0, x1] = [Math.min(x0, x), x];
  if (x1 <= x0 || y1 <= y0) return null;
  ctx.putImageData(img, 0, 0);
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04) + 2;
  const box = { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad), w: 0, h: 0 };
  box.w = Math.min(w, x1 + pad) - box.x;
  box.h = Math.min(h, y1 + pad) - box.y;
  return drawAt(c, box.w, box.h, box, ground === "white" ? "#ffffff" : null);
}

/** The average around each dot, quickly, from running sums. */
export function localMean(v: Float32Array, w: number, h: number, r: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += v[y * w + x]!;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const [t, b] = [Math.max(0, y - r), Math.min(h, y + r + 1)];
    for (let x = 0; x < w; x++) {
      const [l, e] = [Math.max(0, x - r), Math.min(w, x + r + 1)];
      out[y * w + x] = (sum[b * (w + 1) + e]! - sum[t * (w + 1) + e]! - sum[b * (w + 1) + l]! + sum[t * (w + 1) + l]!) / ((b - t) * (e - l));
    }
  }
  return out;
}
