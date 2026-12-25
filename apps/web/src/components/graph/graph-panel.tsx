"use client";

import { Button, cx, IconButton, Segmented } from "@crate/ui";
import { ChevronRight, Play, Plus, RotateCcw, Search, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { defaultGraph, type GraphOptions } from "@/lib/graph/options";
import { FOLDER_COLOURS } from "@/lib/pins";

function Part({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(!!open);
  const id = useId();
  return (
    <section className="border-t border-line-subtle first:border-t-0">
      <h3>
        <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => setShown(!shown)} className="flex h-9 w-full items-center gap-1.5 rounded-sm px-1 text-sm font-medium text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
          <ChevronRight size={14} aria-hidden className={cx("text-ink-3 transition-transform", shown && "rotate-90")} />
          {title}
        </button>
      </h3>
      {shown ? (
        <div id={id} className="grid gap-2.5 px-1.5 pb-3.5 pt-1">
          {children}
        </div>
      ) : null}
    </section>
  );
}

function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-ink">
      <span className="min-w-0">
        {label}
        {note ? <span className="block text-xs text-ink-3">{note}</span> : null}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative h-[18px] w-8 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-3.5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-3.5 peer-focus-visible:shadow-focus" />
    </label>
  );
}

function Slide({ label, value, min = 0, max = 1, step = 0.02, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (n: number) => void }) {
  return (
    <label className="block text-sm text-ink">
      {label}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 block w-full accent-[var(--accent)]" />
    </label>
  );
}

const field = "h-8 w-full rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus";

/** Filters, groups, display and forces, as in Obsidian's graph. Everything here is remembered, apart from the search and the local graph. */
export function GraphPanel({
  options: o,
  set,
  query,
  onQuery,
  local,
  onDepth,
  onPlay,
  onClose,
}: {
  options: GraphOptions;
  set: (patch: Partial<GraphOptions>) => void;
  query: string;
  onQuery: (q: string) => void;
  /** How far the local graph reaches, when it's on. */
  local: number | null;
  onDepth: (depth: number) => void;
  onPlay: () => void;
  onClose: () => void;
}) {
  const group = (i: number, patch: Partial<GraphOptions["groups"][number]>) => set({ groups: o.groups.map((g, j) => (i === j ? { ...g, ...patch } : g)) });
  return (
    <div role="region" aria-label="Graph settings" className="crate-float absolute right-3 top-3 z-10 flex max-h-[calc(100%-24px)] w-[272px] max-w-[calc(100%-24px)] flex-col rounded-lg shadow-2">
      <div className="flex shrink-0 items-center gap-1 px-3 pb-1 pt-2.5">
        <h2 className="flex-1 text-sm font-semibold text-ink">Graph settings</h2>
        <IconButton label="Restore default settings" size="sm" onClick={() => set(defaultGraph)}>
          <RotateCcw size={14} aria-hidden />
        </IconButton>
        <IconButton label="Close settings" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-1">
        {local !== null ? (
          <div className="border-b border-line-subtle px-1.5 pb-3">
            <Slide label={`Depth: ${local} ${local === 1 ? "step" : "steps"} away`} value={local} min={1} max={5} step={1} onChange={onDepth} />
          </div>
        ) : null}
        <Part title="Filters" open>
          <label className="relative block">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-[9px] text-ink-3" />
            <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Only show files…" aria-label="Only show files that match" className={cx(field, "pl-8")} />
          </label>
          <p className="text-xs text-ink-3">Try tag:exam, folder:college, kind:pdf, or -draft to leave files out.</p>
          <Switch label="Folders" on={o.folders} onChange={(folders) => set({ folders })} />
          <Switch label="Tags" on={o.tags} onChange={(tags) => set({ tags })} />
          <Switch label="Similar files" note="Files that share telling words" on={o.similar} onChange={(similar) => set({ similar })} />
          <Switch label="Missing files" note="Names in [[ ]] with no file yet" on={o.missing} onChange={(missing) => set({ missing })} />
          <Switch label="Files with no connections" on={o.alone} onChange={(alone) => set({ alone })} />
        </Part>
        <Part title="Groups">
          <div className="flex items-center justify-between gap-2 text-sm text-ink">
            Colour by
            <Segmented<GraphOptions["colour"]>
              label="Colour by"
              value={o.colour}
              onValueChange={(colour) => set({ colour })}
              options={[
                { value: "kind", label: "Kind" },
                { value: "folder", label: "Folder" },
              ]}
            />
          </div>
          {o.groups.map((g, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input value={g.find} onChange={(e) => group(i, { find: e.target.value.slice(0, 120) })} placeholder="tag:exam" aria-label={`Group ${i + 1}: files that match`} className={field} />
              <input type="color" value={g.colour} onChange={(e) => group(i, { colour: e.target.value })} aria-label={`Group ${i + 1}: colour`} className="size-8 shrink-0 cursor-pointer rounded-sm border border-line bg-surface p-0.5" />
              <IconButton label={`Remove group ${i + 1}`} size="sm" onClick={() => set({ groups: o.groups.filter((_, j) => j !== i) })}>
                <X size={13} aria-hidden />
              </IconButton>
            </div>
          ))}
          <Button size="sm" icon={<Plus size={13} aria-hidden />} disabled={o.groups.length >= 20} onClick={() => set({ groups: [...o.groups, { find: "", colour: FOLDER_COLOURS[(o.groups.length * 2) % FOLDER_COLOURS.length]!.hex }] })}>
            New group
          </Button>
        </Part>
        <Part title="Display">
          <Switch label="Arrows" note="Which file points to which" on={o.arrows} onChange={(arrows) => set({ arrows })} />
          <Slide label="Names when zoomed out" value={o.names} onChange={(names) => set({ names })} />
          <Slide label="Dot size" value={o.size} onChange={(size) => set({ size })} />
          <Slide label="Line thickness" value={o.thick} onChange={(thick) => set({ thick })} />
          <Button size="sm" icon={<Play size={13} aria-hidden />} onClick={onPlay}>
            Play how it grew
          </Button>
        </Part>
        <Part title="Forces">
          <Slide label="Pull to the middle" value={o.center} onChange={(center) => set({ center })} />
          <Slide label="Push apart" value={o.repel} onChange={(repel) => set({ repel })} />
          <Slide label="Line strength" value={o.pull} onChange={(pull) => set({ pull })} />
          <Slide label="Line length" value={o.distance} onChange={(distance) => set({ distance })} />
        </Part>
      </div>
    </div>
  );
}
