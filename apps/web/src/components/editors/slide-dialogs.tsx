"use client";

import { Button, cx, Dialog, IconButton } from "@crate/ui";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { ChartSpec } from "@/lib/slides/charts";
import { EFFECTS, TRANSITIONS, type Animation, type Effect, type Motion, type Transition } from "@/lib/slides/motion";
import type { SlideObject } from "@/lib/slides/studio";

const field = "h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus";
const CHARTS: [ChartSpec["kind"], string][] = [["column", "Columns"], ["bar", "Bars"], ["line", "Line"], ["area", "Area"], ["pie", "Pie"], ["doughnut", "Doughnut"]];

export const NEW_CHART: ChartSpec = { kind: "column", title: "Chart title", labels: ["Item 1", "Item 2", "Item 3", "Item 4"], series: [{ name: "Series 1", values: [4, 7, 5, 9] }, { name: "Series 2", values: [3, 4, 6, 5] }] };

/** A chart's kind, title and numbers, in a small grid that takes a paste from a spreadsheet. */
export function ChartDialog({ spec, fresh, onClose, onSave }: { spec: ChartSpec; fresh: boolean; onClose: () => void; onSave: (s: ChartSpec) => void }) {
  const [kind, setKind] = useState(spec.kind);
  const [title, setTitle] = useState(spec.title);
  const [grid, setGrid] = useState<string[][]>(() => [["", ...spec.series.map((s) => s.name)], ...spec.labels.map((l, i) => [l, ...spec.series.map((s) => (s.values[i] == null ? "" : String(s.values[i])))])]);
  const rows = grid.length;
  const cols = grid[0]!.length;
  const put = (r: number, c: number, text: string[][]) =>
    setGrid((g) => {
      const h = Math.min(201, Math.max(g.length, r + text.length));
      const w = Math.min(13, Math.max(g[0]!.length, c + Math.max(...text.map((t) => t.length))));
      return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => text[y - r]?.[x - c] ?? g[y]?.[x] ?? ""));
    });
  const number = (s: string) => {
    const t = s.replace(/[,\s₹$€£%]/g, "");
    return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null;
  };
  const save = () => onSave({ kind, title: title.trim(), labels: grid.slice(1).map((r) => r[0]!), series: grid[0]!.slice(1).map((name, i) => ({ name: name || `Series ${i + 1}`, values: grid.slice(1).map((r) => number(r[i + 1]!)) })) });
  const bad = grid.slice(1).some((r) => r.slice(1).some((v) => v.trim() !== "" && number(v) === null));
  const round = kind === "pie" || kind === "doughnut";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={fresh ? "Add a chart" : "Edit chart"}
      description="Names go in the first column, numbers beside them. You can paste cells from a spreadsheet."
      width={680}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            {fresh ? "Add chart" : "Save chart"}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-end gap-3 text-xs text-ink-2">
        <label className="flex flex-col gap-1">
          Kind
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as ChartSpec["kind"])}>
            {CHARTS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[200px] flex-1 flex-col gap-1">
          Title
          <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
      </div>
      <div className="max-h-[42vh] overflow-auto rounded-sm border border-line">
        <table className="w-full border-collapse text-sm">
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                {row.map((v, c) => (
                  <td key={c} className={cx("border border-line-subtle p-0", (r === 0 || c === 0) && "bg-sunken")}>
                    {r === 0 && c === 0 ? null : (
                      <input
                        aria-label={r === 0 ? `Name of series ${c}` : c === 0 ? `Name of row ${r}` : `${row[0] || `Row ${r}`}, ${grid[0]![c] || `series ${c}`}`}
                        value={v}
                        inputMode={r && c ? "decimal" : "text"}
                        onChange={(e) => put(r, c, [[e.target.value]])}
                        onPaste={(e) => {
                          const t = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, "");
                          if (!/[\t\n]/.test(t)) return;
                          e.preventDefault();
                          put(r, c, t.split("\n").map((l) => l.split("\t")));
                        }}
                        className={cx("block w-full min-w-[84px] bg-transparent px-2 py-1.5 outline-none focus:shadow-focus", r > 0 && c > 0 && "text-right tabular-nums", r > 0 && c > 0 && v.trim() !== "" && number(v) === null && "text-danger", (r === 0 || c === 0) && "font-medium")}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <Button size="xs" onClick={() => put(rows, 0, [Array.from({ length: cols }, (_, i) => (i ? "" : `Item ${rows}`))])}>
          Add row
        </Button>
        <Button size="xs" disabled={cols > 12} onClick={() => put(0, cols, [[`Series ${cols}`]])}>
          Add series
        </Button>
        <Button size="xs" variant="ghost" disabled={rows < 3} onClick={() => setGrid(grid.slice(0, -1))}>
          Remove last row
        </Button>
        <Button size="xs" variant="ghost" disabled={cols < 3} onClick={() => setGrid(grid.map((r) => r.slice(0, -1)))}>
          Remove last series
        </Button>
      </div>
      {bad ? <p className="mt-2 text-xs text-danger">Cells in red aren&apos;t numbers, so they&apos;re left out of the chart.</p> : null}
      {round && cols > 2 ? <p className="mt-2 text-xs text-ink-3">{kind === "pie" ? "A pie" : "A doughnut"} shows the first series only.</p> : null}
    </Dialog>
  );
}

type Edges = { l: number; t: number; r: number; b: number };

/** Drag the edges of the frame to choose what stays visible. */
export function CropDialog({ blob, crop, onClose, onSave }: { blob: Blob; crop: Edges; onClose: () => void; onSave: (c: Edges) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [v, setV] = useState(crop);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: Edges; h: readonly [number, number] } | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address only exists once made, and is released with the dialog
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  const grab = (e: ReactPointerEvent, h: readonly [number, number]) => {
    e.stopPropagation();
    area.current!.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: v, h };
  };
  const pull = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const box = area.current!.getBoundingClientRect();
    const dx = (e.clientX - d.x) / box.width;
    const dy = (e.clientY - d.y) / box.height;
    const keep = (x: number, max: number) => Math.max(0, Math.min(max, x));
    const f = d.from;
    if (d.h[0] === 0.5 && d.h[1] === 0.5) {
      const mx = Math.max(-f.l, Math.min(f.r, dx));
      const my = Math.max(-f.t, Math.min(f.b, dy));
      return setV({ l: f.l + mx, r: f.r - mx, t: f.t + my, b: f.b - my });
    }
    setV({ l: d.h[0] === 0 ? keep(f.l + dx, 0.95 - f.r) : f.l, r: d.h[0] === 1 ? keep(f.r - dx, 0.95 - f.l) : f.r, t: d.h[1] === 0 ? keep(f.t + dy, 0.95 - f.b) : f.t, b: d.h[1] === 1 ? keep(f.b - dy, 0.95 - f.t) : f.b });
  };
  const SIDES: [keyof Edges, string][] = [["l", "Left"], ["t", "Top"], ["r", "Right"], ["b", "Bottom"]];
  const other = { l: "r", r: "l", t: "b", b: "t" } as const;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Crop picture"
      description="The hidden part stays in the file, so you can bring it back later."
      width={640}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setV({ l: 0, t: 0, r: 0, b: 0 })}>
            Show it all
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(v)}>
            Crop
          </Button>
        </>
      }
    >
      <div className="grid place-items-center rounded-sm bg-sunken p-4">
        <div ref={area} className="relative touch-none select-none" onPointerMove={pull} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
          {url ? <img src={url} alt="" draggable={false} className="block max-h-[42vh] max-w-full" /> : null}
          <div className="absolute cursor-move outline outline-2 outline-[var(--accent)]" style={{ left: `${v.l * 100}%`, top: `${v.t * 100}%`, right: `${v.r * 100}%`, bottom: `${v.b * 100}%`, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.5)", clipPath: "none" }} onPointerDown={(e) => grab(e, [0.5, 0.5])}>
            {([[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]] as const).map((h) => (
              <span key={h.join()} aria-hidden className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--accent)] bg-white before:absolute before:-inset-2" style={{ left: `${h[0] * 100}%`, top: `${h[1] * 100}%` }} onPointerDown={(e) => grab(e, h)} />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-ink-2">
        {SIDES.map(([k, label]) => (
          <label key={k} className="flex items-center gap-1.5">
            {label}
            <input type="number" min={0} max={95} className={cx(field, "w-[70px]")} value={Math.round(v[k] * 100)} onChange={(e) => setV({ ...v, [k]: Math.max(0, Math.min(0.95 - v[other[k]], Number(e.target.value) / 100 || 0)) })} />%
          </label>
        ))}
      </div>
    </Dialog>
  );
}

const SPEEDS: [Transition["speed"], string][] = [["fast", "Fast"], ["med", "Medium"], ["slow", "Slow"]];
const STARTS: [Animation["start"], string][] = [["click", "On click"], ["with", "With the one before"], ["after", "After the one before"]];

/** How a slide arrives, and what appears on it step by step. */
export function MotionPanel({ motion, objects, picked, onTransition, onAnimations, onPick, onClose }: { motion: Motion; objects: SlideObject[]; picked: string[]; onTransition: (t: Transition, all: boolean) => void; onAnimations: (a: Animation[]) => void; onPick: (id: string) => void; onClose: () => void }) {
  const { transition: t, animations } = motion;
  const [replacing, setReplacing] = useState(false);
  const locked = motion.kept && !replacing;
  const name = (id: string) => {
    const o = objects.find((x) => x.id === id);
    return o ? o.text?.trim().split("\n")[0]?.slice(0, 40) || o.name : "Something on the slide";
  };
  const change = (i: number, a: Partial<Animation>) => onAnimations(animations.map((x, k) => (k === i ? { ...x, ...a } : x)));
  const move = (i: number, d: number) => {
    const next = [...animations];
    next.splice(i + d, 0, ...next.splice(i, 1));
    onAnimations(next);
  };
  const add = (effect: Effect) => onAnimations([...animations, ...objects.filter((o) => picked.includes(o.id) && !animations.some((a) => a.id === o.id)).map((o): Animation => ({ id: o.id, effect, start: "click" }))]);
  const canAdd = !locked && picked.some((id) => !animations.some((a) => a.id === id));
  return (
    <aside aria-label="Motion" className="flex w-[264px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line-subtle bg-surface p-3 text-xs text-ink-2 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10 max-md:shadow-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">Motion</h3>
        <IconButton label="Close motion" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      <section className="flex flex-col gap-2">
        <h4 className="font-semibold text-ink">When this slide arrives</h4>
        <label className="flex items-center justify-between gap-2">
          Transition
          <select className={field} value={t.effect} onChange={(e) => onTransition({ ...t, effect: e.target.value as Transition["effect"] }, false)}>
            {t.effect === "other" ? <option value="other">Made in PowerPoint</option> : null}
            {TRANSITIONS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-2">
          Speed
          <select className={field} disabled={t.effect === "none" || t.effect === "other"} value={t.speed} onChange={(e) => onTransition({ ...t, speed: e.target.value as Transition["speed"] }, false)}>
            {SPEEDS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-2">
          Move on after (seconds)
          <input key={`${t.after}`} type="number" min={0} max={3600} placeholder="click" disabled={t.effect === "other"} defaultValue={t.after ?? ""} onBlur={(e) => { const v = e.target.value === "" ? null : Math.max(0, Number(e.target.value)); if (v !== t.after) onTransition({ ...t, after: v }, false); }} className={cx(field, "w-[76px]")} />
        </label>
        <Button size="xs" disabled={t.effect === "other"} onClick={() => onTransition(t, true)}>
          Use on every slide
        </Button>
      </section>
      <section className="flex flex-col gap-2">
        <h4 className="font-semibold text-ink">What appears on it</h4>
        {locked ? (
          <>
            <p>This slide has animations made in PowerPoint. They stay in the file and play there.</p>
            <Button size="xs" onClick={() => (setReplacing(true), onAnimations([]))}>
              Remove them and start again
            </Button>
          </>
        ) : (
          <>
            {animations.length ? (
              <ol className="flex flex-col gap-2">
                {animations.map((a, i) => (
                  <li key={`${a.id}-${i}`} className={cx("flex flex-col gap-1.5 rounded-sm border border-line-subtle p-2", picked.includes(a.id) && "bg-selected")}>
                    <div className="flex items-center gap-1">
                      <button type="button" className="min-w-0 flex-1 truncate text-left font-medium text-ink outline-none hover:underline focus-visible:shadow-focus" onClick={() => onPick(a.id)}>
                        {i + 1}. {name(a.id)}
                      </button>
                      <IconButton label="Earlier" size="xs" disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp size={12} aria-hidden />
                      </IconButton>
                      <IconButton label="Later" size="xs" disabled={i === animations.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown size={12} aria-hidden />
                      </IconButton>
                      <IconButton label="Remove animation" size="xs" onClick={() => onAnimations(animations.filter((_, k) => k !== i))}>
                        <X size={12} aria-hidden />
                      </IconButton>
                    </div>
                    <div className="flex gap-1">
                      <select aria-label="Effect" className={cx(field, "!h-7 min-w-0 flex-1 !px-1 !text-xs")} value={a.effect} onChange={(e) => change(i, { effect: e.target.value as Effect })}>
                        {EFFECTS.map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <select aria-label="Starts" className={cx(field, "!h-7 min-w-0 flex-1 !px-1 !text-xs")} value={a.start} onChange={(e) => change(i, { start: e.target.value as Animation["start"] })}>
                        {STARTS.map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>Everything shows at once. Click something on the slide, then choose how it appears.</p>
            )}
            <div className="flex flex-wrap gap-1">
              {EFFECTS.map(([id, label]) => (
                <Button key={id} size="xs" disabled={!canAdd} onClick={() => add(id)}>
                  {label}
                </Button>
              ))}
            </div>
          </>
        )}
      </section>
    </aside>
  );
}
