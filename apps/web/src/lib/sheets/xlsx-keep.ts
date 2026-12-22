/**
 * Saves an edited Excel workbook into the original file.
 *
 * Everything starts from the original package. In each sheet, a cell that is as it was opened is
 * written back exactly as Excel stored it; only changed cells, and the few parts that describe where
 * cells are, are rewritten. So pivot tables, tables, charts, pictures, macros, protection, row
 * heights and anything else Crate doesn't show stay in the file.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import * as XLSX from "xlsx";
import type { BookModel, Cell, SheetModel } from "./book";
import { colIndex, colLetters, shiftFormula } from "./formula";
import { argb, cfXml, dvXml, edgeXml, el, els, esc, fontXml, readCf, readDv, stable } from "./ooxml";
import { shiftRects, parseSqref, sqref, type CellStyle, type CfStyle } from "./styles";

type Files = Record<string, Uint8Array<ArrayBufferLike>>;
export interface Move {
  axis: "row" | "col";
  at: number;
  count: number;
}

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** The order Excel requires inside a worksheet. */
const ORDER = "sheetPr dimension sheetViews sheetFormatPr cols sheetData sheetCalcPr sheetProtection protectedRanges scenarios autoFilter sortState dataConsolidate customSheetViews mergeCells phoneticPr conditionalFormatting dataValidations hyperlinks printOptions pageMargins pageSetup headerFooter rowBreaks colBreaks customProperties cellWatches ignoredErrors smartTags drawing legacyDrawing legacyDrawingHF picture oleObjects controls webPublishItems tableParts extLst".split(" ");
const ERRORS = /^#(DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|NULL!)$/;
/** Functions newer than the file format, which Excel stores with a prefix. */
const NEWER = /(?<![\w.])(XLOOKUP|XMATCH|TEXTJOIN|CONCAT|IFS|SWITCH|MAXIFS|MINIFS|IFNA|XOR|DAYS|UNICHAR|UNICODE|TEXTBEFORE|TEXTAFTER|ISOWEEKNUM|NUMBERVALUE|BASE|DECIMAL|ARABIC|SEC|CSC|COT|PDURATION|RRI|PERMUTATIONA|CEILING\.MATH|FLOOR\.MATH|FORECAST\.LINEAR|STDEV\.[SP]|VAR\.[SP]|RANK\.(?:EQ|AVG)|MODE\.SNGL|PERCENTILE\.(?:INC|EXC)|QUARTILE\.(?:INC|EXC)|PERCENTRANK\.INC|COVARIANCE\.[SP]|NORM\.(?:DIST|INV)|NORM\.S\.(?:DIST|INV)|BINOM\.DIST|POISSON\.DIST|EXPON\.DIST|CONFIDENCE\.NORM)(?=\()/gi;
export const storedFormula = (f: string) => f.split(/("(?:[^"]|"")*")/).map((s, i) => (i % 2 ? s : s.replace(NEWER, (n) => `_xlfn.${n.toUpperCase()}`))).join("");

// eslint-disable-next-line no-control-regex
const clean = (s: string) => esc(s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ""));
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const setAttr = (tag: string, name: string, value: string) => (attr(tag, name) === null ? tag.replace(/\s*(\/?)>$/, ` ${name}="${value}"$1>`) : tag.replace(new RegExp(`(\\s)${name}="[^"]*"`), `$1${name}="${value}"`));
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const dir = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
const relsOf = (p: string) => `${dir(p)}_rels/${p.slice(p.lastIndexOf("/") + 1)}.rels`;
function resolve(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const out: string[] = [];
  for (const s of (dir(from) + target).split("/")) {
    if (s === "..") out.pop();
    else if (s !== ".") out.push(s);
  }
  return out.join("/");
}

const moveIndex = (i: number, m: Move): number | null => (m.count > 0 ? (i >= m.at ? i + m.count : i) : i < m.at ? i : i < m.at - m.count ? null : i + m.count);
const follow = (moves: Move[], axis: Move["axis"]) => {
  const own = moves.filter((m) => m.axis === axis);
  return (i: number) => own.reduce<number | null>((x, m) => (x === null ? null : moveIndex(x, m)), i);
};
/** "A1:C9" or several of them, after rows and columns moved; empty when nothing is left. */
const moveSqref = (ref: string, moves: Move[]) => sqref(moves.reduce((r, m) => shiftRects(r, m.axis, m.at, m.count), parseSqref(ref)));

const sameCell = (a: Cell | null | undefined, b: Cell | null | undefined): boolean => {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  return a.v === b.v && a.f === b.f && a.z === b.z && (a.st === b.st || stable(a.st ?? {}) === stable(b.st ?? {}));
};
const extra = (c: Cell | null | undefined, k: "c" | "l") => (c?.[k] ? JSON.stringify(c[k]) : "");

/** Whether this workbook is written the usual way, so its cells can be replaced in place. */
export function canKeep(files: Files): boolean {
  const parts = Object.keys(files).filter((k) => /^xl\/worksheets\/[^/]+\.xml$/i.test(k));
  return parts.length > 0 && !!files["xl/styles.xml"] && !!files["xl/workbook.xml"] && parts.every((k) => /<worksheet[\s>]/.test(strFromU8(files[k]!.subarray(0, 4000)))) && /<cellXfs\b/.test(strFromU8(files["xl/styles.xml"]!)) && /<workbook[\s>]/.test(strFromU8(files["xl/workbook.xml"]!.subarray(0, 4000)));
}

/** Sheets where adding or removing rows and columns would break something, and what. */
export function fixedSheets(files: Files): Record<string, string> {
  const out: Record<string, string> = {};
  const pkg = openPackage(files);
  for (const s of pkg.sheets) if (pkg.relations(s.part).some((r) => r.type.endsWith("/pivotTable"))) out[s.name] = "a pivot table";
  return out;
}

/** Sheets that hold only a chart, a macro or a dialog. Crate doesn't list them; they stay in the file. */
export const unseenSheets = (files: Files): string[] => openPackage(files).sheets.filter((s) => !/worksheets\//.test(s.part)).map((s) => s.name);

function openPackage(files: Files) {
  const text = (p: string) => (files[p] ? strFromU8(files[p]!) : "");
  const relations = (part: string) =>
    [...text(relsOf(part)).matchAll(/<Relationship\b[^>]*>/g)].map((m) => ({ id: attr(m[0], "Id") ?? "", type: attr(m[0], "Type") ?? "", target: attr(m[0], "TargetMode") === "External" ? (attr(m[0], "Target") ?? "") : resolve(part, attr(m[0], "Target") ?? ""), raw: m[0] }));
  const rels = new Map(relations("xl/workbook.xml").map((r) => [r.id, r]));
  const sheets = [...text("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const rel = rels.get(attr(m[0], "r:id") ?? "");
    return { name: unesc(attr(m[0], "name") ?? ""), tag: m[0], part: rel?.target ?? "", rel };
  });
  return { text, relations, sheets };
}

export function saveInPlace(bytes: Uint8Array, opened: SheetModel[], model: BookModel, id: string): Uint8Array {
  const files: Files = unzipSync(bytes);
  const { text, relations, sheets: old } = openPackage(files);
  let types = text("[Content_Types].xml");
  let workbook = text("xl/workbook.xml");
  const put = (p: string, s: string) => (files[p] = strToU8(s));
  const addType = (part: string, type: string) => {
    if (!types.includes(`PartName="/${part}"`)) types = types.replace("</Types>", `<Override PartName="/${part}" ContentType="${type}"/></Types>`);
  };
  let relSeq = 0;
  const addRel = (part: string, type: string, target: string, external = false) => {
    const p = relsOf(part);
    let x = text(p) || `${HEAD}<Relationships xmlns="${PKG}"></Relationships>`;
    if (/<Relationships\b[^>]*\/>/.test(x)) x = x.replace(/<Relationships\b([^>]*)\/>/, "<Relationships$1></Relationships>");
    let rid: string;
    do rid = `rIdCr${++relSeq}`;
    while (x.includes(`Id="${rid}"`));
    put(p, x.replace("</Relationships>", `<Relationship Id="${rid}" Type="${REL}/${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ""}/></Relationships>`));
    return rid;
  };

  /* ---------- Styles ---------- */
  let styles = text("xl/styles.xml");
  const list = (name: string, child: string) => {
    const items = els(el(styles, name)?.body ?? "", child).map((x) => x.raw);
    const was = items.length;
    return {
      items,
      add: (xml: string) => {
        const i = items.indexOf(xml);
        return i >= 0 ? i : items.push(xml) - 1;
      },
      write: (before: string) => {
        if (items.length === was) return;
        const now = `<${name} count="${items.length}">${items.join("")}</${name}>`;
        const re = new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`);
        styles = re.test(styles) ? styles.replace(re, () => now) : styles.replace(new RegExp(`<${before}\\b|</styleSheet>`), (m) => now + m);
      },
    };
  };
  const fonts = list("fonts", "font");
  const fills = list("fills", "fill");
  const borders = list("borders", "border");
  const xfs = list("cellXfs", "xf");
  const dxfs = list("dxfs", "dxf");
  const numFmts = list("numFmts", "numFmt");
  const builtin = XLSX.SSF.get_table() as Record<number, string>;
  const formatId = (z: string | undefined) => {
    if (!z) return 0;
    for (let i = 1; i < 50; i++) if (builtin[i] === z) return i;
    const own = numFmts.items.find((x) => unesc(attr(x.slice(0, -1), "formatCode") ?? "") === z);
    if (own) return Number(attr(own.slice(0, -1), "numFmtId"));
    const next = Math.max(163, ...numFmts.items.map((x) => Number(attr(x.slice(0, -1), "numFmtId")) || 0)) + 1;
    numFmts.add(`<numFmt numFmtId="${next}" formatCode="${esc(z)}"/>`);
    return next;
  };
  const dxfId = (s: CfStyle) => dxfs.add(`<dxf>${s.b || s.i || s.u || s.s || s.color ? fontXml(s, true) : ""}${s.fill ? `<fill><patternFill patternType="solid"><bgColor rgb="${argb(s.fill)}"/></patternFill></fill>` : ""}</dxf>`);
  const lookOf = (c: Cell | null | undefined) => `${c?.z ?? ""}|${stable(c?.st ?? {})}`;
  /** A look that's already in the file keeps the file's own style, with the details Crate doesn't show. */
  const known = new Map<string, number>();
  const styleFor = (cell: Cell, was: Cell | null | undefined, s: number): number => {
    if (lookOf(cell) === lookOf(was)) return s;
    const key = lookOf(cell);
    const hit = known.get(key);
    if (hit !== undefined) return hit;
    const st: CellStyle = cell.st ?? {};
    const prev: CellStyle = was?.st ?? {};
    const base = xfs.items[s] ?? xfs.items[0] ?? "<xf/>";
    let tag = /^<xf\b[^>]*>/.exec(base)![0].replace(/\s*\/?>$/, ">");
    const part = (names: (keyof CellStyle)[]) => stable(Object.fromEntries(names.map((n) => [n, st[n] ?? null]))) !== stable(Object.fromEntries(names.map((n) => [n, prev[n] ?? null])));
    if ((cell.z ?? "") !== (was?.z ?? "")) tag = setAttr(setAttr(tag, "numFmtId", String(formatId(cell.z))), "applyNumberFormat", "1");
    if (part(["b", "i", "u", "s", "sz", "font", "color"])) {
      const f0 = fonts.items[0] ?? "";
      const name = st.font ?? unesc(attr(el(f0, "name")?.raw ?? "", "val") ?? "Calibri");
      const size = st.sz ?? Number(attr(el(f0, "sz")?.raw ?? "", "val") ?? 11);
      tag = setAttr(setAttr(tag, "fontId", String(fonts.add(fontXml({ ...st, font: name, sz: size })))), "applyFont", "1");
    }
    if (part(["fill"])) tag = setAttr(setAttr(tag, "fillId", String(st.fill ? fills.add(`<fill><patternFill patternType="solid"><fgColor rgb="${argb(st.fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0)), "applyFill", "1");
    if (part(["bd"])) {
      const bd = st.bd;
      tag = setAttr(setAttr(tag, "borderId", String(bd && Object.values(bd).some(Boolean) ? borders.add(`<border>${edgeXml("left", bd.l)}${edgeXml("right", bd.r)}${edgeXml("top", bd.t)}${edgeXml("bottom", bd.b)}<diagonal/></border>`) : 0)), "applyBorder", "1");
    }
    let inside = base.endsWith("/>") && !base.includes("</xf>") ? "" : base.slice(/^<xf\b[^>]*>/.exec(base)![0].length, -"</xf>".length);
    if (part(["h", "v", "wrap"])) {
      let al = el(inside, "alignment")?.raw.replace(/><\/alignment>$/, "/>") ?? "<alignment/>";
      for (const n of ["horizontal", "vertical", "wrapText"]) al = al.replace(new RegExp(`\\s${n}="[^"]*"`), "");
      if (st.h) al = setAttr(al, "horizontal", st.h);
      if (st.v) al = setAttr(al, "vertical", st.v === "middle" ? "center" : st.v);
      if (st.wrap) al = setAttr(al, "wrapText", "1");
      inside = al + inside.replace(/<alignment\b[^>]*?(?:\/>|>[\s\S]*?<\/alignment>)/, "");
      tag = setAttr(tag, "applyAlignment", "1");
    }
    const i = xfs.add(inside ? `${tag}${inside}</xf>` : tag.replace(/>$/, "/>"));
    known.set(key, i);
    return i;
  };

  /* ---------- Cells ---------- */
  const cellXml = (cell: Cell, ref: string, s: number, was: Cell | null | undefined, raw: string | undefined) => {
    const open = `<c r="${ref}"${s ? ` s="${s}"` : ""}`;
    const kept = raw && was?.f === cell.f ? /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(raw)?.[0] : undefined;
    const f = cell.f ? (kept && !/\bt="shared"/.test(kept) ? kept : `<f>${clean(storedFormula(cell.f))}</f>`) : "";
    const v = cell.v;
    if (v === null) return f ? `${open}>${f}</c>` : `${open}/>`;
    if (typeof v === "number") return `${open}>${f}<v>${v}</v></c>`;
    if (typeof v === "boolean") return `${open} t="b">${f}<v>${v ? 1 : 0}</v></c>`;
    if (ERRORS.test(v)) return `${open} t="e">${f}<v>${v}</v></c>`;
    return f ? `${open} t="str">${f}<v>${clean(v)}</v></c>` : `${open} t="inlineStr"><is><t xml:space="preserve">${clean(v)}</t></is></c>`;
  };

  interface RawRow {
    tag: string;
    cells: Map<number, { raw: string; s: number }>;
  }
  const readRows = (xml: string) => {
    const rows = new Map<number, RawRow>();
    let next = 0;
    for (const m of (el(xml, "sheetData")?.body ?? "").matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const tag = `<row${m[1]}>`;
      const r = attr(tag, "r") ? Number(attr(tag, "r")) - 1 : next;
      next = r + 1;
      const cells: RawRow["cells"] = new Map();
      let c = -1;
      for (const x of (m[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g)) {
        const head = `<c${x[1]}>`;
        const ref = attr(head, "r");
        c = ref ? colIndex(ref.replace(/\d+$/, "")) : c + 1;
        cells.set(c, { raw: x[0], s: Number(attr(head, "s") ?? 0) });
      }
      rows.set(r, { tag, cells });
    }
    return rows;
  };

  let changed = false;
  /** Puts an element in its place in a worksheet; an empty one takes it out. */
  const section = (xml: string, name: string, body: string) => {
    const without = xml.replace(new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`, "g"), "");
    if (!body) return without;
    const from = Math.max(0, without.search(/<\/sheetData>|<sheetData\b[^>]*\/>/));
    const rest = ORDER.slice(ORDER.indexOf(name) + 1);
    const start = ORDER.indexOf(name) > ORDER.indexOf("sheetData") ? from : 0;
    const at = rest.map((n) => without.slice(start).search(new RegExp(`<${n}\\b`))).filter((i) => i >= 0);
    const i = at.length ? start + Math.min(...at) : without.lastIndexOf("</worksheet>");
    return without.slice(0, i) + body + without.slice(i);
  };

  const writeSheet = (part: string, was: SheetModel | null, now: SheetModel, moves: Move[]) => {
    let xml = text(part);
    const raw = readRows(xml);
    const toRow = follow(moves, "row");
    const toCol = follow(moves, "col");
    const last = Math.max(now.rows.length, was?.rows.length ?? 0, ...[...raw.keys()].map((r) => r + 1), 0);
    // For each row and column of the sheet as it is now, the one it was in the file.
    const rowFrom = new Map<number, number>();
    for (let r = 0; r < last; r++) {
      const n = toRow(r);
      if (n !== null) rowFrom.set(n, r);
    }
    const width = Math.max(1, ...now.rows.map((r) => r.length), ...[...raw.values()].flatMap((r) => [...r.cells.keys()].map((c) => c + 1)));
    const colFrom = new Map<number, number>();
    for (let c = 0; c < width; c++) {
      const n = toCol(c);
      if (n !== null) colFrom.set(n, c);
    }
    const at = (r: number, c: number) => {
      const r0 = rowFrom.get(r);
      const c0 = colFrom.get(c);
      return r0 === undefined || c0 === undefined ? { cell: null, raw: undefined } : { cell: was?.rows[r0]?.[c0] ?? null, raw: raw.get(r0)?.cells.get(c0) };
    };
    // Formulas shared between cells are written out one by one when any cell on the sheet changes.
    let touched = moves.length > 0 || !was;
    const total = Math.max(now.rows.length, ...[...rowFrom].filter(([, r0]) => raw.has(r0)).map(([r]) => r + 1), 0);
    let notes = false;
    let links = false;
    for (let r = 0; r < total; r++) {
      const row = now.rows[r] ?? [];
      const from = was?.rows[rowFrom.get(r) ?? -1] ?? [];
      if (row === from && !moves.length) continue;
      for (let c = 0; c < Math.max(row.length, from.length); c++) {
        const a = at(r, c).cell;
        const b = row[c] ?? null;
        if (a === b) continue;
        touched ||= !sameCell(a, b);
        notes ||= extra(a, "c") !== extra(b, "c");
        links ||= extra(a, "l") !== extra(b, "l");
      }
    }
    notes ||= moves.length > 0 && now.rows.some((r) => r.some((c) => c?.c));
    links ||= moves.length > 0 && now.rows.some((r) => r.some((c) => c?.l));

    if (touched) {
      changed = true;
      const out: string[] = [];
      let maxC = 0;
      for (let r = 0; r < total; r++) {
        const line = raw.get(rowFrom.get(r) ?? -1);
        const row = now.rows[r] ?? [];
        const columns = new Set<number>();
        row.forEach((c, i) => c && columns.add(i));
        for (const c0 of line?.cells.keys() ?? []) {
          const c = toCol(c0);
          if (c !== null) columns.add(c);
        }
        if (!line && !columns.size) continue;
        const cells: string[] = [];
        for (const c of [...columns].sort((a, b) => a - b)) {
          const ref = `${colLetters(c)}${r + 1}`;
          const cell = row[c] ?? null;
          const o = at(r, c);
          maxC = Math.max(maxC, c);
          if (sameCell(o.cell, cell) && o.raw && !/<f\b[^>]*\bt="shared"/.test(o.raw.raw)) cells.push(moves.length ? o.raw.raw.replace(/^<c\b([^>]*?)\sr="[^"]*"/, `<c$1 r="${ref}"`) : o.raw.raw);
          else if (cell) cells.push(cellXml(cell, ref, styleFor(cell, o.cell, o.raw?.s ?? 0), o.cell, o.raw?.raw));
          else if (o.raw?.s && !o.cell?.st) cells.push(`<c r="${ref}" s="${o.raw.s}"/>`);
        }
        const tag = (line?.tag ?? "<row>").replace(/\sspans="[^"]*"/, "");
        out.push(`${setAttr(tag, "r", String(r + 1)).replace(/\s*\/?>$/, ">")}${cells.join("")}</row>`);
      }
      const body = `<sheetData>${out.join("")}</sheetData>`;
      xml = xml.replace(/<sheetData\b[^>]*?(?:\/>|>[\s\S]*?<\/sheetData>)/, () => body);
      if (/<dimension\b/.test(xml)) xml = section(xml, "dimension", `<dimension ref="A1:${colLetters(maxC)}${Math.max(1, total)}"/>`);
    }

    if (moves.length) {
      const merges = els(el(xml, "mergeCells")?.body ?? "", "mergeCell").map((m) => moveSqref(m.a.ref ?? "", moves)).filter((x) => x.includes(":"));
      xml = section(xml, "mergeCells", merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "");
      const filter = el(xml, "autoFilter");
      if (filter?.a.ref) {
        const ref = moveSqref(filter.a.ref, moves);
        xml = section(xml, "autoFilter", ref ? filter.raw.replace(/\sref="[^"]*"/, ` ref="${ref}"`) : "");
      }
      const cols = els(el(xml, "cols")?.body ?? "", "col");
      if (cols.length && moves.some((m) => m.axis === "col")) {
        const each = new Map<number, string>();
        for (const c of cols) for (let i = Number(c.a.min) - 1; i < Math.min(Number(c.a.max), 16384); i++) {
          const n = toCol(i);
          if (n !== null && n < 16384) each.set(n, c.raw);
        }
        const runs: { min: number; max: number; raw: string }[] = [];
        for (const [i, r] of [...each].sort((a, b) => a[0] - b[0])) {
          const p = runs.at(-1);
          if (p && p.raw === r && p.max === i - 1) p.max = i;
          else runs.push({ min: i, max: i, raw: r });
        }
        xml = section(xml, "cols", `<cols>${runs.map((r) => r.raw.replace(/\smin="\d+"/, ` min="${r.min + 1}"`).replace(/\smax="\d+"/, ` max="${r.max + 1}"`)).join("")}</cols>`);
      }
    }

    const bare = (x: { id: string }[] | undefined) => stable((x ?? []).map(({ id: _id, ...rest }) => (void _id, rest)));
    const none = () => undefined;
    if (bare(was?.cf) !== bare(now.cf)) {
      changed = true;
      // Rules of kinds Crate doesn't know stay as they are.
      const others = els(xml, "conditionalFormatting").flatMap((b) => {
        const ref = moveSqref(b.a.sqref ?? "", moves);
        const rules = els(b.body, "cfRule").filter((x) => !readCf(`<conditionalFormatting sqref="${b.a.sqref}">${x.raw}</conditionalFormatting>`, [], none).length);
        return ref && rules.length ? [`<conditionalFormatting sqref="${ref}">${rules.map((x) => x.raw).join("")}</conditionalFormatting>`] : [];
      });
      xml = section(xml, "conditionalFormatting", cfXml(now.cf ?? [], dxfId) + others.join(""));
    }
    if (bare(was?.dv) !== bare(now.dv)) {
      changed = true;
      const others = els(el(xml, "dataValidations")?.body ?? "", "dataValidation").flatMap((x) => {
        const ref = moveSqref(x.a.sqref ?? "", moves);
        return ref && !readDv(`<dataValidations>${x.raw}</dataValidations>`, none).length ? [x.raw.replace(/\ssqref="[^"]*"/, ` sqref="${ref}"`)] : [];
      });
      const made = els(dvXml(now.dv ?? []), "dataValidation").map((x) => x.raw);
      const all = [...made, ...others];
      xml = section(xml, "dataValidations", all.length ? `<dataValidations count="${all.length}">${all.join("")}</dataValidations>` : "");
    }
    if (stable(was?.freeze ?? {}) !== stable(now.freeze ?? {})) {
      changed = true;
      const fr = now.freeze?.rows ?? 0;
      const fc = now.freeze?.cols ?? 0;
      const pane = fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ""}${fr ? ` ySplit="${fr}"` : ""} topLeftCell="${colLetters(fc)}${fr + 1}" activePane="${fr && fc ? "bottomRight" : fr ? "bottomLeft" : "topRight"}" state="frozen"/>` : "";
      const view = /<sheetView\b[^>]*>/.exec(xml)?.[0].replace(/\s*\/?>$/, ">") ?? '<sheetView workbookViewId="0">';
      xml = section(xml, "sheetViews", `<sheetViews>${view}${pane}</sheetView></sheetViews>`);
    }

    if (links) {
      changed = true;
      const made: string[] = [];
      now.rows.forEach((row, r) =>
        row.forEach((cell, c) => {
          const l = cell?.l as { Target?: string; Tooltip?: string } | undefined;
          if (!l?.Target) return;
          const tip = l.Tooltip ? ` tooltip="${clean(l.Tooltip)}"` : "";
          const ref = `${colLetters(c)}${r + 1}`;
          made.push(l.Target.startsWith("#") ? `<hyperlink ref="${ref}" location="${clean(l.Target.slice(1))}"${tip}/>` : `<hyperlink ref="${ref}" r:id="${addRel(part, "hyperlink", l.Target, true)}"${tip}/>`);
        }),
      );
      xml = section(xml, "hyperlinks", made.length ? `<hyperlinks>${made.join("")}</hyperlinks>` : "");
    }
    if (notes) {
      changed = true;
      xml = writeNotes(part, xml, now);
    }
    if (!/<worksheet\b[^>]*xmlns:r=/.test(xml)) xml = xml.replace(/<worksheet\b/, `<worksheet xmlns:r="${REL}"`);
    put(part, xml);

    if (was) followRows(part, now, moves);
  };

  /** Notes and the boxes Excel draws them in. */
  const writeNotes = (part: string, xml: string, now: SheetModel): string => {
    const rels = relations(part);
    let where = rels.find((r) => r.type.endsWith("/comments"))?.target;
    const before = new Map(els(text(where ?? ""), "comment").map((c) => [c.a.ref!, c]));
    const authors = els(el(text(where ?? ""), "authors")?.body ?? "", "author").map((a) => unesc(a.body));
    const all: { r: number; c: number; xml: string }[] = [];
    now.rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (!Array.isArray(cell?.c)) return;
        const list = cell.c as { a?: string; t?: string }[];
        const words = list.map((x) => x.t ?? "").join("\n");
        if (!words) return;
        const who = list[0]?.a ?? "";
        let a = authors.indexOf(who);
        if (a < 0) a = authors.push(who) - 1;
        const ref = `${colLetters(c)}${r + 1}`;
        const same = before.get(ref);
        const kept = same && els(same.body, "t").map((t) => unesc(t.body)).join("") === words ? same.body : `<text><t xml:space="preserve">${clean(words)}</t></text>`;
        all.push({ r, c, xml: `<comment ref="${ref}" authorId="${a}">${kept}</comment>` });
      }),
    );
    const n = part.replace(/\D+/g, "") || "1";
    if (!where) {
      if (!all.length) return xml;
      where = `xl/comments-crate${n}.xml`;
      addRel(part, "comments", `/${where}`);
      addType(where, "application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml");
    }
    put(where, `${HEAD}<comments xmlns="${MAIN}"><authors>${(authors.length ? authors : [""]).map((a) => `<author>${clean(a)}</author>`).join("")}</authors><commentList>${all.map((x) => x.xml).join("")}</commentList></comments>`);
    let vml = rels.find((r) => r.type.endsWith("/vmlDrawing") && xml.includes(`<legacyDrawing r:id="${r.id}"`))?.target;
    if (!vml) {
      vml = `xl/drawings/vmlDrawing-crate${n}.vml`;
      put(vml, `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${n}"/></o:shapelayout></xml>`);
      if (!/Extension="vml"/i.test(types)) types = types.replace(/<Override\b|<\/Types>/, (m) => `<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>${m}`);
      xml = section(xml, "legacyDrawing", `<legacyDrawing r:id="${addRel(part, "vmlDrawing", `/${vml}`)}"/>`);
    }
    const drawn = text(vml).replace(/<v:shape\b[\s\S]*?<\/v:shape>/g, (s) => (/ObjectType="Note"/.test(s) ? "" : s));
    const kind = '<v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>';
    const boxes = all.map(
      ({ r, c }, i) =>
        `<v:shape id="_x0000_s${Number(n) * 1024 + 500 + i}" type="#_x0000_t202" style="position:absolute;margin-left:80pt;margin-top:5pt;width:110pt;height:60pt;z-index:${i + 1};visibility:hidden" fillcolor="#ffffe1" o:insetmode="auto"><v:fill color2="#ffffe1"/><v:shadow on="t" color="black" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>${c + 1}, 15, ${r}, 2, ${c + 3}, 15, ${r + 4}, 4</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${r}</x:Row><x:Column>${c}</x:Column></x:ClientData></v:shape>`,
    );
    put(vml, drawn.replace(/<\/xml>\s*$/, `${drawn.includes('id="_x0000_t202"') ? "" : kind}${boxes.join("")}</xml>`));
    return xml;
  };

  /** Tables and drawings sit on rows and columns, so they move along; a table's column names are its header cells. */
  const followRows = (part: string, now: SheetModel, moves: Move[]) => {
    for (const r of relations(part)) {
      if (r.type.endsWith("/table")) {
        let t = text(r.target);
        const open = /<table\b[^>]*>/.exec(t)?.[0];
        const ref = open ? attr(open, "ref") : null;
        if (!open || !ref) continue;
        const next = moves.length ? moveSqref(ref, moves) : ref;
        if (!next) {
          put(part, dropTable(text(part), r.id));
          continue;
        }
        if (next !== ref) t = t.replaceAll(`ref="${ref}"`, `ref="${next}"`).replace(/(<autoFilter\b[^>]*\sref=")([^"]*)"/, (_m, a: string, b: string) => `${a}${b === next ? b : moveSqref(b, moves)}"`);
        const rect = parseSqref(next)[0]!;
        const names = els(el(t, "tableColumns")?.body ?? "", "tableColumn").map((c) => c.raw);
        if (attr(open, "headerRowCount") !== "0" && names.length) {
          const span = rect.c2 - rect.c1 + 1;
          const used = new Set<string>();
          let id = Math.max(...names.map((x) => Number(attr(/^<[^>]*>/.exec(x)![0], "id")) || 0));
          const cols = Array.from({ length: span }, (_, i) => {
            const cell = now.rows[rect.r1]?.[rect.c1 + i];
            let name = cell?.v === null || cell?.v === undefined || cell.v === "" ? `Column${i + 1}` : String(cell.v);
            for (let k = 2; used.has(name.toLowerCase()); k++) name = `${name}${k}`;
            used.add(name.toLowerCase());
            // The column that stood here before, found by its place in the file.
            const from = names.findIndex((_x, j) => follow(moves, "col")(parseSqref(ref)[0]!.c1 + j) === rect.c1 + i);
            const same = from >= 0 ? names[from]! : `<tableColumn id="${++id}"/>`;
            const head = /^<[^>]*>/.exec(same)![0];
            const stored = clean(name).replace(/\r?\n/g, "_x000a_");
            if (unesc(attr(head, "name") ?? "").replace(/_x000[ad]_/gi, "\n").replace(/\n+/g, "\n") !== name.replace(/\r/g, "")) fixHeader(part, `${colLetters(rect.c1 + i)}${rect.r1 + 1}`, name);
            else return same;
            return setAttr(head, "name", stored.replace(/\$/g, "$$$$")) + same.slice(head.length);
          });
          t = t.replace(/<tableColumns\b[^>]*>[\s\S]*?<\/tableColumns>/, () => `<tableColumns count="${cols.length}">${cols.join("")}</tableColumns>`);
        }
        put(r.target, t);
      } else if (r.type.endsWith("/drawing") && moves.length) {
        const x = text(r.target);
        if (x)
          put(
            r.target,
            x.replace(/(<xdr:(?:row|col)>)(\d+)(<\/xdr:(?:row|col)>)/g, (_m, a: string, n: string, b: string) => {
              const axis = a.includes("row") ? "row" : "col";
              return `${a}${moves.filter((m) => m.axis === axis).reduce((i, m) => moveIndex(i, m) ?? m.at, Number(n))}${b}`;
            }),
          );
      }
    }
  };
  const dropTable = (xml: string, rid: string) => {
    const left = els(el(xml, "tableParts")?.body ?? "", "tablePart").filter((t) => t.a["r:id"] !== rid).map((t) => t.raw);
    return section(xml, "tableParts", left.length ? `<tableParts count="${left.length}">${left.join("")}</tableParts>` : "");
  };
  /** A table's header must hold the column's name as text, or Excel calls the file damaged. */
  const fixHeader = (part: string, ref: string, name: string) => {
    const cell = (s: string) => `<c r="${ref}"${s ? ` s="${s}"` : ""} t="inlineStr"><is><t xml:space="preserve">${clean(name)}</t></is></c>`;
    const xml = text(part);
    const re = new RegExp(`<c\\b(?=[^>]*\\sr="${ref}")[^>]*?(?:/>|>[\\s\\S]*?</c>)`);
    if (re.test(xml)) put(part, xml.replace(re, (m) => cell(attr(/^<[^>]*>/.exec(m)![0].replace(/\/>$/, ">"), "s") ?? "")));
  };

  /* ---------- Sheets ---------- */
  const find = (s: SheetModel) => (s.src ? (old.find((o) => o.name === (s.origin ?? s.name)) ?? old.find((o) => o.name === s.name)) : undefined);
  const line: { tag: string; from: (typeof old)[number] | null }[] = [];
  const renamed: [string, string][] = [];
  const shifts: { name: string; moves: Move[] }[] = [];
  let sheetId = Math.max(0, ...old.map((o) => Number(attr(o.tag, "sheetId")) || 0));
  const taken = new Set<(typeof old)[number]>();
  for (const s of model.sheets) {
    const o = find(s);
    if (o && files[o.part] && !taken.has(o)) {
      taken.add(o);
      // A draft kept from before the last save counts its moves from an older file.
      const moves = s.src === id ? (s.moved ?? []) : [];
      if (moves.length) shifts.push({ name: o.name, moves });
      if (o.name !== s.name) renamed.push([o.name, s.name]);
      line.push({ tag: o.name === s.name ? o.tag : setAttr(o.tag, "name", clean(s.name).replace(/\$/g, "$$$$")), from: o });
      writeSheet(o.part, opened.find((x) => x.name === o.name) ?? null, s, moves);
      continue;
    }
    changed = true;
    let n = 1;
    while (files[`xl/worksheets/crate-sheet${n}.xml`]) n++;
    const part = `xl/worksheets/crate-sheet${n}.xml`;
    put(part, `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetData/></worksheet>`);
    addType(part, "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml");
    line.push({ tag: `<sheet name="${clean(s.name)}" sheetId="${++sheetId}" r:id="${addRel("xl/workbook.xml", "worksheet", `/${part}`)}"/>`, from: null });
    writeSheet(part, null, s, []);
  }
  for (const o of old) {
    if (taken.has(o)) continue;
    if (!/worksheets\//.test(o.part)) {
      // Chart sheets aren't listed in Crate; they stay next to the sheet they followed.
      const before = old.slice(0, old.indexOf(o)).reverse().map((x) => line.findIndex((l) => l.from === x)).find((i) => i >= 0);
      line.splice((before ?? -1) + 1, 0, { tag: o.tag, from: o });
      continue;
    }
    changed = true;
    delete files[o.part];
    delete files[relsOf(o.part)];
    types = types.replace(new RegExp(`<Override\\b[^>]*PartName="/${o.part.replace(/[.\\]/g, "\\$&")}"[^>]*/>`), "");
    if (o.rel) put("xl/_rels/workbook.xml.rels", text("xl/_rels/workbook.xml.rels").replace(o.rel.raw, ""));
  }
  // Where each original sheet is now.
  const place = new Map(line.flatMap((l, i) => (l.from ? [[old.indexOf(l.from), i] as const] : [])));
  const order = [...place].some(([a, b]) => a !== b) || place.size !== old.length;
  changed ||= order || renamed.length > 0;
  if (!changed) return bytes;
  workbook = workbook.replace(/<sheets\b[^>]*>[\s\S]*?<\/sheets>/, () => `<sheets>${line.map((l) => l.tag).join("")}</sheets>`);

  /* ---------- What points at cells from elsewhere ---------- */
  const quoted = (n: string) => (/^[A-Za-z_][\w.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
  const elsewhere = (f: string) => {
    let out = unesc(f);
    for (const s of shifts) out = s.moves.reduce((x, m) => shiftFormula(x, m.axis, m.at, m.count, { sheet: s.name, plain: false }), out);
    // All renames at once, so that swapping two names works.
    if (renamed.length) out = out.replace(/('(?:[^']|'')+'|[A-Za-z_][\w.]*)!/g, (m, q: string) => {
      const name = q.startsWith("'") ? q.slice(1, -1).replace(/''/g, "'") : q;
      const to = renamed.find(([a]) => a.toLowerCase() === name.toLowerCase())?.[1];
      return to ? `${quoted(to)}!` : m;
    });
    return esc(out);
  };
  if (shifts.length || renamed.length || order) {
    workbook = workbook.replace(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g, (m, a: string, f: string) => {
      const local = attr(`<x ${a}>`, "localSheetId");
      let tag = `<definedName${a}>`;
      if (local !== null) {
        const to = place.get(Number(local));
        if (to === undefined) return "";
        tag = setAttr(tag, "localSheetId", String(to));
      }
      return `${tag}${elsewhere(f)}</definedName>`;
    });
    workbook = workbook.replace(/<definedNames>\s*<\/definedNames>/, "");
    if (order) workbook = workbook.replace(/\s(activeTab|firstSheet)="\d+"/g, "");
    if (shifts.length || renamed.length)
      for (const p of Object.keys(files)) if (/^xl\/charts\/[^/]+\.xml$/.test(p)) put(p, text(p).replace(/<((?:\w+:)?f)>([^<]*)<\/\1>/g, (_m, t: string, f: string) => `<${t}>${elsewhere(f)}</${t}>`));
  }
  for (const p of Object.keys(files)) {
    if (!/^xl\/pivotCache\/pivotCacheDefinition[^/]*\.xml$/.test(p)) continue;
    // Excel reads the numbers again and redraws the pivot when it opens the file.
    let x = text(p).replace(/<pivotCacheDefinition\b[^>]*>/, (t) => setAttr(t, "refreshOnLoad", "1"));
    x = x.replace(/<worksheetSource\b[^>]*>/, (t) => {
      const sheet = unesc(attr(t, "sheet") ?? "");
      const ref = attr(t, "ref");
      const s = shifts.find((y) => y.name === sheet);
      let out = t;
      if (s && ref) out = setAttr(out, "ref", moveSqref(ref, s.moves) || ref);
      const to = renamed.find(([a]) => a === sheet)?.[1];
      return to ? setAttr(out, "sheet", clean(to).replace(/\$/g, "$$$$")) : out;
    });
    put(p, x);
  }

  // Excel works the formulas out again itself; its list of them no longer matches.
  if (files["xl/calcChain.xml"]) {
    delete files["xl/calcChain.xml"];
    types = types.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/, "");
    put("xl/_rels/workbook.xml.rels", text("xl/_rels/workbook.xml.rels").replace(/<Relationship\b[^>]*\/calcChain"[^>]*\/>/, ""));
  }
  const calc = /<calcPr\b[^>]*>/.exec(workbook)?.[0];
  if (calc) workbook = workbook.replace(calc, setAttr(calc, "fullCalcOnLoad", "1"));
  else workbook = workbook.replace(/<(oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/workbook>/, (m) => `<calcPr calcId="191029" fullCalcOnLoad="1"/>${m}`);

  fonts.write("fills");
  fills.write("borders");
  borders.write("cellStyleXfs");
  xfs.write("cellStyles");
  dxfs.write("tableStyles");
  numFmts.write("fonts");
  put("xl/styles.xml", styles);
  put("xl/workbook.xml", workbook);
  put("[Content_Types].xml", types);
  return zipSync(files, { level: 6 });
}
