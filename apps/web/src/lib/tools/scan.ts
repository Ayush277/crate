/** Finding a sheet of paper in a photo, straightening it and cleaning it up. All of it runs on this device. */
import { canvasOf, drawAt, localMean, type Picture } from "./picture";

export type Point = { x: number; y: number };
/** Corners in order: top left, top right, bottom right, bottom left. */
export type Quad = [Point, Point, Point, Point];
export type ScanLook = "clean" | "grey" | "bw" | "photo";

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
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

/** The largest patch brighter than `cut`, as four corners, when it's shaped like a sheet. */
function brightSheet(v: Float32Array, w: number, h: number, cut: number): Quad | null {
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
  return inOrder(ring);
}

interface Slope {
  gx: Float32Array;
  gy: Float32Array;
  /** A change this strong stands out from the picture's own grain. */
  strong: number;
}

function slopes(v: Float32Array, w: number, h: number): Slope {
  const gx = new Float32Array(v.length);
  const gy = new Float32Array(v.length);
  const hist = new Uint32Array(256);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      gx[i] = (v[i + 1]! - v[i - 1]!) * 0.5 + (v[i + 1 - w]! - v[i - 1 - w]! + v[i + 1 + w]! - v[i - 1 + w]!) * 0.25;
      gy[i] = (v[i + w]! - v[i - w]!) * 0.5 + (v[i + w - 1]! - v[i - w - 1]! + v[i + w + 1]! - v[i - w + 1]!) * 0.25;
      hist[Math.min(255, Math.hypot(gx[i], gy[i]) | 0)]!++;
    }
  let [seen, middle] = [0, 0];
  while (middle < 255 && (seen += hist[middle]!) < v.length / 2) middle++;
  return { gx, gy, strong: Math.max(4, middle * 2.5) };
}

/** Straight lines in the picture, strongest first, as x·cos + y·sin = r. */
function lines({ gx, gy, strong }: Slope, w: number, h: number): { cos: number; sin: number; r: number; upright: boolean }[] {
  const A = 180;
  const R = Math.ceil(Math.hypot(w, h));
  const votes = new Float32Array(A * (2 * R + 1));
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const g = Math.hypot(gx[i]!, gy[i]!);
      if (g < strong) continue;
      const mid = Math.round((Math.atan2(gy[i]!, gx[i]!) * 180) / Math.PI);
      for (let t = mid - 6; t <= mid + 6; t++) {
        const a = ((t % A) + A) % A;
        const r = Math.round(x * Math.cos((a * Math.PI) / 180) + y * Math.sin((a * Math.PI) / 180)) + R;
        // Capped, so a long faint edge counts for more than a short bold one.
        votes[a * (2 * R + 1) + r]! += Math.min(g, strong * 3);
      }
    }
  const out: { cos: number; sin: number; r: number; upright: boolean }[] = [];
  const count = { up: 0, flat: 0 };
  for (let n = 0; n < 60 && (count.up < 8 || count.flat < 8); n++) {
    let k = 0;
    for (let i = 1; i < votes.length; i++) if (votes[i]! > votes[k]!) k = i;
    if (!votes[k]) break;
    const a = Math.floor(k / (2 * R + 1));
    const r = (k % (2 * R + 1)) - R;
    for (let da = -7; da <= 7; da++)
      for (let dr = -7; dr <= 7; dr++) {
        const wrap = a + da < 0 || a + da >= A;
        const rr = (wrap ? -r : r) + dr + R;
        if (rr >= 0 && rr <= 2 * R) votes[(((a + da) % A) + A) % A * (2 * R + 1) + rr] = 0;
      }
    const upright = a < 45 || a > 135;
    if (count[upright ? "up" : "flat"]++ >= 8) continue;
    out.push({ cos: Math.cos((a * Math.PI) / 180), sin: Math.sin((a * Math.PI) / 180), r, upright });
  }
  return out;
}

/** How much of each side of a four-cornered shape runs along a real edge in the picture, 0 to 1. */
function support(q: Quad, { gx, gy, strong }: Slope, w: number, h: number): number {
  let [least, sum] = [1, 0];
  for (let s = 0; s < 4; s++) {
    const [a, b] = [q[s]!, q[(s + 1) % 4]!];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(b.y - a.y) / len, (a.x - b.x) / len];
    let [lighter, darker] = [0, 0];
    const N = 40;
    for (let i = 0; i < N; i++) {
      const t = 0.04 + (0.92 * i) / (N - 1);
      let most = 0;
      for (let d = -2; d <= 2; d++) {
        const x = Math.round(a.x + (b.x - a.x) * t + nx * d);
        const y = Math.round(a.y + (b.y - a.y) * t + ny * d);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const g = gx[y * w + x]! * nx + gy[y * w + x]! * ny;
        if (Math.abs(g) > Math.abs(most)) most = g;
      }
      if (most >= strong) darker++;
      else if (most <= -strong) lighter++;
    }
    // Paper meets the table the same way all along a side; a pattern in cloth or tiles keeps switching.
    const hit = Math.max(lighter, darker) + 0.5 * Math.min(lighter, darker);
    least = Math.min(least, hit / N);
    sum += hit / N / 4;
  }
  return (least + sum) / 2;
}

/** The shape of a sheet seen at an angle: no side tiny, no corner folded nearly flat. */
function sheetLike(q: Quad, w: number, h: number): boolean {
  const share = area(q) / (w * h);
  if (share < 0.12 || share > 0.985) return false;
  for (let i = 0; i < 4; i++) {
    const [p, a, b] = [q[(i + 3) % 4]!, q[i]!, q[(i + 1) % 4]!];
    if (a.x < -w * 0.02 || a.y < -h * 0.02 || a.x > w * 1.02 || a.y > h * 1.02) return false;
    const [u, v] = [Math.hypot(p.x - a.x, p.y - a.y), Math.hypot(b.x - a.x, b.y - a.y)];
    if (Math.min(u, v) < Math.min(w, h) * 0.15) return false;
    if (Math.abs(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (u * v)) > 0.64) return false;
  }
  return true;
}

/** Slides each side onto the strongest edge beside it, then takes the corners where the sides meet. */
function settle(q: Quad, { gx, gy, strong }: Slope, w: number, h: number): Quad {
  const reach = Math.max(3, Math.round(Math.min(w, h) * 0.015));
  const sides = q.map((a, s) => {
    const b = q[(s + 1) % 4]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(b.y - a.y) / len, (a.x - b.x) / len];
    const at: [number, number][] = [];
    for (let i = 0; i < 48; i++) {
      const t = 0.06 + (0.88 * i) / 47;
      let [most, where] = [strong, NaN];
      for (let d = -reach; d <= reach; d++) {
        const x = Math.round(a.x + (b.x - a.x) * t + nx * d);
        const y = Math.round(a.y + (b.y - a.y) * t + ny * d);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const g = Math.abs(gx[y * w + x]! * nx + gy[y * w + x]! * ny);
        if (g > most) [most, where] = [g, d];
      }
      if (!Number.isNaN(where)) at.push([t * len, where]);
    }
    let [m, c] = [0, 0];
    let keep = at;
    // A straight line through the points, twice: the second time without the ones that were far off.
    for (let round = 0; round < 2 && keep.length > 11; round++) {
      const n = keep.length;
      const [mx, my] = [keep.reduce((t, p) => t + p[0], 0) / n, keep.reduce((t, p) => t + p[1], 0) / n];
      const over = keep.reduce((t, p) => t + (p[0] - mx) ** 2, 0) || 1;
      m = keep.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / over;
      c = my - m * mx;
      keep = keep.filter((p) => Math.abs(p[1] - (m * p[0] + c)) < 1.6);
    }
    return [
      { x: a.x + nx * c, y: a.y + ny * c },
      { x: b.x + nx * (m * len + c), y: b.y + ny * (m * len + c) },
    ] as const;
  });
  return q.map((p, i) => {
    const [[a, b], [c, d]] = [sides[(i + 3) % 4]!, sides[i]!];
    const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
    if (Math.abs(den) < 1e-6) return p;
    const [e, f] = [a.x * b.y - a.y * b.x, c.x * d.y - c.y * d.x];
    const at = { x: (e * (c.x - d.x) - (a.x - b.x) * f) / den, y: (e * (c.y - d.y) - (a.y - b.y) * f) / den };
    return far(at, p) > reach * 3 ? p : { x: Math.min(w, Math.max(0, at.x)), y: Math.min(h, Math.max(0, at.y)) };
  }) as Quad;
}

/**
 * The sheet's corners as fractions of the picture, or null when no clear sheet stands out. Guesses come
 * from two places: the biggest bright patch at several levels of brightness, and the straight lines in
 * the picture (which also find white paper on a pale table). The guess whose sides best follow real
 * edges wins.
 */
export function findPage(rgba: Uint8ClampedArray, w: number, h: number): Quad | null {
  const raw = new Float32Array(w * h);
  // Paper is bright in every colour, so the darkest channel sets it apart from wood, skin and cloth.
  for (let i = 0; i < raw.length; i++) raw[i] = Math.min(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!);
  const v = localMean(raw, w, h, 2);
  const slope = slopes(localMean(raw, w, h, 1), w, h);
  const guesses: Quad[] = [];
  const cut = otsu(v);
  for (const c of [cut, otsu(v.filter((x) => x > cut)), cut * 0.8, cut + (255 - cut) * 0.25, cut + (255 - cut) * 0.5]) {
    const q = brightSheet(v, w, h, c);
    if (q) guesses.push(q);
  }
  const all = lines(slope, w, h);
  const [up, flat] = [all.filter((l) => l.upright), all.filter((l) => !l.upright)];
  const meet = (a: (typeof all)[0], b: (typeof all)[0]) => {
    const den = a.cos * b.sin - a.sin * b.cos;
    return Math.abs(den) < 0.3 ? null : { x: (a.r * b.sin - a.sin * b.r) / den, y: (a.cos * b.r - a.r * b.cos) / den };
  };
  for (let i = 0; i < up.length; i++)
    for (let j = i + 1; j < up.length; j++)
      for (let k = 0; k < flat.length; k++)
        for (let l = k + 1; l < flat.length; l++) {
          const p = [meet(up[i]!, flat[k]!), meet(up[j]!, flat[k]!), meet(up[j]!, flat[l]!), meet(up[i]!, flat[l]!)];
          if (p.every(Boolean)) guesses.push(inOrder(p as Point[]));
        }
  let [best, most] = [null as Quad | null, 0];
  for (const q of guesses) {
    if (!sheetLike(q, w, h)) continue;
    const s = support(q, slope, w, h);
    // Text and pictures on the page make edges too; the sheet is the big shape around them.
    const score = s + 0.35 * Math.sqrt(area(q) / (w * h));
    if (s > 0.62 && score > most) [best, most] = [q, score];
  }
  return best && fractions(settle(best, slope, w, h), w, h);
}

/** An edge between two pixels shows at the first one's place, so half a pixel is added back. */
const fractions = (q: Quad, w: number, h: number) => q.map((p) => ({ x: Math.min(1, (p.x + 0.5) / w), y: Math.min(1, (p.y + 0.5) / h) })) as Quad;

/** Finds the page in a small copy, then places its sides exactly in a larger one. */
export function pageIn(src: Picture): Quad | null {
  const pixels = (longest: number) => {
    const k = Math.min(1, longest / Math.max(src.width, src.height));
    const c = drawAt(src, src.width * k, src.height * k);
    return c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  };
  const small = pixels(360);
  const quad = findPage(small.data, small.width, small.height);
  if (!quad) return null;
  const { data, width: w, height: h } = pixels(1200);
  const raw = new Float32Array(w * h);
  for (let i = 0; i < raw.length; i++) raw[i] = Math.min(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  return fractions(settle(quad.map((p) => ({ x: p.x * w - 0.5, y: p.y * h - 0.5 })) as Quad, slopes(localMean(raw, w, h, 1), w, h), w, h), w, h);
}

/**
 * The sheet's own height for each unit of width. A photo taken at an angle squashes the paper, so this
 * works back through the camera's view (Zhang and He's whiteboard method), and settles on A4 or Letter
 * when it comes out close to one.
 */
export function shapeOf(q: Quad, w: number, h: number): number {
  const at = (p: Point) => [p.x - w / 2, p.y - h / 2, 1] as const;
  const [a, b, d, c] = [at(q[0]), at(q[1]), at(q[2]), at(q[3])];
  type V = readonly [number, number, number];
  const cross = (u: V, v: V): V => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = (u: V, v: V) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const [k2, k3] = [dot(cross(a, d), c) / dot(cross(b, d), c), dot(cross(a, d), b) / dot(cross(c, d), b)];
  const across: V = [k2 * b[0] - a[0], k2 * b[1] - a[1], k2 - 1];
  const down: V = [k3 * c[0] - a[0], k3 * c[1] - a[1], k3 - 1];
  const longest = Math.max(w, h);
  // How strongly the camera shows depth. Nearly square-on photos don't reveal it, so a phone's usual value stands in.
  const f2 = -(across[0] * down[0] + across[1] * down[1]) / (across[2] * down[2]);
  const f = f2 > (longest * 0.5) ** 2 && f2 < (longest * 3) ** 2 ? Math.sqrt(f2) : longest * 0.8;
  const long = (v: V) => Math.hypot(v[0] / f, v[1] / f, v[2]);
  const shape = long(down) / long(across);
  if (!Number.isFinite(shape) || shape < 0.1 || shape > 10) return Math.max(far(q[0], q[3]), far(q[1], q[2])) / Math.max(1, far(q[0], q[1]), far(q[3], q[2]));
  for (const known of [Math.SQRT2, 11 / 8.5]) for (const k of [known, 1 / known]) if (Math.abs(shape / k - 1) < 0.045) return k;
  return shape;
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

/** Cuts the sheet out, flat and straight, as it was photographed. */
export function flatten(src: Picture, quad: Quad, longest = 2000): HTMLCanvasElement {
  const k = Math.min(1, 3000 / Math.max(src.width, src.height));
  const from = drawAt(src, src.width * k, src.height * k);
  const [sw, sh] = [from.width, from.height];
  const q = quad.map((p) => ({ x: p.x * (sw - 1), y: p.y * (sh - 1) })) as Quad;
  let w = Math.max(far(q[0], q[1]), far(q[3], q[2]));
  let h = Math.max(far(q[0], q[3]), far(q[1], q[2]));
  if (quad !== WHOLE) {
    const shape = shapeOf(q, sw, sh);
    [w, h] = [Math.max(w, h / shape), Math.max(h, w * shape)];
    // A hair inside the edge, so no line of table shows.
    const [cx, cy] = [q.reduce((t, p) => t + p.x, 0) / 4, q.reduce((t, p) => t + p.y, 0) / 4];
    for (const p of q) [p.x, p.y] = [p.x + (cx - p.x) * 0.006, p.y + (cy - p.y) * 0.006];
  }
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
  ctx.putImageData(img, 0, 0);
  return out;
}

/** A flat sheet with the look asked for, `light` from -1 (darker) to 1 (lighter), turned by quarter turns. */
export function develop(flat: HTMLCanvasElement, look: ScanLook, light = 0, turns = 0): HTMLCanvasElement {
  const { width: w, height: h } = flat;
  const out = canvasOf(w, h);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(flat, 0, 0);
  if (look !== "photo" || light) {
    const img = ctx.getImageData(0, 0, w, h);
    if (look === "photo") lighten(img.data, light);
    else whiten(img.data, w, h, look, light);
    ctx.putImageData(img, 0, 0);
  }
  if (!(turns % 4)) return out;
  const side = turns % 2 !== 0;
  const turned = canvasOf(side ? h : w, side ? w : h);
  const t = turned.getContext("2d")!;
  t.translate(turned.width / 2, turned.height / 2);
  t.rotate(((turns % 4) * Math.PI) / 2);
  t.drawImage(out, -w / 2, -h / 2);
  return turned;
}

function lighten(d: Uint8ClampedArray, light: number) {
  const to = new Uint8ClampedArray(256).map((_, v) => 255 * (v / 255) ** 2 ** -light);
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = to[d[i + c]!]!;
}

/** Evens out shadows so the paper is white, then deepens the ink. */
function whiten(d: Uint8ClampedArray, w: number, h: number, look: "clean" | "grey" | "bw", light: number) {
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
    if (look === "bw") {
      // Lighter keeps only the darkest marks; darker brings out faint pencil.
      const v = Math.min(1, Math.max(0, (grey[i]! / g - 0.58 + light * 0.2) / 0.27));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v * 255;
    } else if (look === "grey") {
      const v = Math.min(1, Math.max(0, (grey[i]! / g - 0.18) / 0.74));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v * 255;
    } else {
      for (let c = 0; c < 3; c++) {
        const v = Math.min(1, Math.max(0, (d[i * 4 + c]! / g - 0.18) / 0.74));
        d[i * 4 + c] = v * 255;
      }
    }
  }
  if (look !== "bw" && light) lighten(d, light);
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
