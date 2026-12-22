import type { ChartKind } from "./chart";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * Carries charts, pictures and shapes over from the original workbook into a saved one.
 *
 * The saved workbook is written fresh, which has no drawings. Each original sheet's drawing (with
 * the charts and pictures it places, and their own parts) is copied across under new names and
 * attached to the same sheet in the new file. Charts keep pointing at their cells by sheet name, so
 * they pick up edited numbers when Excel next draws them. Returns null when something doesn't line
 * up, so the caller can say what isn't kept instead.
 */

type Files = Record<string, Uint8Array<ArrayBufferLike>>;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const DRAWING_REL = `${REL}/drawing`;
const XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const EMPTY_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

/** A chart made in Crate, to be written into the workbook as an Excel chart. */
export interface NewChart {
  kind: ChartKind;
  title: string;
  /** Rows (first to last) the values are in, 0-based. */
  r1: number;
  r2: number;
  /** The row holding series names, if any. */
  headerRow: number | null;
  /** The column holding category labels, if any. */
  labelCol: number | null;
  series: { col: number; name: string; values: (number | null)[] }[];
  labels: string[];
  colours: string[];
  /** Where the chart's top-left corner goes (0-based cell). */
  at: { r: number; c: number };
}

const xesc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (c: number): string => (c < 26 ? String.fromCharCode(65 + c) : colName(Math.floor(c / 26) - 1) + String.fromCharCode(65 + (c % 26)));

/** An Excel chart part for a chart made in Crate. */
export function chartXml(ch: NewChart, sheet: string): string {
  const ref = (c: number, r1: number, r2 = r1) => xesc(`'${sheet.replace(/'/g, "''")}'!$${colName(c)}$${r1 + 1}${r2 !== r1 ? `:$${colName(c)}$${r2 + 1}` : ""}`);
  const n = ch.r2 - ch.r1 + 1;
  const pie = ch.kind === "pie" || ch.kind === "doughnut";
  const strCache = (vals: string[]) => `<c:strCache><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${xesc(v)}</c:v></c:pt>`).join("")}</c:strCache>`;
  const across = ch.kind === "bar" || ch.kind === "stackedBar";
  const stacked = ch.kind === "stacked" || ch.kind === "stackedBar";
  const barred = across || ch.kind === "column" || ch.kind === "stacked";
  const points = ch.kind === "scatter";
  // In a scatter chart the first column of numbers runs along the bottom, when there are two or more.
  const xs = points && ch.series.length > 1 ? ch.series[0]! : null;
  const lineAt = ch.kind === "combo" && ch.series.length > 1 ? ch.series.length - 1 : -1;
  const nums = (s: { col: number; values: (number | null)[] }) => `<c:numRef><c:f>${ref(s.col, ch.r1, ch.r2)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${s.values.map((v, k) => (v === null ? "" : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef>`;
  const each = ch.series
    .map((s, i) => {
      if (s === xs) return "";
      const colour = (ch.colours[i % ch.colours.length] ?? "#2f6fed").replace("#", "").toUpperCase();
      const tx = ch.headerRow !== null ? `<c:tx><c:strRef><c:f>${ref(s.col, ch.headerRow)}</c:f>${strCache([s.name])}</c:strRef></c:tx>` : `<c:tx><c:v>${xesc(s.name)}</c:v></c:tx>`;
      const lined = ch.kind === "line" || ch.kind === "radar" || i === lineAt;
      const fill = points ? `<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr><a:solidFill><a:srgbClr val="${colour}"/></a:solidFill></c:spPr></c:marker>` : lined ? `<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${colour}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>` : pie ? "" : `<c:spPr><a:solidFill><a:srgbClr val="${colour}"/></a:solidFill></c:spPr>`;
      const slices = pie ? ch.labels.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${(ch.colours[k % ch.colours.length] ?? "#2f6fed").replace("#", "").toUpperCase()}"/></a:solidFill></c:spPr></c:dPt>`).join("") : "";
      const invert = barred || (ch.kind === "combo" && i !== lineAt) ? '<c:invertIfNegative val="0"/>' : "";
      if (points) return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${fill}${xs ? `<c:xVal>${nums(xs)}</c:xVal>` : ""}<c:yVal>${nums(s)}</c:yVal><c:smooth val="0"/></c:ser>`;
      const cat = ch.labelCol !== null ? `<c:cat><c:strRef><c:f>${ref(ch.labelCol, ch.r1, ch.r2)}</c:f>${strCache(ch.labels.slice(0, n))}</c:strRef></c:cat>` : "";
      const val = `<c:val><c:numRef><c:f>${ref(s.col, ch.r1, ch.r2)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${s.values.map((v, k) => (v === null ? "" : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:val>`;
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${fill}${invert}${slices}${cat}${val}${ch.kind === "line" || i === lineAt ? '<c:smooth val="0"/>' : ""}</c:ser>`;
    });
  const sers = each.join("");
  const axes = '<c:axId val="500001"/><c:axId val="500002"/>';
  const horizontal = across;
  const plot =
    points
      ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${sers}${axes}</c:scatterChart>`
      : ch.kind === "radar"
        ? `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${sers}${axes}</c:radarChart>`
        : ch.kind === "combo"
          ? `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${each.filter((_, i) => i !== lineAt).join("")}<c:gapWidth val="80"/>${axes}</c:barChart>${lineAt >= 0 ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${each[lineAt]}<c:marker val="1"/>${axes}</c:lineChart>` : ""}`
          : barred
      ? `<c:barChart><c:barDir val="${horizontal ? "bar" : "col"}"/><c:grouping val="${stacked ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${sers}<c:gapWidth val="80"/>${stacked ? '<c:overlap val="100"/>' : ""}${axes}</c:barChart>`
      : ch.kind === "line"
        ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/>${axes}</c:lineChart>`
        : ch.kind === "area"
          ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}${axes}</c:areaChart>`
          : ch.kind === "pie"
            ? `<c:pieChart><c:varyColors val="1"/>${sers}<c:firstSliceAng val="0"/></c:pieChart>`
            : `<c:doughnutChart><c:varyColors val="1"/>${sers}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`;
  const valueAxis = (id: number, cross: number, pos: string) => `<c:valAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${pos === "l" ? '<c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>' : ""}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cross}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`;
  const axisXml = pie
    ? ""
    : points
      ? valueAxis(500001, 500002, "b") + valueAxis(500002, 500001, "l")
    : `<c:catAx><c:axId val="500001"/><c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="500002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="500002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? "b" : "l"}"/><c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="500001"/><c:crosses val="${horizontal ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
  const title = ch.title.trim() ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="0"/></a:pPr><a:r><a:rPr lang="en-US" sz="1400" b="0"/><a:t>${xesc(ch.title.trim())}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  const legend = ch.series.length > 1 || pie ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="${REL}"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}${axisXml}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}
const ORDER = ["hyperlinks", "printOptions", "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks", "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing", "legacyDrawing", "legacyDrawingHF", "picture", "oleObjects", "controls", "webPublishItems", "tableParts", "extLst"];

const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const dir = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
const relsOf = (p: string) => `${dir(p)}_rels/${p.slice(p.lastIndexOf("/") + 1)}.rels`;
/** Resolves a relationship target against the part that owns it. */
function resolve(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (dir(from) + target).split("/");
  const out: string[] = [];
  for (const s of parts) {
    if (s === "..") out.pop();
    else if (s !== ".") out.push(s);
  }
  return out.join("/");
}
const relations = (files: Files, part: string) =>
  [...(files[relsOf(part)] ? strFromU8(files[relsOf(part)]!) : "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => ({ id: attr(m[0], "Id") ?? "", type: attr(m[0], "Type") ?? "", target: attr(m[0], "Target") ?? "", external: attr(m[0], "TargetMode") === "External", raw: m[0] }));

/** Sheet name → its part path, from the workbook. */
function sheetParts(files: Files): Map<string, string> {
  const wb = files["xl/workbook.xml"] ? strFromU8(files["xl/workbook.xml"]) : "";
  const rels = new Map(relations(files, "xl/workbook.xml").map((r) => [r.id, resolve("xl/workbook.xml", r.target)]));
  const out = new Map<string, string>();
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], "name");
    const rid = attr(m[0], "r:id");
    if (name && rid && rels.has(rid)) out.set(unescape(name), rels.get(rid)!);
  }
  return out;
}

/** Whether the workbook has drawings this can carry over (charts, pictures, shapes). */
export function hasDrawings(original: Files): boolean {
  return Object.keys(original).some((k) => /^xl\/drawings\/drawing\d+\.xml$/i.test(k));
}

export function keepDrawings(original: Files, saved: Uint8Array, sheets: { name: string; origin?: string; charts?: NewChart[] }[]): Uint8Array | null {
  if (!hasDrawings(original) && !sheets.some((s) => s.charts?.length)) return saved;
  const out: Files = unzipSync(saved);
  const before = sheetParts(original);
  const after = sheetParts(out);
  let types = strFromU8(out["[Content_Types].xml"]!);
  const drawingOf = new Map<string, string>(); // sheet part in the saved file → its drawing part
  const oldTypes = strFromU8(original["[Content_Types].xml"] ?? new Uint8Array());
  const renamed = new Map<string, string>(); // original part → its path in the saved file
  let seq = 0;

  /** Copies a part and everything it points at, renaming parts whose names the saved file already uses. */
  const copy = (part: string): string | null => {
    if (renamed.has(part)) return renamed.get(part)!;
    const bytes = original[part];
    if (!bytes) return null;
    let dest = part;
    if (out[dest]) {
      const slash = part.lastIndexOf("/");
      dest = `${part.slice(0, slash + 1)}crate${++seq}-${part.slice(slash + 1)}`;
    }
    renamed.set(part, dest);
    const rels = relations(original, part);
    if (rels.length) {
      let relsXml = strFromU8(original[relsOf(part)]!);
      for (const r of rels) {
        if (r.external) continue;
        const target = resolve(part, r.target);
        const to = copy(target);
        if (!to) continue;
        if (to !== target) relsXml = relsXml.replace(r.raw, r.raw.replace(`Target="${r.target}"`, `Target="/${to}"`));
      }
      out[relsOf(dest)] = strToU8(relsXml);
    }
    out[dest] = bytes;
    const override = new RegExp(`<Override\\b[^>]*PartName="/${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*/>`, "i").exec(oldTypes)?.[0];
    if (override && !types.includes(`PartName="/${dest}"`)) types = types.replace("</Types>", `${override.replace(/PartName="[^"]*"/, `PartName="/${dest}"`)}</Types>`);
    const ext = dest.slice(dest.lastIndexOf(".") + 1).toLowerCase();
    const def = new RegExp(`<Default\\b[^>]*Extension="${ext}"[^>]*/>`, "i").exec(oldTypes)?.[0];
    if (def && !new RegExp(`Extension="${ext}"`, "i").test(types)) types = types.replace("</Types>", `${def}</Types>`);
    return dest;
  };

  for (const sheet of sheets) {
    const from = before.get(sheet.origin ?? sheet.name);
    const to = after.get(sheet.name);
    if (!from || !to || !out[to]) continue;
    const drawing = relations(original, from).find((r) => r.type === DRAWING_REL);
    if (!drawing) continue;
    const part = copy(resolve(from, drawing.target));
    if (!part) return null;
    if (!attach(to, part)) return null;
  }

  // Charts made in Crate, as Excel charts drawn from the same cells.
  let made = 0;
  for (const sheet of sheets) {
    const to = after.get(sheet.name);
    if (!to || !out[to] || !sheet.charts?.length) continue;
    const there = relations(out, to).find((r) => r.type === DRAWING_REL);
    let part = drawingOf.get(to) ?? (there ? resolve(to, there.target) : undefined);
    if (!part) {
      part = `xl/drawings/crate-drawing${++seq}.xml`;
      out[part] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${A}"></xdr:wsDr>`);
      types = types.replace("</Types>", `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
      if (!attach(to, part)) return null;
    }
    let drawingXml = strFromU8(out[part]!);
    const relsPath = relsOf(part);
    let relsXml = out[relsPath] ? strFromU8(out[relsPath]) : EMPTY_RELS;
    const ids = [...drawingXml.matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\bid="(\d+)"/g)].map((m) => Number(m[1]));
    let nextId = Math.max(1, ...ids) + 1;
    sheet.charts.forEach((chart, i) => {
      const chartPart = `xl/charts/crate-chart${++made}.xml`;
      out[chartPart] = strToU8(chartXml(chart, sheet.name));
      types = types.replace("</Types>", `<Override PartName="/${chartPart}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      let rid = `rIdCrateChart${made}`;
      while (relsXml.includes(`Id="${rid}"`)) rid += "x";
      relsXml = relsXml.replace("</Relationships>", `<Relationship Id="${rid}" Type="${REL}/chart" Target="/${chartPart}"/></Relationships>`);
      const col = chart.at.c;
      const row = chart.at.r + i * 17;
      const anchor = `<xdr:twoCellAnchor xmlns:xdr="${XDR}" xmlns:a="${A}" editAs="oneCell"><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${col + 8}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row + 16}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${nextId}" name="Chart ${nextId}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${C}"><c:chart xmlns:c="${C}" xmlns:r="${REL}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
      nextId++;
      drawingXml = drawingXml.replace(/(<\/(?:[\w-]+:)?wsDr>)\s*$/, `${anchor}$1`);
    });
    out[part] = strToU8(drawingXml);
    out[relsPath] = strToU8(relsXml);
  }
  out["[Content_Types].xml"] = strToU8(types);
  return zipSync(out, { level: 6 });

  /** Puts a drawing on a sheet of the saved file. */
  function attach(to: string, part: string): boolean {
    let sheetXml = strFromU8(out[to]!);
    if (/<drawing\b/.test(sheetXml)) return false;
    const relsPath = relsOf(to);
    let relsXml = out[relsPath] ? strFromU8(out[relsPath]) : EMPTY_RELS;
    let id = "rIdCrateDrawing";
    while (relsXml.includes(`Id="${id}"`)) id += "1";
    relsXml = relsXml.replace("</Relationships>", `<Relationship Id="${id}" Type="${DRAWING_REL}" Target="/${part}"/></Relationships>`);
    out[relsPath] = strToU8(relsXml);
    if (!/<worksheet\b[^>]*xmlns:r=/.test(sheetXml)) sheetXml = sheetXml.replace(/<worksheet\b/, `<worksheet xmlns:r="${REL}"`);
    const el = `<drawing r:id="${id}"/>`;
    const at = ORDER.slice(ORDER.indexOf("drawing") + 1).map((n) => sheetXml.search(new RegExp(`<${n}\\b`))).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? sheetXml.lastIndexOf("</worksheet>");
    out[to] = strToU8(sheetXml.slice(0, at) + el + sheetXml.slice(at));
    drawingOf.set(to, part);
    return true;
  }
}
