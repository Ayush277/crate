import { z } from "zod";

/**
 * PDF annotations kept by Crate beside the PDF, never written into it.
 *
 * Coordinates are page points: the page as PDF.js lays it out at 100 % (its /Rotate applied), with
 * the origin at the top left and y growing down. One unit is one PDF point (1/72 in), so zoom,
 * window size and screen density never change a stored position. Export converts them to the
 * page's own PDF coordinates.
 */

const num = z.number().finite();
const point = z.tuple([num, num]);
export type Point = z.infer<typeof point>;

const colour = z.string().regex(/^#[0-9a-f]{6}$/i);

const base = {
  id: z.string().min(1).max(64),
  /** 1-based page number. */
  page: z.number().int().min(1),
  colour,
  createdAt: z.number(),
};

const ink = z.object({
  ...base,
  kind: z.literal("ink"),
  tool: z.enum(["pen", "marker", "highlighter"]),
  width: num.min(0.25).max(64),
  points: z.array(point).min(1).max(20_000),
});

/** Shapes drawn by dragging from one corner or end to the other. */
export const SHAPE_KINDS = ["rect", "ellipse", "line", "arrow", "underline", "strike", "highlight"] as const;
const shape = <K extends (typeof SHAPE_KINDS)[number]>(kind: K) =>
  z.object({ ...base, kind: z.literal(kind), width: num.min(0.25).max(64), from: point, to: point });

const text = z.object({
  ...base,
  kind: z.literal("text"),
  at: point,
  /** Font size in points. */
  size: num.min(4).max(144),
  text: z.string().min(1).max(5_000),
});

const note = z.object({
  ...base,
  kind: z.literal("note"),
  at: point,
  text: z.string().max(5_000),
});

/**
 * A handwritten, typed or uploaded signature, kept as a transparent PNG and placed in a box on the
 * page. It's a picture of a signature, not a certificate-based digital signature.
 */
export const SIGNATURE_MAX_CHARS = 3_000_000;
const sign = z.object({
  ...base,
  kind: z.literal("sign"),
  /** Top-left corner of the box. */
  at: point,
  w: num.min(4).max(2_000),
  h: num.min(2).max(2_000),
  image: z.string().max(SIGNATURE_MAX_CHARS).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/),
});

export const annotationSchema = z.discriminatedUnion("kind", [
  ink,
  shape("rect"),
  shape("ellipse"),
  shape("line"),
  shape("arrow"),
  shape("underline"),
  shape("strike"),
  shape("highlight"),
  text,
  note,
  sign,
]);
export type Annotation = z.infer<typeof annotationSchema>;
export type ShapeAnnotation = Extract<Annotation, { from: Point }>;
export type ShapeKind = ShapeAnnotation["kind"];

/** Everything Crate keeps for one PDF in the library. */
export const annotationSetSchema = z.object({
  fileId: z.string().min(1),
  /** The PDF's SHA-256 when the annotations were made; a different value means the bytes changed since. */
  sha256: z.string().nullable(),
  annotations: z.array(annotationSchema).max(10_000),
  updatedAt: z.number(),
});
export type AnnotationSet = z.infer<typeof annotationSetSchema>;

/** Validates stored data; anything unreadable is reported rather than silently dropped. */
export function parseAnnotationSet(raw: unknown): { set: AnnotationSet | null; error: string | null } {
  if (raw == null) return { set: null, error: null };
  const r = annotationSetSchema.safeParse(raw);
  return r.success ? { set: r.data, error: null } : { set: null, error: r.error.issues[0]?.message ?? "Invalid annotation data" };
}

/** How each tool looks: highlighters are translucent and wide, markers bold, pens fine. */
export const INK_STYLE = {
  pen: { opacity: 1, defaultWidth: 2 },
  marker: { opacity: 0.85, defaultWidth: 6 },
  highlighter: { opacity: 0.35, defaultWidth: 14 },
} as const;

/** Opacity of each annotation when drawn or exported. */
export function opacityOf(a: Annotation): number {
  if (a.kind === "ink") return INK_STYLE[a.tool].opacity;
  if (a.kind === "highlight") return 0.35;
  return 1;
}

/** Highlights sit under the text visually; drawn with multiply so the text stays dark. */
export function multiplies(a: Annotation): boolean {
  return (a.kind === "ink" && a.tool === "highlighter") || a.kind === "highlight";
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function norm(from: Point, to: Point): Box {
  return { x: Math.min(from[0], to[0]), y: Math.min(from[1], to[1]), w: Math.abs(to[0] - from[0]), h: Math.abs(to[1] - from[1]) };
}

/** The approximate width of text in a sans font: good enough to hit-test and outline it. */
export function textBox(a: Extract<Annotation, { kind: "text" }>): Box {
  const lines = a.text.split("\n");
  const w = Math.max(...lines.map((l) => l.length)) * a.size * 0.55;
  return { x: a.at[0], y: a.at[1], w: Math.max(w, a.size), h: lines.length * a.size * 1.25 };
}

export const NOTE_SIZE = 18;

/** Bounding box in page points. */
export function boundsOf(a: Annotation): Box {
  switch (a.kind) {
    case "ink": {
      const xs = a.points.map((p) => p[0]);
      const ys = a.points.map((p) => p[1]);
      const pad = a.width / 2;
      const x = Math.min(...xs) - pad;
      const y = Math.min(...ys) - pad;
      return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
    }
    case "text":
      return textBox(a);
    case "note":
      return { x: a.at[0], y: a.at[1], w: NOTE_SIZE, h: NOTE_SIZE };
    case "sign":
      return { x: a.at[0], y: a.at[1], w: a.w, h: a.h };
    case "underline":
    case "strike":
      return norm([a.from[0], a.from[1] - a.width], [a.to[0], a.from[1] + a.width]);
    default:
      return norm(a.from, a.to);
  }
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function inBox(p: Point, b: Box, pad = 0): boolean {
  return p[0] >= b.x - pad && p[0] <= b.x + b.w + pad && p[1] >= b.y - pad && p[1] <= b.y + b.h + pad;
}

/** Whether a point (page points) touches an annotation, within `tolerance` points of its outline. */
export function hits(a: Annotation, p: Point, tolerance: number): boolean {
  switch (a.kind) {
    case "ink": {
      const reach = tolerance + a.width / 2;
      if (a.points.length === 1) return Math.hypot(p[0] - a.points[0]![0], p[1] - a.points[0]![1]) <= reach;
      for (let i = 1; i < a.points.length; i++) if (distToSegment(p, a.points[i - 1]!, a.points[i]!) <= reach) return true;
      return false;
    }
    case "line":
    case "arrow":
      return distToSegment(p, a.from, a.to) <= tolerance + a.width / 2;
    case "underline":
    case "strike":
      return distToSegment(p, a.from, [a.to[0], a.from[1]]) <= tolerance + a.width / 2;
    case "rect": {
      const b = norm(a.from, a.to);
      const edges: [Point, Point][] = [
        [[b.x, b.y], [b.x + b.w, b.y]],
        [[b.x + b.w, b.y], [b.x + b.w, b.y + b.h]],
        [[b.x + b.w, b.y + b.h], [b.x, b.y + b.h]],
        [[b.x, b.y + b.h], [b.x, b.y]],
      ];
      return edges.some(([s, e]) => distToSegment(p, s, e) <= tolerance + a.width / 2);
    }
    case "ellipse": {
      const b = norm(a.from, a.to);
      const rx = b.w / 2;
      const ry = b.h / 2;
      if (rx === 0 || ry === 0) return inBox(p, b, tolerance);
      const cx = b.x + rx;
      const cy = b.y + ry;
      // Distance from the outline, approximated by how far the normalised radius is from 1.
      const r = Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry);
      return Math.abs(r - 1) * Math.min(rx, ry) <= tolerance + a.width / 2;
    }
    default:
      return inBox(p, boundsOf(a), tolerance);
  }
}

/** The topmost annotation on a page under a point, if any. */
export function hitTest(list: readonly Annotation[], page: number, p: Point, tolerance: number): Annotation | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const a = list[i]!;
    if (a.page === page && hits(a, p, tolerance)) return a;
  }
  return null;
}

/** The same annotation moved by (dx, dy) page points. */
export function moved<T extends Annotation>(a: T, dx: number, dy: number): T {
  const m = (p: Point): Point => [p[0] + dx, p[1] + dy];
  switch (a.kind) {
    case "ink":
      return { ...a, points: a.points.map(m) };
    case "text":
    case "note":
    case "sign":
      return { ...a, at: m(a.at) };
    default:
      return { ...a, from: m((a as ShapeAnnotation).from), to: m((a as ShapeAnnotation).to) };
  }
}

/**
 * Every annotation as polylines (page points), which is how export draws shapes on pages that
 * may be rotated: each point is converted on its own, so nothing assumes an upright page.
 */
export function outline(a: ShapeAnnotation | Extract<Annotation, { kind: "ink" }>): Point[][] {
  if (a.kind === "ink") return [a.points];
  const b = norm(a.from, a.to);
  switch (a.kind) {
    case "rect":
    case "highlight":
      return [[[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x, b.y]]];
    case "ellipse": {
      const steps = 64;
      const pts: Point[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2;
        pts.push([b.x + b.w / 2 + (b.w / 2) * Math.cos(t), b.y + b.h / 2 + (b.h / 2) * Math.sin(t)]);
      }
      return [pts];
    }
    case "line":
      return [[a.from, a.to]];
    case "arrow":
      return [[a.from, a.to], arrowHead(a.from, a.to, a.width)];
    case "underline":
    case "strike":
      return [[a.from, [a.to[0], a.from[1]]]];
  }
}

/** The two barbs of an arrow, as one polyline through its tip. */
export function arrowHead(from: Point, to: Point, width: number): Point[] {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const len = Math.max(8, width * 4);
  const barb = (d: number): Point => [to[0] - len * Math.cos(angle + d), to[1] - len * Math.sin(angle + d)];
  return [barb(Math.PI / 7), to, barb(-Math.PI / 7)];
}

/**
 * Drops points closer than `minGap` to the previous kept one, so a stroke recorded at 120 Hz doesn't
 * store thousands of near-duplicates. The last point is always kept.
 */
export function simplify(points: readonly Point[], minGap: number): Point[] {
  if (points.length <= 2) return [...points];
  const out: Point[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const last = out[out.length - 1]!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= minGap) out.push(p);
  }
  out.push(points[points.length - 1]!);
  return out;
}

/** Shapes are stored as the two points they were dragged between. */
export function isShape(a: Annotation): a is ShapeAnnotation {
  return "from" in a;
}

/**
 * Rubs out the parts of a freehand stroke within `radius` of point `p`, like a real eraser: the
 * stroke is split where it was crossed, and pieces too short to see are dropped. Other kinds of
 * annotation can't be cut, so they're returned whole unless touched, when they're removed.
 * Returns the annotations that remain (none, the original, or the pieces, each with a fresh id).
 */
export function eraseAt(a: Annotation, p: Point, radius: number, newId: () => string): Annotation[] {
  if (a.kind !== "ink") return hits(a, p, radius) ? [] : [a];
  const reach = radius + a.width / 2;
  if (!hits(a, p, radius)) return [a];
  // Fill in long segments so a single fast stroke can still be cut in the middle.
  const step = Math.max(0.5, reach / 3);
  const dense: Point[] = [a.points[0]!];
  for (let i = 1; i < a.points.length; i++) {
    const s = a.points[i - 1]!;
    const e = a.points[i]!;
    const n = Math.ceil(Math.hypot(e[0] - s[0], e[1] - s[1]) / step);
    for (let k = 1; k <= n; k++) dense.push([s[0] + ((e[0] - s[0]) * k) / n, s[1] + ((e[1] - s[1]) * k) / n]);
  }
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (const q of dense) {
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= reach) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(q);
  }
  if (run.length) runs.push(run);
  const visible = (r: Point[]) => r.length > 1 && Math.hypot(r[r.length - 1]![0] - r[0]![0], r[r.length - 1]![1] - r[0]![1]) >= Math.max(1, a.width / 2);
  return runs.filter(visible).map((r, i) => ({ ...a, id: i === 0 && runs.length === 1 ? a.id : newId(), points: simplify(r, 0.5) }));
}
