import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { SheetModel } from "./book";
import { colIndex, colLetters } from "./formula";
import { cleanStyle, newId, parseSqref, sqref, type CellOp, type CellStyle, type CfRule, type CfStyle, type Edge, type EdgeStyle, type Rect, type Validation } from "./styles";

/**
 * SheetJS Community Edition reads and writes cell values but not formatting. This module fills
 * that gap for .xlsx: it reads fonts, fills, borders, alignment, conditional formatting, data
 * validation and frozen panes straight from the file's XML, and writes them back into the file
 * SheetJS produced. Only what styles.ts models is kept; anything else is reported, never guessed.
 */

export interface SheetExtras {
  styles: Map<number, Map<number, CellStyle>>;
  cf: CfRule[];
  dv: Validation[];
  freeze?: { rows: number; cols: number };
}

export interface Extras {
  sheets: SheetExtras[];
  /** Human-readable notes about content this module can't keep. */
  dropped: string[];
}

// ---------------------------------------------------------------------------------------------
// Tiny XML helpers (the parts of SpreadsheetML used here are regular enough for this).

const unesc = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]!,
  );
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function attrs(tag: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1]!] = unesc(m[2]!);
  return o;
}

interface El {
  a: Record<string, string>;
  body: string;
  raw: string;
}

export function els(xml: string, name: string): El[] {
  const re = new RegExp(`<${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${name}>)`, "g");
  return [...xml.matchAll(re)].map((m) => ({ a: attrs(m[1] ?? ""), body: m[2] ?? "", raw: m[0] }));
}
export const el = (xml: string, name: string): El | undefined => els(xml, name)[0];
/** Drops namespace prefixes from element names (some writers use <x:row> and the like). */
const plain = (xml: string) => xml.replace(/<(\/?)[A-Za-z][\w.-]*:(?=[A-Za-z])/g, "<$1");

// ---------------------------------------------------------------------------------------------
// Colours

const INDEXED = [
  "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF", "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF",
  "800000", "008000", "000080", "808000", "800080", "008080", "C0C0C0", "808080", "9999FF", "993366", "FFFFCC", "CCFFFF", "660066", "FF8080", "0066CC", "CCCCFF",
  "000080", "FF00FF", "FFFF00", "00FFFF", "800080", "800000", "008080", "0000FF", "00CCFF", "CCFFFF", "CCFFCC", "FFFF99", "99CCFF", "FF99CC", "CC99FF", "FFCC99",
  "3366FF", "33CCCC", "99CC00", "FFCC00", "FF9900", "FF6600", "666699", "969696", "003366", "339966", "003300", "333300", "993300", "993366", "333399", "333333",
];
const OFFICE_THEME = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];

function readTheme(xml: string | undefined): string[] {
  if (!xml) return OFFICE_THEME;
  const scheme = el(plain(xml), "clrScheme")?.body;
  if (!scheme) return OFFICE_THEME;
  const pick = (name: string) => {
    const b = el(scheme, name)?.body ?? "";
    return el(b, "srgbClr")?.a.val ?? el(b, "sysClr")?.a.lastClr ?? null;
  };
  // The file lists dk1, lt1, dk2, lt2; colour indexes swap each pair.
  const order = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"];
  return order.map((n, i) => pick(n) ?? OFFICE_THEME[i]!);
}

function colour(a: Record<string, string> | undefined, theme: string[]): string | undefined {
  if (!a || a.auto === "1") return undefined;
  let hex: string | undefined;
  if (a.rgb) hex = a.rgb.length === 8 ? a.rgb.slice(2) : a.rgb;
  else if (a.theme !== undefined) hex = theme[Number(a.theme)];
  else if (a.indexed !== undefined) hex = Number(a.indexed) >= 64 ? undefined : INDEXED[Number(a.indexed)];
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  const tint = Number(a.tint ?? 0);
  if (tint) {
    hex = [0, 2, 4]
      .map((i) => {
        const v = parseInt(hex!.slice(i, i + 2), 16);
        return Math.round(tint > 0 ? v + (255 - v) * tint : v * (1 + tint))
          .toString(16)
          .padStart(2, "0");
      })
      .join("");
  }
  return `#${hex.toUpperCase()}`;
}

export const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;

// ---------------------------------------------------------------------------------------------
// Reading

interface FontInfo {
  b: boolean;
  i: boolean;
  u: boolean;
  s: boolean;
  sz?: number;
  name?: string;
  color?: string;
}

function readFont(body: string, theme: string[]): FontInfo {
  const on = (n: string) => {
    const x = el(body, n);
    return !!x && x.a.val !== "0" && x.a.val !== "false" && x.a.val !== "none";
  };
  const sz = el(body, "sz")?.a.val;
  return { b: on("b"), i: on("i"), u: on("u"), s: on("strike"), ...(sz ? { sz: Number(sz) } : {}), ...(el(body, "name")?.a.val ? { name: el(body, "name")!.a.val } : {}), ...(colour(el(body, "color")?.a, theme) ? { color: colour(el(body, "color")?.a, theme) } : {}) };
}

const EDGES: EdgeStyle[] = ["thin", "medium", "thick", "dashed", "dotted", "double"];
function readEdge(body: string, side: string, theme: string[]): Edge | undefined {
  const x = el(body, side);
  if (!x?.a.style || x.a.style === "none") return undefined;
  const w = (EDGES as string[]).includes(x.a.style) ? (x.a.style as EdgeStyle) : x.a.style.startsWith("medium") ? "medium" : x.a.style.includes("ash") ? "dashed" : "thin";
  const c = colour(el(x.body, "color")?.a, theme);
  return { w, ...(c ? { c } : {}) };
}

function readStyles(xml: string | undefined, theme: string[]) {
  if (!xml) return { xf: [] as (CellStyle | undefined)[], dxf: [] as CfStyle[] };
  const x = plain(xml);
  const fonts = els(el(x, "fonts")?.body ?? "", "font").map((f) => readFont(f.body, theme));
  const base = fonts[0];
  const fills = els(el(x, "fills")?.body ?? "", "fill").map((f) => {
    const p = el(f.body, "patternFill");
    if (!p || !p.a.patternType || p.a.patternType === "none" || p.a.patternType === "gray125") return undefined;
    return colour(el(p.body, "fgColor")?.a, theme) ?? colour(el(p.body, "bgColor")?.a, theme);
  });
  const borders = els(el(x, "borders")?.body ?? "", "border").map((b) => {
    const bd = { l: readEdge(b.body, "left", theme), r: readEdge(b.body, "right", theme), t: readEdge(b.body, "top", theme), b: readEdge(b.body, "bottom", theme) };
    return Object.values(bd).some(Boolean) ? bd : undefined;
  });
  const xf = els(el(x, "cellXfs")?.body ?? "", "xf").map(({ a, body }) => {
    const f = fonts[Number(a.fontId ?? 0)];
    const al = el(body, "alignment")?.a ?? {};
    const st: CellStyle = {};
    if (f) {
      if (f.b) st.b = true;
      if (f.i) st.i = true;
      if (f.u) st.u = true;
      if (f.s) st.s = true;
      if (f.sz && f.sz !== (base?.sz ?? 11)) st.sz = f.sz;
      if (f.name && f.name !== base?.name) st.font = f.name;
      if (f.color && f.color !== base?.color && f.color !== "#000000") st.color = f.color;
    }
    const fill = fills[Number(a.fillId ?? 0)];
    if (fill) st.fill = fill;
    const bd = borders[Number(a.borderId ?? 0)];
    if (bd) st.bd = bd;
    const h = al.horizontal;
    if (h === "left" || h === "right") st.h = h;
    if (h === "center" || h === "centerContinuous") st.h = "center";
    if (al.vertical === "top") st.v = "top";
    if (al.vertical === "center") st.v = "middle";
    if (al.wrapText === "1" || al.wrapText === "true") st.wrap = true;
    return cleanStyle(st);
  });
  const dxf = els(el(x, "dxfs")?.body ?? "", "dxf").map(({ body }) => {
    const f = el(body, "font");
    const p = el(el(body, "fill")?.body ?? "", "patternFill");
    const st: CfStyle = {};
    if (f) {
      const fi = readFont(f.body, theme);
      if (fi.b) st.b = true;
      if (fi.i) st.i = true;
      if (fi.u) st.u = true;
      if (fi.s) st.s = true;
      if (fi.color) st.color = fi.color;
    }
    const fill = p ? (colour(el(p.body, "bgColor")?.a, theme) ?? colour(el(p.body, "fgColor")?.a, theme)) : undefined;
    if (fill) st.fill = fill;
    return st;
  });
  return { xf, dxf };
}

const OPS: Record<string, CellOp> = { greaterThan: "gt", greaterThanOrEqual: "ge", lessThan: "lt", lessThanOrEqual: "le", equal: "eq", notEqual: "ne", between: "between", notBetween: "notBetween" };
const OPS_BACK = Object.fromEntries(Object.entries(OPS).map(([k, v]) => [v, k])) as Record<CellOp, string>;

export function readCf(xml: string, dxf: CfStyle[], dropped: (what: string) => void): CfRule[] {
  const out: { p: number; rule: CfRule }[] = [];
  for (const block of els(xml, "conditionalFormatting")) {
    const ranges = parseSqref(block.a.sqref ?? "");
    if (!ranges.length) continue;
    for (const { a, body } of els(block.body, "cfRule")) {
      const style = dxf[Number(a.dxfId ?? -1)] ?? {};
      const formulas = els(body, "formula").map((f) => unesc(f.body));
      const base = { id: newId(), ranges };
      let rule: CfRule | null = null;
      if (a.type === "cellIs" && a.operator && OPS[a.operator] && formulas[0] !== undefined) rule = { ...base, kind: "cell", op: OPS[a.operator]!, a: formulas[0], ...(formulas[1] !== undefined ? { b: formulas[1] } : {}), style };
      else if ((a.type === "containsText" || a.type === "notContainsText" || a.type === "beginsWith" || a.type === "endsWith") && a.text !== undefined)
        rule = { ...base, kind: "text", op: a.type === "containsText" ? "contains" : a.type === "notContainsText" ? "notContains" : a.type === "beginsWith" ? "begins" : "ends", text: a.text, style };
      else if (a.type === "containsBlanks" || a.type === "notContainsBlanks") rule = { ...base, kind: "blank", not: a.type === "notContainsBlanks", style };
      else if (a.type === "expression" && formulas[0]) rule = { ...base, kind: "formula", formula: formulas[0], style };
      else if (a.type === "duplicateValues" || a.type === "uniqueValues") rule = { ...base, kind: "dup", unique: a.type === "uniqueValues", style };
      else if (a.type === "colorScale") {
        const cs = el(body, "colorScale")?.body ?? "";
        const kinds = els(cs, "cfvo").map((v) => v.a.type);
        const colors = els(cs, "color").map((c) => colour(c.a, OFFICE_THEME));
        const ok = kinds[0] === "min" && kinds.at(-1) === "max" && (kinds.length === 2 || (kinds.length === 3 && (kinds[1] === "percentile" || kinds[1] === "percent")));
        if (ok && colors.every(Boolean)) rule = { ...base, kind: "scale", colors: colors as string[] };
      }
      if (rule) out.push({ p: Number(a.priority ?? 999), rule });
      else dropped(a.type === "dataBar" ? "data bars" : a.type === "iconSet" ? "icon sets" : "conditional formatting rules of a kind Crate doesn't support");
    }
  }
  return out.sort((x, y) => x.p - y.p).map((x) => x.rule);
}

export function readDv(xml: string, dropped: (what: string) => void): Validation[] {
  const out: Validation[] = [];
  for (const { a, body } of els(el(xml, "dataValidations")?.body ?? "", "dataValidation")) {
    const ranges = parseSqref(a.sqref ?? "");
    const f1 = unesc(el(body, "formula1")?.body ?? "").replace(/^=/, "");
    const f2 = unesc(el(body, "formula2")?.body ?? "").replace(/^=/, "");
    const strict = (a.showErrorMessage === "1" || a.showErrorMessage === "true") && (a.errorStyle ?? "stop") === "stop";
    const base = { id: newId(), ranges, strict };
    if (!ranges.length) continue;
    if (a.type === "list") {
      if (f1.startsWith('"')) {
        const items = f1.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean);
        if (items.length === 2 && items.map((s) => s.toUpperCase()).sort().join() === "FALSE,TRUE") out.push({ ...base, kind: "checkbox" });
        else out.push({ ...base, kind: "list", items });
      } else if (f1) out.push({ ...base, kind: "listRange", source: f1 });
      continue;
    }
    if ((a.type === "whole" || a.type === "decimal" || a.type === "date") && Number.isFinite(Number(f1)) && f1 !== "") {
      const op = OPS[a.operator ?? "between"] ?? "between";
      const two = op === "between" || op === "notBetween";
      if (two && !Number.isFinite(Number(f2))) {
        dropped("input rules that use formulas");
        continue;
      }
      out.push({ ...base, kind: a.type === "date" ? "date" : "number", op, a: Number(f1), ...(two ? { b: Number(f2) } : {}), ...(a.type === "whole" ? { whole: true } : {}) });
      continue;
    }
    dropped(a.type ? `input rules of type “${a.type}”` : "input rules that use formulas");
  }
  return out;
}

/** Reads formatting and rules from an .xlsx file, sheet by sheet in workbook order. */
export function readExtras(bytes: Uint8Array): Extras {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|theme\/theme\d*\.xml|worksheets\/[^/]+\.xml)$/i.test(f.name) });
  } catch {
    return { sheets: [], dropped: [] };
  }
  const text = (p: string) => (files[p] ? strFromU8(files[p]!) : undefined);
  const wb = plain(text("xl/workbook.xml") ?? "");
  const rels = new Map(els(plain(text("xl/_rels/workbook.xml.rels") ?? ""), "Relationship").map((r) => [r.a.Id, r.a.Target ?? ""]));
  const target = (t: string) => (t.startsWith("/") ? t.slice(1) : `xl/${t}`).replace(/\/\.\//g, "/");
  const themePath = [...rels.values()].find((t) => /theme/i.test(t));
  const theme = readTheme(themePath ? text(target(themePath)) : undefined);
  const { xf, dxf } = readStyles(text("xl/styles.xml"), theme);
  const notes = new Map<string, number>();
  const dropped = (what: string) => notes.set(what, (notes.get(what) ?? 0) + 1);

  const sheets = els(el(wb, "sheets")?.body ?? "", "sheet").map((s): SheetExtras => {
    const path = target(rels.get(s.a["r:id"] ?? "") ?? "");
    const raw = text(path) ?? "";
    if (/<x14:dataValidation\b/.test(raw)) dropped("drop-down lists stored in Excel's newer extension format");
    if (/<x14:conditionalFormatting\b/.test(raw)) dropped("conditional formatting stored in Excel's newer extension format");
    const xml = plain(raw.replace(/<extLst\b[\s\S]*?<\/extLst>/g, ""));
    const styles = new Map<number, Map<number, CellStyle>>();
    for (const m of xml.matchAll(/<c\b([^>]*?)\/?>/g)) {
      const a = attrs(m[1]!);
      const st = a.s ? xf[Number(a.s)] : undefined;
      const ref = a.r ? /^([A-Z]+)(\d+)$/.exec(a.r) : null;
      if (!st || !ref) continue;
      const r = Number(ref[2]) - 1;
      if (!styles.has(r)) styles.set(r, new Map());
      styles.get(r)!.set(colIndex(ref[1]!), st);
    }
    const pane = el(el(xml, "sheetView")?.body ?? "", "pane")?.a;
    const frozen = pane && (pane.state === "frozen" || pane.state === "frozenSplit");
    return {
      styles,
      cf: readCf(xml, dxf, dropped),
      dv: readDv(xml, dropped),
      ...(frozen ? { freeze: { rows: Number(pane.ySplit ?? 0), cols: Number(pane.xSplit ?? 0) } } : {}),
    };
  });
  return { sheets, dropped: [...notes].map(([what, n]) => (n > 1 ? `${n} ${what}` : what)) };
}

// ---------------------------------------------------------------------------------------------
// Writing

export const fontXml = (st: CfStyle & { sz?: number; font?: string }, dxf = false) =>
  `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}${st.s ? "<strike/>" : ""}${st.u ? '<u/>' : ""}${dxf ? "" : `<sz val="${st.sz ?? 11}"/>`}${st.color ? `<color rgb="${argb(st.color)}"/>` : dxf ? "" : '<color theme="1"/>'}${dxf ? "" : `<name val="${esc(st.font ?? "Calibri")}"/><family val="2"/>`}${!dxf && !st.font ? '<scheme val="minor"/>' : ""}</font>`;
export const edgeXml = (side: string, e: Edge | undefined) => (e ? `<${side} style="${e.w}">${e.c ? `<color rgb="${argb(e.c)}"/>` : '<color auto="1"/>'}</${side}>` : `<${side}/>`);

/** Puts `body` in place of the element `name`, or before the first of `before` when it's missing. */
function setSection(xml: string, name: string, body: string, before: string[]): string {
  const re = new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`);
  if (re.test(xml)) return xml.replace(re, body);
  for (const b of before) {
    const i = xml.indexOf(`<${b}`);
    if (i >= 0) return xml.slice(0, i) + body + xml.slice(i);
  }
  return xml.replace("</worksheet>", `${body}</worksheet>`);
}

const AFTER_SHEETDATA = ["hyperlinks", "printOptions", "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks", "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing", "legacyDrawing", "legacyDrawingHF", "picture", "oleObjects", "controls", "webPublishItems", "tableParts", "extLst"];

/** The cell's top-left reference for the formulas Excel stores with text rules. */
const topLeft = (rects: Rect[]) => `${colLetters(rects[0]?.c1 ?? 0)}${(rects[0]?.r1 ?? 0) + 1}`;
const quote = (t: string) => `"${t.replace(/"/g, '""')}"`;

export function cfXml(rules: CfRule[], dxfId: (s: CfStyle) => number): string {
  return rules
    .map((rule, i) => {
      const p = `priority="${i + 1}"`;
      const a1 = topLeft(rule.ranges);
      let inner = "";
      switch (rule.kind) {
        case "cell":
          inner = `<cfRule type="cellIs" dxfId="${dxfId(rule.style)}" ${p} operator="${OPS_BACK[rule.op]}"><formula>${esc(rule.a)}</formula>${rule.b !== undefined && (rule.op === "between" || rule.op === "notBetween") ? `<formula>${esc(rule.b)}</formula>` : ""}</cfRule>`;
          break;
        case "text": {
          const t = quote(rule.text);
          const [type, f] =
            rule.op === "contains" ? ["containsText", `NOT(ISERROR(SEARCH(${t},${a1})))`] : rule.op === "notContains" ? ["notContainsText", `ISERROR(SEARCH(${t},${a1}))`] : rule.op === "begins" ? ["beginsWith", `LEFT(${a1},LEN(${t}))=${t}`] : ["endsWith", `RIGHT(${a1},LEN(${t}))=${t}`];
          inner = `<cfRule type="${type}" dxfId="${dxfId(rule.style)}" ${p} operator="${type === "notContainsText" ? "notContains" : type}" text="${esc(rule.text)}"><formula>${esc(f)}</formula></cfRule>`;
          break;
        }
        case "blank":
          inner = `<cfRule type="${rule.not ? "notContainsBlanks" : "containsBlanks"}" dxfId="${dxfId(rule.style)}" ${p}><formula>${rule.not ? `LEN(TRIM(${a1}))&gt;0` : `LEN(TRIM(${a1}))=0`}</formula></cfRule>`;
          break;
        case "formula":
          inner = `<cfRule type="expression" dxfId="${dxfId(rule.style)}" ${p}><formula>${esc(rule.formula)}</formula></cfRule>`;
          break;
        case "dup":
          inner = `<cfRule type="${rule.unique ? "uniqueValues" : "duplicateValues"}" dxfId="${dxfId(rule.style)}" ${p}/>`;
          break;
        case "scale":
          inner = `<cfRule type="colorScale" ${p}><colorScale><cfvo type="min"/>${rule.colors.length === 3 ? '<cfvo type="percentile" val="50"/>' : ""}<cfvo type="max"/>${rule.colors.map((c) => `<color rgb="${argb(c)}"/>`).join("")}</colorScale></cfRule>`;
          break;
      }
      return `<conditionalFormatting sqref="${sqref(rule.ranges)}">${inner}</conditionalFormatting>`;
    })
    .join("");
}

export function dvXml(dvs: Validation[]): string {
  const items = dvs.map((v) => {
    const err = v.strict ? ' showErrorMessage="1"' : ' showErrorMessage="1" errorStyle="warning"';
    const head = (type: string, extra = "") => `<dataValidation type="${type}"${extra} allowBlank="1" showInputMessage="1"${err} sqref="${sqref(v.ranges)}">`;
    switch (v.kind) {
      case "checkbox":
        return `${head("list")}<formula1>"TRUE,FALSE"</formula1></dataValidation>`;
      case "list":
        return `${head("list")}<formula1>${esc(`"${v.items.map((s) => s.replace(/[",]/g, "")).join(",")}"`)}</formula1></dataValidation>`;
      case "listRange":
        return `${head("list")}<formula1>${esc(v.source)}</formula1></dataValidation>`;
      default: {
        const two = v.op === "between" || v.op === "notBetween";
        return `${head(v.kind === "date" ? "date" : v.whole ? "whole" : "decimal", ` operator="${OPS_BACK[v.op]}"`)}<formula1>${v.a}</formula1>${two ? `<formula2>${v.b ?? v.a}</formula2>` : ""}</dataValidation>`;
      }
    }
  });
  return items.length ? `<dataValidations count="${items.length}">${items.join("")}</dataValidations>` : "";
}

export const stable = (x: unknown): string => (x && typeof x === "object" ? `{${Object.keys(x).sort().map((k) => `${k}:${stable((x as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(x));

/**
 * Adds formatting, conditional formatting, validation and frozen panes to an .xlsx SheetJS wrote
 * for `sheets`. The file comes back unchanged when none of them are used.
 */
export function patchXlsx(out: Uint8Array, sheets: SheetModel[]): Uint8Array {
  const used = sheets.some((s) => s.cf?.length || s.dv?.length || s.freeze || s.rows.some((r) => r.some((c) => c?.st)));
  if (!used) return out;
  const files = unzipSync(out);
  const stylesXml = strFromU8(files["xl/styles.xml"]!);
  const oldXfs = els(el(stylesXml, "cellXfs")?.body ?? "", "xf");
  const numFmtOf = (s: number) => oldXfs[s]?.a.numFmtId ?? "0";

  const fonts: string[] = [fontXml({})];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  const xfs = oldXfs.map((x) => x.raw);
  const dxfs: string[] = [];
  const index = (list: string[], xml: string) => {
    const i = list.indexOf(xml);
    return i >= 0 ? i : list.push(xml) - 1;
  };
  const xfKey = new Map<string, number>();
  const xfFor = (oldS: number, st: CellStyle) => {
    const numFmtId = numFmtOf(oldS);
    const key = `${numFmtId}|${stable(st)}`;
    const hit = xfKey.get(key);
    if (hit !== undefined) return hit;
    const fontId = st.b || st.i || st.u || st.s || st.sz || st.font || st.color ? index(fonts, fontXml(st)) : 0;
    const fillId = st.fill ? index(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${argb(st.fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const borderId = st.bd && Object.values(st.bd).some(Boolean) ? index(borders, `<border>${edgeXml("left", st.bd.l)}${edgeXml("right", st.bd.r)}${edgeXml("top", st.bd.t)}${edgeXml("bottom", st.bd.b)}<diagonal/></border>`) : 0;
    const al = [st.h ? `horizontal="${st.h}"` : "", st.v ? `vertical="${st.v === "middle" ? "center" : st.v}"` : "", st.wrap ? 'wrapText="1"' : ""].filter(Boolean).join(" ");
    const xml = `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1"${fontId ? ' applyFont="1"' : ""}${fillId ? ' applyFill="1"' : ""}${borderId ? ' applyBorder="1"' : ""}${al ? ' applyAlignment="1">' + `<alignment ${al}/></xf>` : "/>"}`;
    const i = xfs.push(xml) - 1;
    xfKey.set(key, i);
    return i;
  };
  const dxfId = (s: CfStyle) =>
    index(dxfs, `<dxf>${s.b || s.i || s.u || s.s || s.color ? fontXml(s, true) : ""}${s.fill ? `<fill><patternFill patternType="solid"><bgColor rgb="${argb(s.fill)}"/></patternFill></fill>` : ""}</dxf>`);

  sheets.forEach((sheet, si) => {
    const path = `xl/worksheets/sheet${si + 1}.xml`;
    if (!files[path]) return;
    let xml = strFromU8(files[path]);
    const styled = sheet.rows.some((r) => r.some((c) => c?.st));
    if (styled) {
      const data = el(xml, "sheetData");
      const rowsXml = new Map<number, { attrs: string; cells: Map<number, string> }>();
      for (const row of els(data?.body ?? "", "row")) {
        const n = Number(row.a.r);
        const cells = new Map<number, string>();
        for (const m of row.body.matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
          const ref = /\br="([A-Z]+)\d+"/.exec(m[0]);
          if (ref) cells.set(colIndex(ref[1]!), m[0]);
        }
        rowsXml.set(n, { attrs: (/^<row\b([^>]*?)\/?>/.exec(row.raw)?.[1] ?? "").replace(/\s*spans="[^"]*"/, ""), cells });
      }
      sheet.rows.forEach((row, r) =>
        row.forEach((cell, c) => {
          if (!cell?.st) return;
          let entry = rowsXml.get(r + 1);
          if (!entry) rowsXml.set(r + 1, (entry = { attrs: ` r="${r + 1}"`, cells: new Map() }));
          const ref = `${colLetters(c)}${r + 1}`;
          const existing = entry.cells.get(c) ?? `<c r="${ref}"/>`;
          const oldS = Number(/\bs="(\d+)"/.exec(existing)?.[1] ?? 0);
          const s = xfFor(oldS, cell.st);
          const open = /^<c\b[^>]*?(\/?)>/.exec(existing)!;
          const tag = open[0].replace(/\s+s="\d+"/, "").replace(/^<c\b/, `<c s="${s}"`);
          entry.cells.set(c, tag + existing.slice(open[0].length));
        }),
      );
      const body = [...rowsXml.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, { attrs: at, cells }]) => `<row${at}>${[...cells.entries()].sort((a, b) => a[0] - b[0]).map(([, x]) => x).join("")}</row>`)
        .join("");
      xml = xml.replace(/<sheetData\b[^>]*?(?:\/>|>[\s\S]*?<\/sheetData>)/, `<sheetData>${body}</sheetData>`);
    }
    if (sheet.freeze && (sheet.freeze.rows || sheet.freeze.cols)) {
      const { rows: fr, cols: fc } = sheet.freeze;
      const pane = `<pane${fc ? ` xSplit="${fc}"` : ""}${fr ? ` ySplit="${fr}"` : ""} topLeftCell="${colLetters(fc)}${fr + 1}" activePane="${fr && fc ? "bottomRight" : fr ? "bottomLeft" : "topRight"}" state="frozen"/>`;
      const view = `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>`;
      xml = setSection(xml, "sheetViews", view, ["sheetFormatPr", "cols", "sheetData"]);
    }
    const extra = cfXml(sheet.cf ?? [], dxfId) + dvXml(sheet.dv ?? []);
    if (extra) {
      const i = AFTER_SHEETDATA.map((b) => xml.indexOf(`<${b}`)).filter((x) => x >= 0).sort((a, b) => a - b)[0] ?? xml.indexOf("</worksheet>");
      xml = xml.slice(0, i) + extra + xml.slice(i);
    }
    files[path] = strToU8(xml);
  });

  let styles = stylesXml;
  const section = (name: string, child: string, list: string[]) => {
    const body = `<${name} count="${list.length}">${list.join("")}</${name}>`;
    const re = new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`);
    styles = styles.replace(re, body);
    void child;
  };
  section("fonts", "font", fonts);
  section("fills", "fill", fills);
  section("borders", "border", borders);
  section("cellXfs", "xf", xfs);
  section("dxfs", "dxf", dxfs);
  files["xl/styles.xml"] = strToU8(styles);
  return zipSync(files, { level: 6 });
}

/** Attaches extras read from the file to the sheet models (same order as the workbook). */
export function applyExtras(sheets: SheetModel[], extras: Extras): SheetModel[] {
  return sheets.map((s, i) => {
    const x = extras.sheets[i];
    if (!x) return s;
    const rows = x.styles.size
      ? s.rows.map((row, r) => {
          const styles = x.styles.get(r);
          if (!styles) return row;
          const copy = row.slice();
          for (const [c, st] of styles) {
            while (copy.length <= c) copy.push(null);
            copy[c] = copy[c] ? { ...copy[c]!, st } : { v: null, st };
          }
          return copy;
        })
      : s.rows;
    // Styled cells can sit below the last row with values.
    const extraRows = [...x.styles.keys()].filter((r) => r >= rows.length);
    const all = rows.slice();
    for (const r of extraRows.sort((a, b) => a - b)) {
      while (all.length <= r) all.push([]);
      const row: (typeof all)[number] = [];
      for (const [c, st] of x.styles.get(r)!) {
        while (row.length < c) row.push(null);
        row[c] = { v: null, st };
      }
      all[r] = row;
    }
    return { ...s, rows: all, ...(x.cf.length ? { cf: x.cf } : {}), ...(x.dv.length ? { dv: x.dv } : {}), ...(x.freeze ? { freeze: x.freeze } : {}) };
  });
}
