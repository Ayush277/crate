import { strFromU8, unzipSync } from "fflate";
import { cellAt } from "../spot";
import { display, type BookModel, type SheetModel } from "./book";
import type { ChartData, ChartKind } from "./chart";
import { shiftFormula } from "./formula";
import type { NewChart } from "./keep-drawings";

/**
 * The charts already in an Excel file, so Crate can show them where Excel does.
 *
 * Only what's needed to draw them again is read: the kind, the title, the place on the sheet, and
 * which cells each series comes from. The numbers are always taken from the cells on screen, so a
 * chart follows an edit at once.
 */

export interface FileChart {
  sheet: string;
  kind: ChartKind;
  title: string;
  from: { r: number; c: number };
  to: { r: number; c: number } | null;
  labels: string | null;
  series: { name: string; nameAt: string | null; values: string }[];
}

type Files = Record<string, Uint8Array>;
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
/** Everything inside the first (or each) element with this name, whatever its prefix. */
const inner = (xml: string, name: string) => new RegExp(`<(?:\\w+:)?${name}\\b[^>]*?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`).exec(xml)?.[1] ?? "";
const each = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "g"))].map((m) => m[1] ?? "");
const val = (xml: string, name: string) => attr(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>`).exec(xml)?.[0] ?? "", "val");
const dir = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);

function links(files: Files, part: string): Map<string, { type: string; to: string }> {
  const rels = files[`${dir(part)}_rels/${part.slice(part.lastIndexOf("/") + 1)}.rels`];
  const out = new Map<string, { type: string; to: string }>();
  for (const m of (rels ? strFromU8(rels) : "").matchAll(/<Relationship\b[^>]*>/g)) {
    const target = attr(m[0], "Target") ?? "";
    const path: string[] = [];
    for (const s of (target.startsWith("/") ? target.slice(1) : dir(part) + target).split("/")) if (s === "..") path.pop();
      else if (s !== ".") path.push(s);
    out.set(attr(m[0], "Id") ?? "", { type: (attr(m[0], "Type") ?? "").split("/").at(-1)!, to: path.join("/") });
  }
  return out;
}

const PLOTS: [string, (x: string) => ChartKind][] = [
  ["bar(?:3D)?Chart", (x) => {
    const across = val(x, "barDir") === "bar";
    const stacked = /tacked/.test(val(x, "grouping") ?? "");
    return across ? (stacked ? "stackedBar" : "bar") : stacked ? "stacked" : "column";
  }],
  ["line(?:3D)?Chart", () => "line"],
  ["area(?:3D)?Chart", () => "area"],
  ["pie(?:3D)?Chart", () => "pie"],
  ["ofPieChart", () => "pie"],
  ["doughnutChart", () => "doughnut"],
  ["scatterChart", () => "scatter"],
  ["radarChart", () => "radar"],
];

function readChart(xml: string): Pick<FileChart, "kind" | "title" | "labels" | "series"> | null {
  const area = inner(xml, "plotArea");
  const plots = PLOTS.flatMap(([name, kind]) => each(area, name).map((x) => ({ kind: kind(x), x })));
  if (!plots.length) return null;
  const kind: ChartKind = plots.length > 1 && plots.some((p) => p.kind === "column") && plots.some((p) => p.kind === "line") ? "combo" : plots[0]!.kind;
  let labels: string | null = null;
  let across: FileChart["series"][number] | null = null;
  const series = plots.flatMap((p) =>
    each(p.x, "ser").flatMap((s) => {
      const f = (part: string) => unesc(inner(inner(s, part), "f")).trim() || null;
      labels ??= f("cat");
      const xs = f("xVal");
      if (xs && !across) across = { name: "", nameAt: null, values: xs };
      const values = f("val") ?? f("yVal");
      if (!values) return [];
      const tx = inner(s, "tx");
      return [{ name: unesc(inner(tx, "v")), nameAt: unesc(inner(tx, "f")).trim() || null, values }];
    }),
  );
  if (!series.length) return null;
  const named = /<(?:\w+:)?title\b/.test(xml.slice(0, xml.search(/<(?:\w+:)?plotArea\b/)));
  const title = named ? each(inner(xml, "title"), "t").map(unesc).join("") : "";
  return { kind, title, labels, series: across ? [across, ...series] : series };
}

/** The charts in an .xlsx file, sheet by sheet. An unreadable one is left out, never an error. */
export function fileCharts(bytes: Uint8Array): FileChart[] {
  try {
    const files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/|worksheets\/|drawings\/|charts\/chart|charts\/crate-chart)/i.test(f.name) && f.originalSize < 40_000_000 && (!/worksheets\/[^/]+\.xml$/.test(f.name)) }) as Files;
    if (!Object.keys(files).some((k) => /charts\//.test(k))) return [];
    const book = strFromU8(files["xl/workbook.xml"]!);
    const parts = links(files, "xl/workbook.xml");
    const out: FileChart[] = [];
    for (const m of book.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
      const sheet = unesc(attr(m[0], "name") ?? "");
      const part = parts.get(attr(m[0], "r:id") ?? "")?.to;
      if (!part) continue;
      for (const link of links(files, part).values()) {
        if (link.type !== "drawing" || !files[link.to]) continue;
        const drawing = strFromU8(files[link.to]!);
        const to = links(files, link.to);
        for (const a of drawing.matchAll(/<(?:\w+:)?(twoCellAnchor|oneCellAnchor)\b[^>]*>([\s\S]*?)<\/(?:\w+:)?\1>/g)) {
          const id = /<(?:\w+:)?chart\b[^>]*\br:id="([^"]+)"/.exec(a[2]!)?.[1];
          const chart = id ? files[to.get(id)?.to ?? ""] : undefined;
          const read = chart ? readChart(strFromU8(chart)) : null;
          if (!read) continue;
          const spot = (x: string) => ({ r: Number(inner(x, "row")) || 0, c: Number(inner(x, "col")) || 0 });
          out.push({ sheet, ...read, from: spot(inner(a[2]!, "from")), to: a[1] === "twoCellAnchor" ? spot(inner(a[2]!, "to")) : null });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** A chart made in Crate, in the same shape. */
export function madeChart(sheet: string, ch: NewChart, i: number): FileChart {
  const q = `'${sheet.replace(/'/g, "''")}'!`;
  const col = (c: number): string => (c < 26 ? String.fromCharCode(65 + c) : col(Math.floor(c / 26) - 1) + String.fromCharCode(65 + (c % 26)));
  const ref = (c: number, r1: number, r2 = r1) => `${q}$${col(c)}$${r1 + 1}:$${col(c)}$${r2 + 1}`;
  const from = { r: ch.at.r + i * 17, c: ch.at.c };
  return {
    sheet,
    kind: ch.kind,
    title: ch.title,
    from,
    to: { r: from.r + 16, c: from.c + 8 },
    labels: ch.labelCol === null ? null : ref(ch.labelCol, ch.r1, ch.r2),
    series: ch.series.map((s) => ({ name: s.name, nameAt: ch.headerRow === null ? null : ref(s.col, ch.headerRow), values: ref(s.col, ch.r1, ch.r2) })),
  };
}

/** The numbers a chart draws, from the cells as they are now. Null when its cells are gone. */
export function drawnFrom(chart: FileChart, book: BookModel): ChartData | null {
  const cells = (ref: string) => {
    const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!(.+)$/.exec(ref.replace(/^\(|\)$/g, "").split(/,(?=(?:[^']*'[^']*')*[^']*$)/)[0]!);
    if (!m) return null;
    const name = (m[1]?.replace(/''/g, "'") ?? m[2]!).toLowerCase();
    const s: SheetModel | undefined = book.sheets.find((x) => (x.origin ?? x.name).toLowerCase() === name) ?? book.sheets.find((x) => x.name.toLowerCase() === name);
    if (!s) return null;
    // Rows added or removed since the file was opened move the chart's cells too, as they do in Excel.
    let at = m[3]!;
    for (const mv of s.moved ?? []) at = shiftFormula(at, mv.axis, mv.at, mv.count, { sheet: s.name, plain: true });
    const b = cellAt(at.replace(/\$/g, ""));
    if (!b) return null;
    const out = [];
    for (let r = b.r; r <= Math.min(b.r2, b.r + 499); r++) for (let c = b.c; c <= Math.min(b.c2, b.c + 499); c++) out.push(s.rows[r]?.[c] ?? null);
    return out;
  };
  const series = chart.series.flatMap((s) => {
    const v = cells(s.values);
    if (!v) return [];
    const name = s.nameAt ? (cells(s.nameAt) ?? []).map(display).filter(Boolean).join(" ") : s.name;
    return [{ name: name || s.name, values: v.map((x) => (typeof x?.v === "number" ? x.v : null)) }];
  });
  if (!series.some((s) => s.values.some((v) => v !== null))) return null;
  const n = Math.max(...series.map((s) => s.values.length));
  const labels = chart.labels ? cells(chart.labels) : null;
  // Labels over two columns ("2026 | Jan") give more cells than points: the last ones of each point are used.
  const per = labels ? Math.max(1, Math.round(labels.length / n)) : 1;
  return { labels: Array.from({ length: n }, (_, i) => (labels ? display(labels[i * per + per - 1] ?? null) : String(i + 1))), series: series.map((s, i) => ({ ...s, name: s.name || `Series ${i + 1}` })) };
}
