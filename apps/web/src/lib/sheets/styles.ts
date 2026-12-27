import type { CSSProperties } from "react";
import type { CellValue, Row } from "./book";
import { colIndex, colLetters, evaluate, moveFormula, Unsupported, type Getter } from "./formula";
import type { Block } from "./range";

/**
 * Cell formatting, conditional formatting and data validation for the sheet editor. The model is
 * deliberately small: what Excel, Sheets and LibreOffice all share and can round-trip through
 * .xlsx (see ooxml.ts), so nothing shown here is lost on save.
 */

export type EdgeStyle = "thin" | "medium" | "thick" | "dashed" | "dotted" | "double";
export interface Edge {
  w: EdgeStyle;
  /** "#RRGGBB"; none means the default (black in Excel). */
  c?: string;
}

export interface CellStyle {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  /** Strikethrough. */
  s?: boolean;
  /** Font size in points; none means the workbook default (11). */
  sz?: number;
  font?: string;
  /** "#RRGGBB" */
  color?: string;
  fill?: string;
  h?: "left" | "center" | "right";
  v?: "top" | "middle" | "bottom";
  wrap?: boolean;
  bd?: { t?: Edge; r?: Edge; b?: Edge; l?: Edge };
}

/** Zero-based, inclusive. */
export interface Rect {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export const MAX_ROW = 1_048_575;
export const DEFAULT_SIZE = 11;

// ---------------------------------------------------------------------------------------------
// Ranges

export function parseRange(text: string): Rect | null {
  const t = text.replace(/\$/g, "").trim().toUpperCase();
  const cell = /^([A-Z]{1,3})(\d{1,7})$/;
  const [a, b = a] = t.split(":");
  const one = (x: string | undefined) => {
    if (!x) return null;
    const m = cell.exec(x);
    if (m) return { r: Number(m[2]) - 1, c: colIndex(m[1]!) };
    if (/^[A-Z]{1,3}$/.test(x)) return { r: -1, c: colIndex(x) };
    if (/^\d{1,7}$/.test(x)) return { r: Number(x) - 1, c: -1 };
    return null;
  };
  const p = one(a);
  const q = one(b);
  if (!p || !q) return null;
  const r1 = p.r < 0 ? 0 : p.r;
  const r2 = q.r < 0 ? MAX_ROW : q.r;
  const c1 = p.c < 0 ? 0 : p.c;
  const c2 = q.c < 0 ? 16_383 : q.c;
  return { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) };
}

/** "A1:B5 D3" → rectangles. */
export function parseSqref(sqref: string): Rect[] {
  return sqref
    .split(/[\s,]+/)
    .map(parseRange)
    .filter((r): r is Rect => r !== null);
}

export function rangeText(r: Rect): string {
  const a = `${colLetters(r.c1)}${r.r1 + 1}`;
  const b = `${colLetters(r.c2)}${r.r2 + 1}`;
  return a === b ? a : `${a}:${b}`;
}

export const sqref = (rects: Rect[]) => rects.map(rangeText).join(" ");
export const inRects = (rects: Rect[], r: number, c: number) => rects.some((x) => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2);

/** Moves ranges after rows or columns are inserted (count > 0) or deleted (count < 0); ranges that vanish are dropped. */
export function shiftRects(rects: Rect[], axis: "row" | "col", at: number, count: number): Rect[] {
  const out: Rect[] = [];
  for (const x of rects) {
    let [lo, hi] = axis === "row" ? [x.r1, x.r2] : [x.c1, x.c2];
    if (count > 0) {
      if (lo >= at) lo += count;
      if (hi >= at) hi += count;
    } else {
      const end = at - count;
      if (lo >= at && hi < end) continue;
      lo = lo < at ? lo : lo < end ? at : lo + count;
      hi = hi < at ? hi : hi < end ? at - 1 : hi + count;
    }
    out.push(axis === "row" ? { ...x, r1: lo, r2: hi } : { ...x, c1: lo, c2: hi });
  }
  return out;
}

/** The selection block as rectangles (a filter can make its rows non-contiguous). */
export function blockRects(b: Block): Rect[] {
  const rows = b.rows.slice().sort((x, y) => x - y);
  const out: Rect[] = [];
  for (const r of rows) {
    const last = out.at(-1);
    if (last && last.r2 === r - 1) last.r2 = r;
    else out.push({ r1: r, r2: r, c1: b.c1, c2: b.c2 });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Cell styles

/** Drops empty parts; returns undefined when nothing is left. */
export function cleanStyle(st: CellStyle | undefined): CellStyle | undefined {
  if (!st) return undefined;
  const out: CellStyle = {};
  for (const [k, v] of Object.entries(st) as [keyof CellStyle, unknown][]) {
    if (v === undefined || v === false || v === "" || v === null) continue;
    if (k === "bd") {
      const bd = Object.fromEntries(Object.entries(v as object).filter(([, e]) => e));
      if (Object.keys(bd).length) out.bd = bd;
      continue;
    }
    (out as Record<string, unknown>)[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export const styleKey = (st: CellStyle | undefined) => (st ? JSON.stringify(st, Object.keys(st).sort()) + JSON.stringify(st.bd ?? null) : "");

/** Applies `f` to the style of every cell in the block, creating empty cells to hold a style. */
export function styleBlock(rows: Row[], b: Block, f: (st: CellStyle | undefined, pos: { top: boolean; bottom: boolean; left: boolean; right: boolean }) => CellStyle | undefined): Row[] {
  const next = rows.slice();
  const order = b.rows.slice().sort((x, y) => x - y);
  order.forEach((r, i) => {
    while (next.length <= r) next.push([]);
    const row = (next[r] ?? []).slice();
    for (let c = b.c1; c <= b.c2; c++) {
      while (row.length < c) row.push(null);
      const cell = row[c] ?? null;
      const st = cleanStyle(f(cell?.st, { top: i === 0, bottom: i === order.length - 1, left: c === b.c1, right: c === b.c2 }));
      if (!cell) {
        row[c] = st ? { v: null, st } : null;
        continue;
      }
      const copy = { ...cell };
      if (st) copy.st = st;
      else delete copy.st;
      row[c] = copy.v === null && !copy.f && !copy.c && !copy.l && !copy.st ? null : copy;
    }
    next[r] = row;
  });
  return next;
}

export type BorderKind = "all" | "outer" | "inner" | "top" | "bottom" | "left" | "right" | "thick" | "none";

export function withBorders(st: CellStyle | undefined, kind: BorderKind, pos: { top: boolean; bottom: boolean; left: boolean; right: boolean }, color?: string): CellStyle | undefined {
  const e: Edge = { w: kind === "thick" ? "medium" : "thin", ...(color ? { c: color } : {}) };
  const bd = { ...(st?.bd ?? {}) };
  if (kind === "none") return { ...st, bd: {} };
  const set = (side: "t" | "r" | "b" | "l", on: boolean) => {
    if (on) bd[side] = e;
  };
  if (kind === "all") (["t", "r", "b", "l"] as const).forEach((s) => set(s, true));
  if (kind === "outer" || kind === "thick") {
    set("t", pos.top);
    set("b", pos.bottom);
    set("l", pos.left);
    set("r", pos.right);
  }
  if (kind === "inner") {
    set("t", !pos.top);
    set("l", !pos.left);
  }
  if (kind === "top") set("t", pos.top);
  if (kind === "bottom") set("b", pos.bottom);
  if (kind === "left") set("l", pos.left);
  if (kind === "right") set("r", pos.right);
  return { ...st, bd };
}

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
export function luminance(hex: string): number {
  const [r, g, b] = hexRgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How far apart two colours are to read, from 1 (the same) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Black in a file means "the usual text colour", so it may be swapped for one that can be read. */
const isInk = (color: string | undefined) => !color || luminance(color) <= 0.012;
/** The text colour a fill needs when nobody has chosen one: white on a dark fill, black on a light one. */
export const inkOn = (fill: string) => (luminance(fill) > 0.3 ? "#111111" : "#FFFFFF");
const READABLE = 3;

/**
 * A new fill, and the text colour that goes with it: white on dark red, black on yellow. White is
 * saved with the cell, so Excel shows it too. A colour chosen by hand stays while it can be read.
 */
export function withFill(st: CellStyle | undefined, fill: string | undefined): CellStyle {
  const { color, ...rest } = st ?? {};
  const white = !!color && luminance(color) > 0.95;
  const own = color && !isInk(color) && !(white && rest.fill) ? color : undefined;
  if (!fill) return { ...rest, fill, color: own };
  if (own && contrast(own, fill) >= READABLE) return { ...rest, fill, color: own };
  return { ...rest, fill, color: inkOn(fill) === "#FFFFFF" ? "#FFFFFF" : undefined };
}

const FONT_STACKS: Record<string, string> = {
  Calibri: "Calibri, Carlito, var(--font-sans)",
  Arial: "Arial, Helvetica, sans-serif",
  Helvetica: "Helvetica, Arial, sans-serif",
  Verdana: "Verdana, sans-serif",
  Georgia: "Georgia, serif",
  "Times New Roman": "'Times New Roman', Times, serif",
  "Courier New": "'Courier New', Courier, monospace",
  "Comic Sans MS": "'Comic Sans MS', 'Comic Neue', cursive",
};
export const FONT_CHOICES = ["Calibri", "Arial", "Georgia", "Times New Roman", "Courier New", "Verdana", "Comic Sans MS"];

/** Inline CSS for a cell. Near-black text uses the theme's ink, or on a fill whichever of black and white can be read there. */
export function cellCss(st: CellStyle | undefined, cf?: CfStyle | null): CSSProperties {
  const m: CellStyle = { ...st, ...(cf ?? {}) };
  const css: CSSProperties = {};
  if (m.b) css.fontWeight = 600;
  if (m.i) css.fontStyle = "italic";
  const deco = [m.u && "underline", m.s && "line-through"].filter(Boolean).join(" ");
  if (deco) css.textDecoration = deco;
  if (m.sz) css.fontSize = `${Math.round(Math.min(48, Math.max(6, m.sz)) * (12 / 11))}px`;
  if (m.font) css.fontFamily = FONT_STACKS[m.font] ?? `'${m.font}', var(--font-sans)`;
  if (m.fill) {
    css.backgroundColor = m.fill;
    // A rule's text colour wasn't picked for a fill set by hand (or the other way round), so it only counts if it can be read.
    const mixed = !!cf?.color !== !!cf?.fill;
    css.color = isInk(m.color) || (mixed && contrast(m.color!, m.fill) < READABLE) ? inkOn(m.fill) : m.color;
  } else if (m.color && luminance(m.color) > 0.012) css.color = m.color;
  const edge = (e: Edge | undefined) => (e ? `${e.w === "thick" ? 3 : e.w === "medium" || e.w === "double" ? 2 : 1}px ${e.w === "dashed" ? "dashed" : e.w === "dotted" ? "dotted" : e.w === "double" ? "double" : "solid"} ${e.c ?? "var(--ink)"}` : undefined);
  if (m.bd?.t) css.borderTop = edge(m.bd.t);
  if (m.bd?.r) css.borderRight = edge(m.bd.r);
  if (m.bd?.b) css.borderBottom = edge(m.bd.b);
  if (m.bd?.l) css.borderLeft = edge(m.bd.l);
  return css;
}

/** How tall a row needs to be for its largest font and any wrapped text. */
export function rowHeight(row: Row | undefined, width: (c: number) => number, base: number): number {
  if (!row) return base;
  let h = base;
  row.forEach((cell, c) => {
    const st = cell?.st;
    if (!st || (!st.sz && !st.wrap)) return;
    const px = st.sz ? st.sz * (12 / 11) : 12;
    const line = Math.ceil(px * 1.35);
    let lines = 1;
    if (st.wrap && cell.v !== null) {
      const chars = Math.max(1, Math.floor((width(c) - 12) / (px * 0.55)));
      lines = Math.min(6, String(cell.v).split("\n").reduce((n, part) => n + Math.max(1, Math.ceil(part.length / chars)), 0));
    }
    h = Math.max(h, line * lines + 10);
  });
  return Math.min(h, 240);
}

// ---------------------------------------------------------------------------------------------
// Conditional formatting

export type CfStyle = Pick<CellStyle, "b" | "i" | "u" | "s" | "color" | "fill">;
export type CellOp = "gt" | "ge" | "lt" | "le" | "eq" | "ne" | "between" | "notBetween";
export type TextOp = "contains" | "notContains" | "begins" | "ends";

export type CfRule = { id: string; ranges: Rect[] } & (
  | { kind: "cell"; op: CellOp; a: string; b?: string; style: CfStyle }
  | { kind: "text"; op: TextOp; text: string; style: CfStyle }
  | { kind: "blank"; not: boolean; style: CfStyle }
  | { kind: "formula"; formula: string; style: CfStyle }
  | { kind: "dup"; unique: boolean; style: CfStyle }
  | { kind: "scale"; colors: string[] }
);

export const CELL_OPS: { op: CellOp; label: string; two?: boolean }[] = [
  { op: "gt", label: "Greater than" },
  { op: "ge", label: "Greater than or equal to" },
  { op: "lt", label: "Less than" },
  { op: "le", label: "Less than or equal to" },
  { op: "eq", label: "Equal to" },
  { op: "ne", label: "Not equal to" },
  { op: "between", label: "Between", two: true },
  { op: "notBetween", label: "Not between", two: true },
];

export const TEXT_OPS: { op: TextOp; label: string }[] = [
  { op: "contains", label: "Text contains" },
  { op: "notContains", label: "Text does not contain" },
  { op: "begins", label: "Text starts with" },
  { op: "ends", label: "Text ends with" },
];

export function describeRule(r: CfRule): string {
  switch (r.kind) {
    case "cell": {
      const o = CELL_OPS.find((x) => x.op === r.op)!;
      return `${o.label} ${r.a}${o.two ? ` and ${r.b ?? ""}` : ""}`;
    }
    case "text":
      return `${TEXT_OPS.find((x) => x.op === r.op)!.label} “${r.text}”`;
    case "blank":
      return r.not ? "Is not empty" : "Is empty";
    case "formula":
      return `Formula =${r.formula}`;
    case "dup":
      return r.unique ? "Unique values" : "Duplicate values";
    case "scale":
      return `Colour scale (${r.colors.length} colours)`;
  }
}

const cmp = (x: CellValue, y: CellValue): number | null => {
  if (typeof x === "number" && typeof y === "number") return x - y;
  if (x === null || y === null) return null;
  return String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true });
};

const mix = (a: string, b: string, t: number) => {
  const p = hexRgb(a);
  const q = hexRgb(b);
  return `#${p.map((x, i) => Math.round((x + (q[i]! - x) * t) * 255).toString(16).padStart(2, "0")).join("")}`;
};

/**
 * Builds a lookup from cell to conditional style. Rules are checked in order; earlier rules win
 * for each property, as in Excel. Formulas the engine can't calculate simply don't match.
 */
export function conditional(rules: CfRule[] | undefined, rows: Row[], get: Getter): (r: number, c: number, v: CellValue) => CfStyle | null {
  if (!rules?.length) return () => null;
  const clip = (x: Rect) => ({ ...x, r2: Math.min(x.r2, rows.length - 1) });
  const each = (rects: Rect[], f: (v: CellValue) => void) => {
    for (const x of rects.map(clip)) for (let r = x.r1; r <= x.r2; r++) for (let c = x.c1; c <= x.c2; c++) f(rows[r]?.[c]?.v ?? null);
  };
  const prepared = rules.map((rule) => {
    const top = rule.ranges[0] ?? { r1: 0, c1: 0, r2: 0, c2: 0 };
    const calc = (formula: string, r: number, c: number) => {
      try {
        const v = evaluate(moveFormula(formula, r - top.r1, c - top.c1), get);
        return typeof v === "object" && v !== null ? null : v;
      } catch (e) {
        if (e instanceof Unsupported) return null;
        throw e;
      }
    };
    if (rule.kind === "scale") {
      let lo = Infinity;
      let hi = -Infinity;
      each(rule.ranges, (v) => {
        if (typeof v === "number") {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      });
      const [a, b, c3] = rule.colors;
      return (_r: number, _c: number, v: CellValue): CfStyle | null => {
        if (typeof v !== "number" || !Number.isFinite(lo)) return null;
        const t = hi === lo ? 0.5 : (v - lo) / (hi - lo);
        const fill = c3 ? (t < 0.5 ? mix(a!, b!, t * 2) : mix(b!, c3, (t - 0.5) * 2)) : mix(a!, b!, t);
        return { fill };
      };
    }
    if (rule.kind === "dup") {
      const counts = new Map<string, number>();
      const key = (v: CellValue) => (typeof v === "string" ? v.trim().toLowerCase() : String(v));
      each(rule.ranges, (v) => v !== null && v !== "" && counts.set(key(v), (counts.get(key(v)) ?? 0) + 1));
      return (_r: number, _c: number, v: CellValue) => (v === null || v === "" ? null : (counts.get(key(v))! > 1) !== rule.unique ? rule.style : null);
    }
    return (r: number, c: number, v: CellValue): CfStyle | null => {
      let hit = false;
      if (rule.kind === "blank") hit = (v === null || String(v).trim() === "") !== rule.not;
      else if (rule.kind === "text") {
        const t = v === null ? "" : String(v).toLowerCase();
        const q = rule.text.toLowerCase();
        hit = rule.op === "contains" ? t.includes(q) : rule.op === "notContains" ? !t.includes(q) : rule.op === "begins" ? t.startsWith(q) : t.endsWith(q);
      } else if (rule.kind === "formula") {
        const out = calc(rule.formula, r, c);
        hit = out === true || (typeof out === "number" && out !== 0);
      } else if (rule.kind === "cell") {
        if (v === null) return null;
        const a = calc(rule.a, r, c);
        const d = cmp(v, a);
        if (d === null) return null;
        if (rule.op === "between" || rule.op === "notBetween") {
          const d2 = cmp(v, calc(rule.b ?? "", r, c));
          if (d2 === null) return null;
          hit = (d >= 0 && d2 <= 0) === (rule.op === "between");
        } else hit = rule.op === "gt" ? d > 0 : rule.op === "ge" ? d >= 0 : rule.op === "lt" ? d < 0 : rule.op === "le" ? d <= 0 : rule.op === "eq" ? d === 0 : d !== 0;
      }
      return hit ? rule.style : null;
    };
  });
  return (r, c, v) => {
    let out: CfStyle | null = null;
    rules.forEach((rule, i) => {
      if (!inRects(rule.ranges, r, c)) return;
      const s = prepared[i]!(r, c, v);
      if (s) out = { ...s, ...(out ?? {}) };
    });
    return out;
  };
}

// ---------------------------------------------------------------------------------------------
// Data validation: drop-downs, checkboxes and number or date rules

export type Validation = { id: string; ranges: Rect[]; strict: boolean } & (
  | { kind: "list"; items: string[] }
  | { kind: "listRange"; source: string }
  | { kind: "checkbox" }
  | { kind: "number" | "date"; op: CellOp; a: number; b?: number; whole?: boolean }
);

export const validationAt = (dvs: Validation[] | undefined, r: number, c: number) => dvs?.findLast((v) => inRects(v.ranges, r, c)) ?? null;

/** The choices of a drop-down; ranges are read from this sheet or another one. */
export function listOptions(v: Validation, rows: Row[], other: (sheet: string) => Row[] | undefined): string[] {
  if (v.kind === "list") return v.items;
  if (v.kind !== "listRange") return [];
  const m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(v.source);
  const src = m ? other((m[1] ?? m[2]!).replace(/''/g, "'")) : rows;
  const rect = parseRange(m ? m[3]! : v.source);
  if (!src || !rect) return [];
  const out: string[] = [];
  for (let r = rect.r1; r <= Math.min(rect.r2, src.length - 1); r++)
    for (let c = rect.c1; c <= rect.c2; c++) {
      const x = src[r]?.[c]?.v;
      if (x !== null && x !== undefined && x !== "" && !out.includes(String(x))) out.push(String(x));
    }
  return out;
}

export function isValid(v: Validation, value: CellValue, options: string[]): boolean {
  if (value === null || value === "") return true;
  if (v.kind === "checkbox") return typeof value === "boolean";
  if (v.kind === "list" || v.kind === "listRange") return options.some((o) => o.toLowerCase() === String(value).toLowerCase());
  if (typeof value !== "number") return false;
  if (v.kind === "number" && v.whole && !Number.isInteger(value)) return false;
  const { op, a, b = a } = v;
  return op === "gt" ? value > a : op === "ge" ? value >= a : op === "lt" ? value < a : op === "le" ? value <= a : op === "eq" ? value === a : op === "ne" ? value !== a : op === "between" ? value >= a && value <= b : value < a || value > b;
}

export function describeValidation(v: Validation): string {
  switch (v.kind) {
    case "list":
      return `One of: ${v.items.join(", ")}`;
    case "listRange":
      return `One of the values in ${v.source}`;
    case "checkbox":
      return "Checkbox (TRUE or FALSE)";
    default: {
      const o = CELL_OPS.find((x) => x.op === v.op)!;
      const show = (n: number | undefined) => (n === undefined ? "" : v.kind === "date" ? new Date(Date.UTC(1899, 11, 30) + n * 86_400_000).toISOString().slice(0, 10) : String(n));
      return `${v.kind === "date" ? "A date" : v.whole ? "A whole number" : "A number"} ${o.label.toLowerCase()} ${show(v.a)}${o.two ? ` and ${show(v.b)}` : ""}`;
    }
  }
}

export const newId = () => Math.random().toString(36).slice(2, 10);
