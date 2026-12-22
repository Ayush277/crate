"use client";

import { Button, Dialog, useToast } from "@crate/ui";
import { ChartColumn, Download, FilePlus2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { CHART_COLOURS, CHART_KINDS, CHART_NAMES, niceScale, type ChartData, type ChartKind } from "@/lib/sheets/chart";
import { downloadBlob } from "@/lib/download";

const W = 640;
const H = 380;
const PAD = { l: 56, r: 16, t: 36, b: 64 };

const fmt = (n: number) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(+n.toFixed(2)));
const round = (k: ChartKind) => k === "pie" || k === "doughnut";
const clip = (s: string, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Draws a chart as SVG. Also used by spreadsheet dashboards (`bare` leaves out the title). */
export function ChartSvg({ data, kind, title, svgRef, bare = false }: { data: ChartData; kind: ChartKind; title: string; svgRef?: React.Ref<SVGSVGElement>; bare?: boolean }) {
  const isRound = round(kind);
  const all = data.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const stacked = kind === "stacked" || kind === "stackedBar";
  // Stacked bars reach as far as their parts added up, above and below zero.
  const ends = stacked ? data.labels.flatMap((_, i) => [1, -1].map((sign) => data.series.reduce((t, s) => t + Math.max(0, sign * (s.values[i] ?? 0)), 0) * sign)) : all;
  const { lo, hi, step } = niceScale(Math.min(...ends), Math.max(...ends));
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const n = data.labels.length;
  const legend = (
    <g fontSize={11} transform={`translate(${PAD.l}, ${H - 18})`}>
      {data.series.map((s, i) => (
        <g key={s.name + i} transform={`translate(${i * 110}, 0)`}>
          <rect width={10} height={10} y={-9} rx={2} fill={CHART_COLOURS[i % 8]} />
          <text x={14} fill="currentColor">{clip(s.name)}</text>
        </g>
      ))}
    </g>
  );

  let body: React.ReactNode;
  if (isRound) {
    const s = data.series[0]!;
    const vals = s.values.map((v) => Math.max(0, v ?? 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = W / 2 - 90;
    const cy = PAD.t + ih / 2 + 10;
    const r = Math.min(iw, ih) / 2;
    const ri = kind === "doughnut" ? r * 0.58 : 0;
    const starts = vals.map((_, i) => -Math.PI / 2 + (vals.slice(0, i).reduce((x, y) => x + y, 0) / total) * Math.PI * 2);
    body = (
      <g>
        {vals.map((v, i) => {
          const a0 = starts[i]!;
          const a1 = a0 + (v / total) * Math.PI * 2;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const pt = (rad: number, a: number) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
          const p =
            v === total
              ? `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}Z${ri ? `M${cx} ${cy - ri}A${ri} ${ri} 0 1 0 ${cx - 0.01} ${cy - ri}Z` : ""}`
              : ri
                ? `M${pt(r, a0)}A${r} ${r} 0 ${large} 1 ${pt(r, a1)}L${pt(ri, a1)}A${ri} ${ri} 0 ${large} 0 ${pt(ri, a0)}Z`
                : `M${cx} ${cy}L${pt(r, a0)}A${r} ${r} 0 ${large} 1 ${pt(r, a1)}Z`;
          return (
            <path key={i} d={p} fill={CHART_COLOURS[i % 8]} fillRule="evenodd" stroke="var(--chart-bg, #fff)" strokeWidth={1.5}>
              <title>{`${data.labels[i]}: ${v} (${Math.round((v / total) * 100)}%)`}</title>
            </path>
          );
        })}
        <g fontSize={11} transform={`translate(${cx + r + 32}, ${cy - Math.min(vals.length, 12) * 9})`}>
          {vals.slice(0, 12).map((v, i) => (
            <g key={i} transform={`translate(0, ${i * 18})`}>
              <rect width={10} height={10} y={-9} rx={2} fill={CHART_COLOURS[i % 8]} />
              <text x={16} fill="currentColor">{`${clip(data.labels[i] ?? "", 18)} · ${Math.round((v / total) * 100)}%`}</text>
            </g>
          ))}
        </g>
      </g>
    );
  } else if (kind === "scatter") {
    const xs = data.series.length > 1 ? data.series[0]!.values : data.labels.map((_, i) => i + 1);
    const ys = data.series.length > 1 ? data.series.slice(1) : data.series;
    const real = (v: (number | null)[]) => v.filter((x): x is number => x !== null);
    const sx = niceScale(Math.min(...real(xs)), Math.max(...real(xs)));
    const sy = niceScale(Math.min(...ys.flatMap((s) => real(s.values))), Math.max(...ys.flatMap((s) => real(s.values))));
    const px = (v: number) => ((v - sx.lo) / (sx.hi - sx.lo || 1)) * iw;
    const py = (v: number) => ih - ((v - sy.lo) / (sy.hi - sy.lo || 1)) * ih;
    const steps = (s: { lo: number; hi: number; step: number }) => Array.from({ length: Math.round((s.hi - s.lo) / s.step) + 1 }, (_, i) => +(s.lo + i * s.step).toFixed(10));
    body = (
      <g transform={`translate(${PAD.l}, ${PAD.t})`} fontSize={10}>
        {steps(sy).map((t) => (
          <g key={`y${t}`} transform={`translate(0, ${py(t)})`}>
            <line x2={iw} stroke="currentColor" strokeOpacity={0.12} />
            <text x={-8} dy="0.32em" textAnchor="end" fill="currentColor" fillOpacity={0.7}>{fmt(t)}</text>
          </g>
        ))}
        {steps(sx).map((t) => (
          <text key={`x${t}`} x={px(t)} y={ih + 14} textAnchor="middle" fill="currentColor" fillOpacity={0.7}>{fmt(t)}</text>
        ))}
        {ys.map((s, si) =>
          s.values.map((v, i) => {
            const x = xs[i] ?? null;
            return v === null || x === null ? null : (
              <circle key={`${si}:${i}`} cx={px(x)} cy={py(v)} r={4} fill={CHART_COLOURS[(data.series.indexOf(s)) % 8]} fillOpacity={0.8}>
                <title>{`${s.name}: ${x}, ${v}`}</title>
              </circle>
            );
          }),
        )}
      </g>
    );
  } else if (kind === "radar") {
    const cx = W / 2;
    const cy = PAD.t + ih / 2 + 8;
    const r = Math.min(iw, ih) / 2 - 6;
    const at = (i: number, k: number) => [cx + r * k * Math.sin((i / n) * Math.PI * 2), cy - r * k * Math.cos((i / n) * Math.PI * 2)] as const;
    const ring = (k: number) => data.labels.map((_, i) => at(i, k).map((x) => x.toFixed(1)).join(",")).join(" ");
    const part = (v: number | null) => ((v ?? 0) - lo) / (hi - lo || 1);
    body = (
      <g fontSize={10}>
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={ring(k)} fill="none" stroke="currentColor" strokeOpacity={0.15} />
        ))}
        {data.labels.map((l, i) => {
          const [x, y] = at(i, 1);
          const [tx, ty] = at(i, 1.09);
          return (
            <g key={i}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke="currentColor" strokeOpacity={0.12} />
              <text x={tx} y={ty} dy="0.32em" textAnchor={Math.abs(tx - cx) < 8 ? "middle" : tx > cx ? "start" : "end"} fill="currentColor" fillOpacity={0.8}>{clip(l, 12)}</text>
            </g>
          );
        })}
        {data.series.map((s, si) => (
          <polygon key={si} points={s.values.map((v, i) => at(i, part(v)).map((x) => x.toFixed(1)).join(",")).join(" ")} fill={CHART_COLOURS[si % 8]} fillOpacity={0.12} stroke={CHART_COLOURS[si % 8]} strokeWidth={2} strokeLinejoin="round">
            <title>{s.name}</title>
          </polygon>
        ))}
      </g>
    );
  } else {
    const horizontal = kind === "bar" || kind === "stackedBar";
    const scale = (v: number) => ((v - lo) / (hi - lo || 1)) * (horizontal ? iw : ih);
    const zero = scale(0);
    const ticks = [] as number[];
    for (let t = lo; t <= hi + step / 2; t += step) ticks.push(+t.toFixed(10));
    const band = (horizontal ? ih : iw) / Math.max(1, n);
    const groupW = band * 0.75;
    const lined = kind === "line" || kind === "area";
    // The last series of a combined chart is its line.
    const lineAt = kind === "combo" && data.series.length > 1 ? data.series.length - 1 : -1;
    const barW = groupW / (lined || stacked ? 1 : data.series.length - (lineAt >= 0 ? 1 : 0));
    body = (
      <g transform={`translate(${PAD.l}, ${PAD.t})`} fontSize={10}>
        {ticks.map((t) =>
          horizontal ? (
            <g key={t} transform={`translate(${scale(t)}, 0)`}>
              <line y2={ih} stroke="currentColor" strokeOpacity={0.12} />
              <text y={ih + 14} textAnchor="middle" fill="currentColor" fillOpacity={0.7}>{fmt(t)}</text>
            </g>
          ) : (
            <g key={t} transform={`translate(0, ${ih - scale(t)})`}>
              <line x2={iw} stroke="currentColor" strokeOpacity={0.12} />
              <text x={-8} dy="0.32em" textAnchor="end" fill="currentColor" fillOpacity={0.7}>{fmt(t)}</text>
            </g>
          ),
        )}
        {data.labels.map((l, i) =>
          n <= 40 || i % Math.ceil(n / 40) === 0 ? (
            horizontal ? (
              <text key={i} x={-8} y={i * band + band / 2} dy="0.32em" textAnchor="end" fill="currentColor" fillOpacity={0.8}>{clip(l, 10)}</text>
            ) : (
              <text key={i} transform={`translate(${i * band + band / 2}, ${ih + 14}) rotate(${n > 8 ? -35 : 0})`} textAnchor={n > 8 ? "end" : "middle"} fill="currentColor" fillOpacity={0.8}>{clip(l, 12)}</text>
            )
          ) : null,
        )}
        {data.series.map((s, si) =>
              lined || si === lineAt ? null : s.values.map((v, i) => {
                if (v === null) return null;
                const at = i * band + (band - groupW) / 2 + (stacked ? 0 : si * barW);
                const under = stacked ? data.series.slice(0, si).reduce((t, x) => t + (Math.sign(x.values[i] ?? 0) === Math.sign(v) ? x.values[i]! : 0), 0) : 0;
                const from = scale(under);
                const len = scale(under + v) - from;
                return horizontal ? (
                  <rect key={`${si}:${i}`} x={from + Math.min(0, len)} y={at} width={Math.abs(len)} height={Math.max(1, barW - 2)} rx={2} fill={CHART_COLOURS[si % 8]}>
                    <title>{`${data.labels[i]} · ${s.name}: ${v}`}</title>
                  </rect>
                ) : (
                  <rect key={`${si}:${i}`} x={at} y={ih - from - Math.max(0, len)} width={Math.max(1, barW - 2)} height={Math.abs(len)} rx={2} fill={CHART_COLOURS[si % 8]}>
                    <title>{`${data.labels[i]} · ${s.name}: ${v}`}</title>
                  </rect>
                );
              }),
            )}
        {data.series.map((s, si) => {
              if (!lined && si !== lineAt) return null;
              const pts = s.values.map((v, i) => (v === null ? null : ([i * band + band / 2, ih - scale(v)] as const)));
              const d = pts.reduce((acc, p, i) => (p ? `${acc}${acc && pts[i - 1] ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}` : acc), "");
              return (
                <g key={si}>
                  {kind === "area" && pts.every((p) => p) && pts.length > 1 ? <path d={`${d}L${pts[pts.length - 1]![0].toFixed(1)} ${(ih - zero).toFixed(1)}L${pts[0]![0].toFixed(1)} ${(ih - zero).toFixed(1)}Z`} fill={CHART_COLOURS[si % 8]} fillOpacity={0.16} /> : null}
                  <path d={d} fill="none" stroke={CHART_COLOURS[si % 8]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {n <= 60 ? pts.map((p, i) => (p ? <circle key={i} cx={p[0]} cy={p[1]} r={3} fill={CHART_COLOURS[si % 8]}><title>{`${data.labels[i]}: ${s.values[i]}`}</title></circle> : null)) : null}
                </g>
              );
            })}
        {horizontal ? <line x1={zero} x2={zero} y2={ih} stroke="currentColor" strokeOpacity={0.4} /> : <line y1={ih - zero} y2={ih - zero} x2={iw} stroke="currentColor" strokeOpacity={0.4} />}
      </g>
    );
  }

  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${kind} chart`} className="h-auto w-full text-ink" fontFamily="system-ui, -apple-system, Segoe UI, sans-serif">
      <rect width={W} height={H} fill="var(--chart-bg, transparent)" />
      {bare ? null : <text x={PAD.l} y={22} fontSize={14} fontWeight={600} fill="currentColor">{title}</text>}
      {body}
      {isRound ? null : legend}
    </svg>
  );
}

/** Insert → Chart. The chart is a picture made from the selection; it isn't stored in the spreadsheet file. */
export function ChartDialog({ data, open, onOpenChange, sheetName, onSaveImage, onAddToBook }: { data: ChartData; open: boolean; onOpenChange: (o: boolean) => void; sheetName: string; onSaveImage: (name: string, png: Blob) => Promise<void>; onAddToBook?: (kind: ChartKind, title: string) => void }) {
  const [kind, setKind] = useState<ChartKind>("column");
  const [title, setTitle] = useState(() => (data.series.length === 1 ? data.series[0]!.name : sheetName));
  const svg = useRef<SVGSVGElement>(null);
  const toast = useToast();
  const many = useMemo(() => data.series.length > 1, [data]);

  /** A standalone copy of the chart with concrete colours (no CSS variables). */
  const svgText = () => {
    const node = svg.current!.cloneNode(true) as SVGSVGElement;
    node.setAttribute("color", "#1f2328");
    node.setAttribute("width", String(W * 2));
    node.setAttribute("height", String(H * 2));
    return new XMLSerializer().serializeToString(node).replace(/var\(--chart-bg[^)]*\)/g, "#ffffff");
  };
  const png = async () => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText())}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = W * 2;
    canvas.height = H * 2;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("The image couldn't be made."))), "image/png"));
  };
  const safe = (title.trim() || "Chart").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Chart from your selection"
      description={onAddToBook ? "Add the chart to this spreadsheet as a real Excel chart that follows the cells, or save it as a picture." : "Charts made here are pictures of the cells you selected. In an .xlsx file you're editing, they can also go into the spreadsheet itself."}
      width={760}
      footer={
        <>
          <Button variant="ghost" icon={<Download size={14} aria-hidden />} onClick={() => downloadBlob(`${safe}.svg`, new Blob([svgText()], { type: "image/svg+xml" }))}>
            SVG
          </Button>
          <Button variant="ghost" icon={<Download size={14} aria-hidden />} onClick={() => void png().then((b) => downloadBlob(`${safe}.png`, b)).catch((e: Error) => toast.show({ message: e.message, tone: "danger" }))}>
            PNG
          </Button>
          {onAddToBook ? (
            <Button variant="ghost" icon={<FilePlus2 size={14} aria-hidden />} onClick={() => void png().then((b) => onSaveImage(`${safe}.png`, b)).catch((e: Error) => toast.show({ message: e.message, tone: "danger" }))}>
              Save as picture
            </Button>
          ) : null}
          <Button
            variant="primary"
            icon={onAddToBook ? <ChartColumn size={14} aria-hidden /> : <FilePlus2 size={14} aria-hidden />}
            onClick={() =>
              onAddToBook
                ? onAddToBook(kind, title)
                : void png()
                    .then((b) => onSaveImage(`${safe}.png`, b))
                    .catch((e: Error) => toast.show({ message: e.message, tone: "danger" }))
            }
          >
            {onAddToBook ? "Add to spreadsheet" : "Save image to library"}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-2">Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ChartKind)} className="h-8 rounded-sm border border-line bg-surface px-2 outline-none focus:shadow-focus">
            {CHART_KINDS.map((k) => (
              <option key={k} value={k}>
                {CHART_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[200px] flex-1 items-center gap-2 text-sm">
          <span className="text-ink-2">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-surface px-2 outline-none focus:shadow-focus" />
        </label>
      </div>
      {round(kind) && many ? <p className="mb-2 text-xs text-ink-3">A {kind} chart shows one series: “{data.series[0]!.name}”.</p> : null}
      <div className="crate-enter rounded-md border border-line-subtle bg-surface p-2" key={kind}>
        {kind === "scatter" && !many ? <p className="px-2 text-xs text-ink-3">Select two or more columns of numbers to plot one against another.</p> : null}
        <ChartSvg data={data} kind={kind} title={title} svgRef={svg} />
      </div>
    </Dialog>
  );
}
