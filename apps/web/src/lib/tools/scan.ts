/** Finding a sheet of paper in a photo, straightening it and cleaning it up. All of it runs on this device. */
import { canvasOf, drawAt, localMean, type Picture } from "./picture";

export type Point = { x: number; y: number };
/** Corners in order: top left, top right, bottom right, bottom left. */
export type Quad = [Point, Point, Point, Point];
export type ScanLook = "clean" | "bw" | "photo";

const area = (p: Point[]) => Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length]!.y - p[(i + 1) % p.length]!.x * a.y, 0)) / 2;

function otsu(v: Float32Array): number {
  const hist = new Float64Array(256);
  for (const x of v) hist[Math.min(255, Math.max(0, x | 0))]!++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let [best, at, below, seen] = [0, 127, 0, 0];
  for (let i = 0; i < 256; i++) {
    seen += hist[i]!;
    if (!seen || seen === v.length) continue;
    below += i * hist[i]!;
    const gap = below / seen - (sum - below) / (v.length - seen);
    const score = seen * (v.length - seen) * gap * gap;
    if (score > best) [best, at] = [score, i];
  }
  return at;
}

function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}

export function inOrder(q: Point[]): Quad {
  const cx = q.reduce((s, p) => s + p.x, 0) / 4;
  const cy = q.reduce((s, p) => s + p.y, 0) / 4;
  const round = [...q].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const first = round.reduce((b, p, i) => (p.x + p.y < round[b]!.x + round[b]!.y ? i : b), 0);
  return [0, 1, 2, 3].map((i) => round[(first + i) % 4]!) as Quad;
}

/** The sheet's corners as fractions of the picture, or null when no clear sheet stands out. */
export function findPage(rgba: Uint8ClampedArray, w: number, h: number): Quad | null {
  const raw = new Float32Array(w * h);
  // Paper is bright in every colour, so the darkest channel sets it apart from wood, skin and cloth.
  for (let i = 0; i < raw.length; i++) raw[i] = Math.min(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!);
  const v = localMean(raw, w, h, 2);
  const cut = otsu(v);
  const label = new Int32Array(w * h);
  let best: { size: number; id: number } = { size: 0, id: 0 };
  const stack: number[] = [];
  for (let s = 0, id = 0; s < v.length; s++) {
    if (label[s] || v[s]! <= cut) continue;
    id++;
    let size = 0;
    stack.push(s);
    label[s] = id;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < v.length && !label[j] && v[j]! > cut) {
          label[j] = id;
          stack.push(j);
        }
      }
    }
    if (size > best.size) best = { size, id };
  }
  const edge: Point[] = [];
  let filled = 0;
  for (let y = 0; y < h; y++) {
    let [l, r] = [-1, -1];
    for (let x = 0; x < w; x++) if (label[y * w + x] === best.id) [l, r] = [l < 0 ? x : l, x];
    if (l >= 0) {
      edge.push({ x: l, y }, { x: r + 1, y });
      filled += r - l + 1;
    }
  }
  if (edge.length < 8) return null;
  const ring = hull(edge);
  while (ring.length > 4) {
    let [k, least] = [0, Infinity];
    for (let i = 0; i < ring.length; i++) {
      const a = area([ring[(i + ring.length - 1) % ring.length]!, ring[i]!, ring[(i + 1) % ring.length]!]);
      if (a < least) [k, least] = [i, a];
    }
    ring.splice(k, 1);
  }
  if (ring.length < 4) return null;
  const share = area(ring) / (w * h);
  // It has to look like a sheet: big enough, not the whole picture, and four-sided.
  if (share < 0.12 || share > 0.985 || filled / area(ring) < 0.86) return null;
  return inOrder(ring).map((p) => ({ x: p.x / w, y: p.y / h })) as Quad;
}

export function pageIn(src: Picture): Quad | null {
  const k = Math.min(1, 360 / Math.max(src.width, src.height));
  const c = drawAt(src, src.width * k, src.height * k);
  return findPage(c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}

export const WHOLE: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

/** The mapping from a flat w × h page to four corners, as eight numbers. */
export function mapping(q: Quad, w: number, h: number): number[] {
  const [a, b, c, d] = q;
  const [dx1, dx2, sx] = [b.x - c.x, d.x - c.x, a.x - b.x + c.x - d.x];
  const [dy1, dy2, sy] = [b.y - c.y, d.y - c.y, a.y - b.y + c.y - d.y];
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  return [(b.x - a.x + g * b.x) / w, (d.x - a.x + k * d.x) / h, a.x, (b.y - a.y + g * b.y) / w, (d.y - a.y + k * d.y) / h, a.y, g / w, k / h];
}

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Cuts the sheet out, flat and straight, turned by quarter turns, with the look asked for. */
export function straighten(src: Picture, quad: Quad, look: ScanLook, turns = 0, longest = 2000): HTMLCanvasElement {
  const k = Math.min(1, 3000 / Math.max(src.width, src.height));
  const from = drawAt(src, src.width * k, src.height * k);
  const [sw, sh] = [from.width, from.height];
  const q = quad.map((p) => ({ x: p.x * (sw - 1), y: p.y * (sh - 1) })) as Quad;
  let w = Math.max(far(q[0], q[1]), far(q[3], q[2]));
  let h = Math.max(far(q[0], q[3]), far(q[1], q[2]));
  const s = Math.min(1, longest / Math.max(w, h));
  [w, h] = [Math.max(8, Math.round(w * s)), Math.max(8, Math.round(h * s))];
  const m = mapping(q, w, h);
  const input = from.getContext("2d")!.getImageData(0, 0, sw, sh).data;
  const out = canvasOf(w, h);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 4) {
      const z = m[6]! * x + m[7]! * y + 1;
      const u = Math.min(sw - 1.001, Math.max(0, (m[0]! * x + m[1]! * y + m[2]!) / z));
      const v = Math.min(sh - 1.001, Math.max(0, (m[3]! * x + m[4]! * y + m[5]!) / z));
      const [ix, iy] = [u | 0, v | 0];
      const [fx, fy] = [u - ix, v - iy];
      const i = (iy * sw + ix) * 4;
      for (let c = 0; c < 3; c++) d[o + c] = (input[i + c]! * (1 - fx) + input[i + 4 + c]! * fx) * (1 - fy) + (input[i + sw * 4 + c]! * (1 - fx) + input[i + sw * 4 + 4 + c]! * fx) * fy;
      d[o + 3] = 255;
    }
  }
  if (look !== "photo") whiten(d, w, h, look === "bw");
  ctx.putImageData(img, 0, 0);
  if (!(turns % 4)) return out;
  const side = turns % 2 !== 0;
  const turned = canvasOf(side ? h : w, side ? w : h);
  const t = turned.getContext("2d")!;
  t.translate(turned.width / 2, turned.height / 2);
  t.rotate(((turns % 4) * Math.PI) / 2);
  t.drawImage(out, -w / 2, -h / 2);
  return turned;
}

/** Evens out shadows so the paper is white, then deepens the ink. */
function whiten(d: Uint8ClampedArray, w: number, h: number, bw: boolean) {
  const n = w * h;
  const grey = new Float32Array(n);
  for (let i = 0; i < n; i++) grey[i] = 0.3 * d[i * 4]! + 0.59 * d[i * 4 + 1]! + 0.11 * d[i * 4 + 2]!;
  const r = Math.max(8, Math.round(Math.min(w, h) / 24));
  const mean = localMean(grey, w, h, r);
  // The paper's own brightness: the average again, but only of what isn't ink.
  const paper = new Float32Array(n);
  for (let i = 0; i < n; i++) paper[i] = grey[i]! > mean[i]! * 0.92 ? grey[i]! : mean[i]!;
  const ground = localMean(paper, w, h, r);
  for (let i = 0; i < n; i++) {
    const g = Math.max(40, ground[i]!);
    if (bw) {
      const v = Math.min(1, Math.max(0, (grey[i]! / g - 0.58) / 0.27));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v * 255;
    } else {
      for (let c = 0; c < 3; c++) {
        const v = Math.min(1, Math.max(0, (d[i * 4 + c]! / g - 0.18) / 0.74));
        d[i * 4 + c] = v * 255;
      }
    }
  }
}

/** The pages as one PDF. Sheets close to A4 become A4; others keep their own shape at A4 width. */
export async function scanPdf(pages: { jpeg: Blob; width: number; height: number }[], title: string): Promise<Blob> {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator("Crate");
  pdf.setProducer("Crate");
  for (const p of pages) {
    const wide = p.width > p.height;
    const ratio = wide ? p.width / p.height : p.height / p.width;
    const [short, long] = [595.28, Math.abs(ratio - 1.4142) < 0.09 ? 841.89 : 595.28 * ratio];
    const [w, h] = wide ? [long, short] : [short, long];
    pdf.addPage([w, h]).drawImage(await pdf.embedJpg(await p.jpeg.arrayBuffer()), { x: 0, y: 0, width: w, height: h });
  }
  return new Blob([(await pdf.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}
