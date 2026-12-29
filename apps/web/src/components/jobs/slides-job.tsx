"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, Segmented, Tooltip } from "@crate/ui";
import { ArrowDown, ArrowUp, Loader2, Presentation, Quote, Square, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { readableByAi } from "@/lib/ai/readable";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { seesPictures } from "@/lib/ai/ai";
import { planDeck, type DeckPlan, type SlideChart, type SlidePlan } from "@/lib/ai/deck";
import { fileHref } from "@/lib/places";
import { LOOKS, planToPptx, type Look } from "@/lib/slides/plan-deck";
import { spotLabel } from "@/lib/spot";
import { AiNote, DropFiles, FileChip, useProof, useStartFiles, useStopper } from "./parts";

const canUse = (f: FileRecord) => f.formatId !== "canvas" && readableByAi(f);

/** The chart as it will look, small. */
function MiniChart({ chart, look }: { chart: SlideChart; look: Look }) {
  const c = LOOKS[look];
  const [W, H] = [240, 128];
  const max = Math.max(...chart.values, 0);
  const min = Math.min(...chart.values, 0);
  const span = max - min || 1;
  const n = chart.values.length;
  const fill = `#${c.series[0]}`;
  const y = (v: number) => H - 14 - ((v - min) / span) * (H - 24);
  const label = `${chart.kind} chart: ${chart.labels.map((l, i) => `${l} ${chart.values[i]}`).join(", ")}`;
  if (chart.kind === "pie") {
    const total = chart.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const parts = chart.values.reduce<{ from: number; to: number }[]>((all, v) => [...all, { from: all.at(-1)?.to ?? 0, to: (all.at(-1)?.to ?? 0) + Math.max(0, v) / total }], []);
    const at = (t: number, r: number) => `${64 + r * Math.sin(t * 2 * Math.PI)} ${64 - r * Math.cos(t * 2 * Math.PI)}`;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-full w-full">
        {parts.map((p, i) => (
          <path key={i} d={`M64 64 L${at(p.from, 56)} A56 56 0 ${p.to - p.from > 0.5 ? 1 : 0} 1 ${at(Math.min(p.to, p.from + 0.9999), 56)} Z`} fill={`#${c.series[i % c.series.length]}`} stroke={`#${c.bg}`} strokeWidth={2} />
        ))}
        {chart.labels.slice(0, 5).map((l, i) => (
          <text key={i} x={140} y={24 + i * 20} fontSize={10} fill={`#${c.ink}`}>
            <tspan fill={`#${c.series[i % c.series.length]}`}>● </tspan>
            {l.slice(0, 16)}
          </text>
        ))}
      </svg>
    );
  }
  if (chart.kind === "bar") {
    const h = (H - 6) / n;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-full w-full">
        {chart.values.map((v, i) => (
          <g key={i}>
            <text x={62} y={4 + i * h + h / 2 + 3} fontSize={Math.min(10, h * 0.7)} textAnchor="end" fill={`#${c.soft}`}>
              {chart.labels[i]!.slice(0, 12)}
            </text>
            <rect x={68} y={4 + i * h + h * 0.18} width={Math.max(1, (Math.max(0, v) / (max || 1)) * (W - 76))} height={h * 0.64} rx={2} fill={fill} />
          </g>
        ))}
      </svg>
    );
  }
  const step = (W - 8) / n;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-full w-full">
      <line x1={4} x2={W - 4} y1={y(0)} y2={y(0)} stroke={`#${c.line}`} />
      {chart.kind === "line" ? (
        <polyline fill="none" stroke={fill} strokeWidth={2.5} strokeLinejoin="round" points={chart.values.map((v, i) => `${4 + step * (i + 0.5)},${y(v)}`).join(" ")} />
      ) : (
        chart.values.map((v, i) => <rect key={i} x={4 + step * i + step * 0.18} width={step * 0.64} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={2} fill={fill} />)
      )}
      {n <= 8 ? (
        chart.labels.map((l, i) => (
          <text key={i} x={4 + step * (i + 0.5)} y={H - 3} fontSize={8.5} textAnchor="middle" fill={`#${c.soft}`}>
            {l.slice(0, Math.max(3, Math.floor(step / 5)))}
          </text>
        ))
      ) : null}
    </svg>
  );
}

/** One slide as it will look; the words can be changed right on it. */
function SlideCard({ s, n, of, look, onChange, onMove, onRemove, onProof }: { s: SlidePlan; n: number; of: number; look: Look; onChange: (p: Partial<SlidePlan>) => void; onMove: (by: -1 | 1) => void; onRemove: () => void; onProof: () => void }) {
  const c = LOOKS[look];
  const field = "w-full resize-none rounded-sm bg-transparent px-1 outline-none transition-shadow [field-sizing:content] hover:shadow-[0_0_0_1px_rgba(128,128,150,0.35)] focus:shadow-[0_0_0_2px_var(--accent)]";
  const side = s.points.length > 0 || !!s.big;
  return (
    <li className="group">
      <div className="relative flex aspect-video flex-col overflow-hidden rounded-lg border border-line-subtle p-[5%] shadow-0" style={{ background: `#${c.bg}`, color: `#${c.ink}` }}>
        <textarea aria-label={`Title of slide ${n}`} rows={1} value={s.title} onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, " ") })} className={cx(field, "text-[15px] font-bold leading-[1.25]")} />
        <div className="mt-2 flex min-h-0 flex-1 gap-3">
          {side ? (
            <div className={cx("min-w-0 space-y-1 overflow-hidden", s.chart ? "w-[42%]" : "w-full")}>
              {s.big ? (
                <p className="px-1 text-[26px] font-bold leading-[1.1] tracking-[-0.02em]" style={{ color: `#${c.accent}` }}>
                  {s.big}
                </p>
              ) : null}
              <textarea aria-label={`Points on slide ${n}, one on each line`} value={s.points.join("\n")} onChange={(e) => onChange({ points: e.target.value.split("\n") })} className={cx(field, "text-[11.5px] leading-[1.55]")} />
            </div>
          ) : null}
          {s.chart ? (
            <div className="min-h-0 min-w-0 flex-1">
              <MiniChart chart={s.chart} look={look} />
            </div>
          ) : null}
        </div>
      </div>
      <div className="mt-1.5 flex h-7 items-center gap-1">
        <span className="text-xs tabular-nums text-ink-3">{n}</span>
        {s.spot ? (
          <Tooltip content={<span className="line-clamp-6 max-w-[320px]">“{s.quote}”</span>}>
            <button type="button" onClick={onProof} className="ml-1 inline-flex items-center gap-1 rounded-xs bg-accent/10 px-1.5 py-0.5 text-2xs font-medium text-accent outline-none hover:bg-accent/20 focus-visible:shadow-focus">
              <Quote size={10} aria-hidden />
              {spotLabel(s.spot) || "Source"}
            </button>
          </Tooltip>
        ) : (
          <span className="ml-1 rounded-xs bg-warn/12 px-1.5 py-0.5 text-2xs font-medium text-warn">No source</span>
        )}
        {s.odd.length ? (
          <Tooltip content={`Crate couldn't find ${s.odd.join(", ")} in the file.`}>
            <span tabIndex={0} className="cursor-help rounded-xs bg-warn/12 px-1.5 py-0.5 text-2xs font-medium text-warn outline-none focus-visible:shadow-focus">
              Check {s.odd[0]}
            </span>
          </Tooltip>
        ) : null}
        <span className="flex-1" />
        <span className="flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
          <IconButton label={`Move slide ${n} earlier`} size="xs" disabled={n === 1} onClick={() => onMove(-1)}>
            <ArrowUp size={12} aria-hidden />
          </IconButton>
          <IconButton label={`Move slide ${n} later`} size="xs" disabled={n === of} onClick={() => onMove(1)}>
            <ArrowDown size={12} aria-hidden />
          </IconButton>
          <IconButton label={`Remove slide ${n}`} size="xs" onClick={onRemove}>
            <Trash2 size={12} aria-hidden />
          </IconButton>
        </span>
      </div>
    </li>
  );
}

export default function SlidesJob() {
  const start = useStartFiles();
  const { snapshot, createFile } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const ai = useAi();
  const read = useReadings();
  const { show, proof, pane } = useProof();
  const [picked, setPicked] = useState<string | null>(null);
  const [count, setCount] = useState("6");
  const [wish, setWish] = useState("");
  const [look, setLook] = useState<Look>("clean");
  const [plan, setPlan] = useState<(DeckPlan & { cut: boolean }) | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { busy, run, stop } = useStopper();
  const file = snapshot.files.find((f) => f.id === (picked ?? start[0]?.id)) ?? null;

  const go = () =>
    run(async (signal) => {
      if (!file || !requireAccount("ask")) return;
      const settings = await ai.start();
      if (!settings) return;
      setProblem(null);
      try {
        const r = await read(file.id);
        const got = await planDeck(settings, seesPictures(settings) ? r : { ...r, picture: undefined }, Number(count), wish, signal);
        if (!got.slides.length) throw new Error("There wasn't enough in this file to make slides from.");
        setPlan(got);
      } catch (e) {
        if (!signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
      }
    });
  const change = (id: string, p: Partial<SlidePlan>) => setPlan((x) => x && { ...x, slides: x.slides.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  const move = (i: number, by: -1 | 1) =>
    setPlan((x) => {
      if (!x) return x;
      const slides = [...x.slides];
      const [s] = slides.splice(i, 1);
      slides.splice(i + by, 0, s!);
      return { ...x, slides };
    });
  const save = async () => {
    if (!plan || !file || !requireAccount("create")) return;
    setSaving(true);
    try {
      const clean = { ...plan, slides: plan.slides.map((s) => ({ ...s, points: s.points.map((p) => p.trim()).filter(Boolean) })) };
      const made = await createFile(`${file.name.replace(/\.[^.]+$/, "")} – slides.pptx`, file.folderId, await planToPptx(clean, look, file.name));
      navigate(fileHref(made.id));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (!file) return <DropFiles title="What should the presentation be about?" note="A report, a sheet, notes or a PDF. Charts are drawn from the real numbers in it, and every slide keeps its source." accept={canUse} icon={<Presentation size={22} aria-hidden />} action="Choose a file" onFiles={([f]) => f && setPicked(f.id)} />;
  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <FileChip
            file={file}
            onRemove={
              busy
                ? undefined
                : () => {
                    setPicked("");
                    setPlan(null);
                    if (start[0]) navigate("/app/tools/?t=slides");
                  }
            }
          />
          <Segmented label="How many slides" value={count} onValueChange={setCount} options={["4", "6", "10"].map((v) => ({ value: v, label: `${v} slides` }))} />
        </div>
        <input aria-label="What should it be like?" className={inputClass} value={wish} maxLength={600} placeholder="Who is it for, or what matters most? You can leave this empty." onChange={(e) => setWish(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <Button icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button variant={plan ? "secondary" : "primary"} icon={<Presentation size={14} aria-hidden />} onClick={() => void go()}>
              {plan ? "Plan it again" : "Plan the slides"}
            </Button>
          )}
          {plan ? (
            <>
              <Segmented label="Look" value={look} onValueChange={(v) => setLook(v as Look)} options={Object.entries(LOOKS).map(([value, l]) => ({ value, label: l.label }))} />
              <span className="flex-1" />
              <Button variant="primary" disabled={saving || !plan.slides.length} icon={saving ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Presentation size={14} aria-hidden />} onClick={() => void save()}>
                Make the PowerPoint
              </Button>
            </>
          ) : null}
        </div>
        {busy ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> Reading the file and planning…
          </p>
        ) : null}
        {problem ? (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
            <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" /> {problem}
          </p>
        ) : null}
        {plan ? (
          <>
            {plan.cut ? <p className="text-xs text-ink-2">This file is long, so the slides come from the parts that matter most to it.</p> : null}
            <ol className={cx("grid gap-x-4 gap-y-3 sm:grid-cols-2", proof ? "" : "xl:grid-cols-3")}>
              <li>
                <div className="flex aspect-video flex-col justify-center rounded-lg border border-line-subtle p-[7%]" style={{ background: `#${LOOKS[look].open}`, color: `#${LOOKS[look].openInk}` }}>
                  <span className="mb-3 h-[3px] w-8" style={{ background: `#${LOOKS[look].accent}` }} />
                  <textarea aria-label="Title of the presentation" rows={1} value={plan.title} onChange={(e) => setPlan({ ...plan, title: e.target.value.replace(/\n/g, " ") })} className="w-full resize-none rounded-sm bg-transparent text-[20px] font-bold leading-[1.2] outline-none [field-sizing:content] focus:shadow-[0_0_0_2px_var(--accent)]" />
                  <textarea aria-label="Line under the title" rows={1} value={plan.subtitle} onChange={(e) => setPlan({ ...plan, subtitle: e.target.value.replace(/\n/g, " ") })} className="mt-1.5 w-full resize-none rounded-sm bg-transparent text-[12px] opacity-75 outline-none [field-sizing:content] focus:shadow-[0_0_0_2px_var(--accent)]" />
                </div>
                <p className="mt-1.5 h-7 text-xs leading-7 text-ink-3">Opening</p>
              </li>
              {plan.slides.map((s, i) => (
                <SlideCard key={s.id} s={s} n={i + 1} of={plan.slides.length} look={look} onChange={(p) => change(s.id, p)} onMove={(by) => move(i, by)} onRemove={() => setPlan({ ...plan, slides: plan.slides.filter((x) => x.id !== s.id) })} onProof={() => s.spot && show({ id: file.id, name: file.name, ...(s.spot.page ? { page: s.spot.page } : {}), ...(s.spot.text ? { text: s.spot.text } : {}), ...(s.spot.sheet ? { sheet: s.spot.sheet } : {}), ...(s.spot.cell ? { cell: s.spot.cell } : {}), quote: s.quote ?? s.title })} />
              ))}
            </ol>
            <p className="text-xs text-ink-3">Press any words to change them. What to say is in each slide&apos;s notes.</p>
          </>
        ) : null}
        <AiNote without="Planning slides needs an AI." />
      </div>
      {proof ? pane : null}
    </div>
  );
}
