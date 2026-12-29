import { z } from "zod";

/**
 * Canvas files use the open JSON Canvas format (jsoncanvas.org), so they also open in Obsidian.
 * Crate adds a few optional fields other apps ignore: `crateId` on file cards (the library file
 * they show), `style` on connections (solid, dashed, dotted), `card` on cards AI made (where the
 * words came from), and `todo` for files still to be read into cards.
 */

export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = (typeof SIDES)[number];
export const COLOURS = ["1", "2", "3", "4", "5", "6"] as const;
/** JSON Canvas preset colours: red, orange, yellow, green, cyan, purple. */
export const COLOUR_HEX: Record<string, string> = { "1": "#e5484d", "2": "#f76b15", "3": "#e2a336", "4": "#30a46c", "5": "#12a594", "6": "#8e4ec6" };
export const colourOf = (c: string | undefined): string | null => (c ? (COLOUR_HEX[c] ?? (/^#[0-9a-f]{6}$/i.test(c) ? c : null)) : null);

const num = z.number().finite().catch(0);
const size = z.number().finite().min(20).max(20_000).catch(200);
const base = { id: z.string().min(1).max(64), x: num, y: num, width: size, height: size, color: z.string().max(16).optional().catch(undefined) };

export const CARD_KINDS = ["fact", "amount", "date", "person", "task", "risk", "question", "topic"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
const words = z.array(z.string().max(120)).max(30).catch([]);
/** The exact place a card came from. Crate finds it in the file itself; the AI only suggests where. */
export const proofSchema = z.object({
  /** The library file, and its name in case the library is another one. */
  id: z.string().max(64),
  name: z.string().max(400),
  page: z.number().int().min(1).optional().catch(undefined),
  text: z.string().max(4000).optional().catch(undefined),
  sheet: z.string().max(120).optional().catch(undefined),
  cell: z.string().max(40).optional().catch(undefined),
  at: z.number().min(0).optional().catch(undefined),
  slide: z.literal(true).optional().catch(undefined),
  /** The words there, as the file has them. */
  quote: z.string().max(4000),
  /** The formula Crate worked out for this card. */
  formula: z.string().max(500).optional().catch(undefined),
});
export type Proof = z.infer<typeof proofSchema>;
export const cardSchema = z.object({
  kind: z.enum(CARD_KINDS).catch("fact"),
  /** Null when Crate couldn't find the words in the file: the card says "No source". */
  proof: proofSchema.nullable().catch(null),
  /** Numbers on the card that aren't in the file. */
  odd: words.optional().catch(undefined),
  people: words.optional().catch(undefined),
  amounts: words.optional().catch(undefined),
  dates: words.optional().catch(undefined),
  /** Part of a mind map that isn't a fact of its own: a heading, a copy of a card on the board, or a copy of the person's own note. */
  map: z.enum(["heading", "copy", "note"]).optional().catch(undefined),
});
export type CardInfo = z.infer<typeof cardSchema>;

const textNode = z.object({ ...base, type: z.literal("text"), text: z.string().max(100_000).catch(""), card: cardSchema.optional().catch(undefined) });
const fileNode = z.object({ ...base, type: z.literal("file"), file: z.string().max(1000).catch(""), subpath: z.string().max(200).optional().catch(undefined), crateId: z.string().max(64).optional().catch(undefined) });
const linkNode = z.object({ ...base, type: z.literal("link"), url: z.string().max(2000).catch("") });
const groupNode = z.object({ ...base, type: z.literal("group"), label: z.string().max(200).optional().catch(undefined), background: z.string().max(1000).optional().catch(undefined) });
export const nodeSchema = z.discriminatedUnion("type", [textNode, fileNode, linkNode, groupNode]);
export type CanvasNode = z.infer<typeof nodeSchema>;
export type NodeType = CanvasNode["type"];

const side = z.enum(SIDES).optional().catch(undefined);
const end = z.enum(["none", "arrow"]).optional().catch(undefined);
export const edgeSchema = z.object({
  id: z.string().min(1).max(64),
  fromNode: z.string(),
  fromSide: side,
  fromEnd: end,
  toNode: z.string(),
  toSide: side,
  toEnd: end,
  color: z.string().max(16).optional().catch(undefined),
  label: z.string().max(500).optional().catch(undefined),
  style: z.enum(["solid", "dashed", "dotted"]).optional().catch(undefined),
  /** Found by comparing cards: they say the same thing, or they don't agree. */
  found: z.enum(["same", "clash"]).optional().catch(undefined),
});
export type CanvasEdge = z.infer<typeof edgeSchema>;

const todoSchema = z.object({ id: z.string().max(64), part: z.number().int().min(0).max(5000), of: z.number().int().min(1).max(5000).optional().catch(undefined), map: z.literal(true).optional().catch(undefined) });
/** A file, or the next part of one, that's still to be turned into cards. */
export type Todo = z.infer<typeof todoSchema>;

export interface CanvasDoc {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  todo?: Todo[];
}

export const MAX_NODES = 2000;

export function parseCanvas(text: string): { ok: true; doc: CanvasDoc; dropped: number } | { ok: false; message: string } {
  if (!text.trim()) return { ok: true, doc: { nodes: [], edges: [] }, dropped: 0 };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: "This canvas file isn't valid JSON." };
  }
  if (!raw || typeof raw !== "object") return { ok: false, message: "This isn't a canvas file." };
  const r = raw as { nodes?: unknown; edges?: unknown };
  const nodesIn = Array.isArray(r.nodes) ? r.nodes : [];
  const edgesIn = Array.isArray(r.edges) ? r.edges : [];
  const nodes: CanvasNode[] = [];
  for (const n of nodesIn.slice(0, MAX_NODES)) {
    const p = nodeSchema.safeParse(n);
    if (p.success && !nodes.some((x) => x.id === p.data.id)) nodes.push(p.data);
  }
  const ids = new Set(nodes.map((n) => n.id));
  const edges: CanvasEdge[] = [];
  for (const e of edgesIn.slice(0, MAX_NODES * 2)) {
    const p = edgeSchema.safeParse(e);
    if (p.success && ids.has(p.data.fromNode) && ids.has(p.data.toNode)) edges.push(p.data);
  }
  const todo = z.array(todoSchema).max(500).safeParse((r as { todo?: unknown }).todo);
  return { ok: true, doc: { nodes, edges, ...(todo.success && todo.data.length ? { todo: todo.data } : {}) }, dropped: nodesIn.length + edgesIn.length - nodes.length - edges.length };
}

/** Saved with tabs like Obsidian; groups first so they draw underneath. */
export function serializeCanvas(doc: CanvasDoc): string {
  const nodes = [...doc.nodes.filter((n) => n.type === "group"), ...doc.nodes.filter((n) => n.type !== "group")];
  const strip = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));
  return `${JSON.stringify({ nodes: nodes.map((n) => strip({ ...n, x: Math.round(n.x), y: Math.round(n.y), width: Math.round(n.width), height: Math.round(n.height) })), edges: doc.edges.map(strip), ...(doc.todo?.length ? { todo: doc.todo } : {}) }, null, "\t")}\n`;
}

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function bounds(nodes: readonly Rect[]): Rect | null {
  if (!nodes.length) return null;
  const x = Math.min(...nodes.map((n) => n.x));
  const y = Math.min(...nodes.map((n) => n.y));
  return { x, y, width: Math.max(...nodes.map((n) => n.x + n.width)) - x, height: Math.max(...nodes.map((n) => n.y + n.height)) - y };
}

export const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/** Cards fully inside a group move with it. */
export function groupMembers(doc: CanvasDoc, groupId: string): string[] {
  const g = doc.nodes.find((n) => n.id === groupId);
  if (!g || g.type !== "group") return [];
  return doc.nodes.filter((n) => n.id !== g.id && inside(n, g)).map((n) => n.id);
}

export function anchor(n: Rect, side: Side): { x: number; y: number } {
  if (side === "top") return { x: n.x + n.width / 2, y: n.y };
  if (side === "bottom") return { x: n.x + n.width / 2, y: n.y + n.height };
  if (side === "left") return { x: n.x, y: n.y + n.height / 2 };
  return { x: n.x + n.width, y: n.y + n.height / 2 };
}

/** The facing sides of two cards, when a connection doesn't say. */
export function bestSides(a: Rect, b: Rect): [Side, Side] {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2);
  const dy = b.y + b.height / 2 - (a.y + a.height / 2);
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? ["right", "left"] : ["left", "right"];
  return dy > 0 ? ["bottom", "top"] : ["top", "bottom"];
}

const normal: Record<Side, { x: number; y: number }> = { top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

/** A smooth curve between two sides, and its midpoint for the label. */
export function edgePath(a: Rect, as: Side, b: Rect, bs: Side): { d: string; mid: { x: number; y: number }; end: { x: number; y: number; angle: number }; start: { x: number; y: number; angle: number } } {
  const p = anchor(a, as);
  const q = anchor(b, bs);
  const k = Math.max(40, Math.min(160, Math.hypot(q.x - p.x, q.y - p.y) / 2));
  const c1 = { x: p.x + normal[as].x * k, y: p.y + normal[as].y * k };
  const c2 = { x: q.x + normal[bs].x * k, y: q.y + normal[bs].y * k };
  const t = 0.5;
  const mt = 1 - t;
  const mid = { x: mt ** 3 * p.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t ** 3 * q.x, y: mt ** 3 * p.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t ** 3 * q.y };
  return {
    d: `M${p.x},${p.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${q.x},${q.y}`,
    mid,
    end: { x: q.x, y: q.y, angle: Math.atan2(q.y - c2.y, q.x - c2.x) },
    start: { x: p.x, y: p.y, angle: Math.atan2(p.y - c1.y, p.x - c1.x) },
  };
}

/** A card's first line is its title; the rest is what it says. */
export function cardWords(text: string): { title: string; body: string } {
  const [first = "", ...rest] = text.trim().split("\n");
  return { title: first.replace(/^#+\s*/, "").replace(/^\*\*(.*)\*\*$/, "$1").trim(), body: rest.join("\n").trim() };
}
export const cardText = (title: string, body: string) => (body ? `**${title}**\n${body}` : `**${title}**`);

/** Text of a card, for search. */
export function nodeText(n: CanvasNode): string {
  return n.type === "text" ? n.text : n.type === "file" ? n.file : n.type === "link" ? n.url : (n.label ?? "");
}

export const RELATION_LABELS = ["references", "depends on", "related to", "meeting notes for", "follows", "part of"];

/** Lays new cards out to the right of what's there, in a column. */
export function placeNew(doc: CanvasDoc, w: number, h: number, near?: { x: number; y: number }): { x: number; y: number } {
  if (near) return { x: Math.round(near.x - w / 2), y: Math.round(near.y - h / 2) };
  const b = bounds(doc.nodes);
  return b ? { x: b.x + b.width + 60, y: b.y } : { x: 0, y: 0 };
}

export const isSafeUrl = (u: string) => /^https?:\/\//i.test(u.trim());
