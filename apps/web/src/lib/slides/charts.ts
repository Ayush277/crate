/** Charts on slides: read, made and changed together with the small workbook PowerPoint edits them in. */
import { chartXml, type NewChart } from "@/lib/sheets/keep-drawings";
import { all, esc, kid, kids } from "./xml";

export interface ChartSpec {
  kind: NewChart["kind"];
  title: string;
  labels: string[];
  series: { name: string; values: (number | null)[] }[];
}

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PLOTS: Record<string, ChartSpec["kind"]> = { lineChart: "line", areaChart: "area", pieChart: "pie", doughnutChart: "doughnut" };
const col = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

const plotsOf = (doc: Document) => Array.from(all(doc, "plotArea")[0]?.children ?? []).filter((e) => e.localName.endsWith("Chart"));
const kindOf = (plot: Element | undefined): ChartSpec["kind"] | null => (!plot ? null : plot.localName === "barChart" ? (kid(plot, "barDir")?.getAttribute("val") === "bar" ? "bar" : "column") : (PLOTS[plot.localName] ?? null));

function points(ref: Element | null): string[] {
  const cache = ref && (all(ref, "strCache")[0] ?? all(ref, "numCache")[0] ?? all(ref, "strLit")[0] ?? all(ref, "numLit")[0]);
  if (!cache) return [];
  const out: string[] = Array.from({ length: Math.min(500, Number(kid(cache, "ptCount")?.getAttribute("val")) || 0) }, () => "");
  for (const p of kids(cache, "pt")) out[Number(p.getAttribute("idx"))] = kid(p, "v")?.textContent ?? "";
  return out;
}

const titleText = (doc: Document) => {
  const t = kid(all(doc, "chart")[0], "title");
  return t ? all(t, "t").map((e) => e.textContent).join("") : "";
};

/** The numbers behind a chart, or null for kinds Crate only shows (scatter, radar, mixed and 3-D charts). */
export function readChart(doc: Document): ChartSpec | null {
  const plots = plotsOf(doc);
  const kind = plots.length === 1 ? kindOf(plots[0]) : null;
  if (!kind || all(doc, "multiLvlStrRef").length) return null;
  const sers = kids(plots[0]!, "ser");
  const labels = sers.map((s) => points(kid(s, "cat"))).find((l) => l.length) ?? [];
  const series = sers.map((s, i) => ({ name: points(kid(s, "tx"))[0] ?? kid(kid(s, "tx"), "v")?.textContent ?? `Series ${i + 1}`, values: points(kid(s, "val")).map((v) => (v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null)) }));
  const n = Math.max(labels.length, ...series.map((s) => s.values.length), 1);
  return {
    kind,
    title: titleText(doc),
    labels: Array.from({ length: n }, (_, i) => labels[i] ?? String(i + 1)),
    series: series.map((s) => ({ ...s, values: Array.from({ length: n }, (_, i) => s.values[i] ?? null) })),
  };
}

/** A new chart part, in the deck's own theme colours and text colour. */
export function makeChart(spec: ChartSpec): string {
  const pie = spec.kind === "pie" || spec.kind === "doughnut";
  // Stand-in colours, exchanged below for the theme's accents.
  const colours = Array.from({ length: 6 }, (_, i) => `#FACE0${i + 1}`);
  const n = spec.labels.length;
  const xml = chartXml({ kind: spec.kind, title: spec.title, r1: 1, r2: n, headerRow: 0, labelCol: 0, series: (pie ? spec.series.slice(0, 1) : spec.series).map((s, i) => ({ col: i + 1, ...s })), labels: spec.labels, colours, at: { r: 0, c: 0 } }, "Sheet1");
  const text = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
  return xml
    .replace(/<a:srgbClr val="FACE0(\d)"\/>/g, '<a:schemeClr val="accent$1"/>')
    .replace("</c:chart></c:chartSpace>", `</c:chart>${text}<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`);
}

/** Puts new numbers into a chart made elsewhere, keeping its look. */
export function updateChart(doc: Document, spec: ChartSpec) {
  const plot = plotsOf(doc)[0]!;
  const xml = (s: string) => doc.importNode(new DOMParser().parseFromString(`<x xmlns:c="${C}" xmlns:a="${A}">${s}</x>`, "application/xml").documentElement.firstElementChild!, true);
  const n = spec.labels.length;
  const str = (f: string, v: string[]) => `<c:strRef><c:f>${f}</c:f><c:strCache><c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${esc(x)}</c:v></c:pt>`).join("")}</c:strCache></c:strRef>`;
  let sers = kids(plot, "ser");
  for (let i = sers.length; i < spec.series.length; i++) {
    const last = sers.at(-1);
    if (!last) break;
    const copy = last.cloneNode(true) as Element;
    kids(copy, "spPr", "extLst", "dPt").forEach((e) => e.remove());
    last.after(copy);
    sers = kids(plot, "ser");
  }
  sers.slice(spec.series.length).forEach((s) => s.remove());
  sers.slice(0, spec.series.length).forEach((s, i) => {
    const d = spec.series[i]!;
    const c = col(i + 1);
    const format = all(kid(s, "val") ?? s, "formatCode")[0]?.textContent || "General";
    kid(s, "idx")?.setAttribute("val", String(i));
    kid(s, "order")?.setAttribute("val", String(i));
    const put = (name: string, el: Node, before: string[]) => {
      const old = kid(s, name);
      if (old) old.replaceWith(el);
      else s.insertBefore(el, kids(s, ...before)[0] ?? null);
    };
    put("tx", xml(`<c:tx>${str(`Sheet1!$${c}$1`, [d.name])}</c:tx>`), Array.from(s.children).map((e) => e.localName).filter((x) => x !== "idx" && x !== "order"));
    put("cat", xml(`<c:cat>${str(`Sheet1!$A$2:$A$${n + 1}`, spec.labels)}</c:cat>`), ["val", "smooth", "shape", "extLst"]);
    put("val", xml(`<c:val><c:numRef><c:f>Sheet1!$${c}$2:$${c}$${n + 1}</c:f><c:numCache><c:formatCode>${esc(format)}</c:formatCode><c:ptCount val="${n}"/>${d.values.map((v, k) => (v === null ? "" : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:val>`), ["smooth", "shape", "extLst"]);
  });
  const chart = all(doc, "chart")[0]!;
  const title = kid(chart, "title");
  const words = title ? all(title, "t") : [];
  if (words.map((w) => w.textContent).join("") === spec.title) return;
  const off = (v: string) => {
    const e = kid(chart, "autoTitleDeleted") ?? chart.insertBefore(xml("<c:autoTitleDeleted/>"), kids(chart, "pivotFmts", "view3D", "floor", "sideWall", "backWall", "plotArea")[0] ?? null);
    (e as Element).setAttribute("val", v);
  };
  if (!spec.title) {
    title?.remove();
    off("1");
  } else if (words[0]) words.forEach((w, i) => (w.textContent = i ? "" : spec.title));
  else {
    title?.remove();
    chart.insertBefore(xml(`<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${esc(spec.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`), chart.firstChild);
    off("0");
  }
}

/** The workbook behind the chart, which PowerPoint opens for "Edit data". */
export async function chartBook(spec: ChartSpec): Promise<Uint8Array> {
  const X = await import("xlsx");
  const book = X.utils.book_new();
  X.utils.book_append_sheet(book, X.utils.aoa_to_sheet([["", ...spec.series.map((s) => s.name)], ...spec.labels.map((l, i) => [l, ...spec.series.map((s) => s.values[i] ?? null)])]), "Sheet1");
  return new Uint8Array(X.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
