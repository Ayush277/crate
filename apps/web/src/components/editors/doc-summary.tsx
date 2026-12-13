"use client";

import { Button, cx, Dialog, IconButton, TextField } from "@crate/ui";
import { useEditorState, type Editor } from "@tiptap/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { docStats, MAX_TILES, readTiles, tileView, type Tile } from "@/lib/docs/summary";

/** Summary tiles above the document (up to three). Clicking the pencil edits them. */
export function DocSummary({ editor, readOnly, onEdit }: { editor: Editor; readOnly: boolean; onEdit: () => void }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const tiles = readTiles(e.state.doc.attrs.summary);
      return tiles.length ? { tiles, stats: docStats(e.state.doc.toJSON()) } : null;
    },
  });
  if (!state) return null;
  const today = new Date();
  return (
    <div className="group/summary mx-auto mb-3 flex max-w-[860px] items-stretch gap-2" role="group" aria-label="Document summary">
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
        {state.tiles.map((t, i) => {
          const v = tileView(t, state.stats, today);
          return (
            <div key={i} className="min-w-0 rounded-lg border border-line-subtle bg-surface px-3 py-2 shadow-0">
              <p className={cx("truncate text-xl font-semibold tabular-nums tracking-tight", v.tone === "late" ? "text-[#c2410c]" : v.tone === "good" ? "text-[#2a9d6f]" : "text-ink")}>{v.value}</p>
              <p className="truncate text-xs text-ink-3">{v.caption}</p>
              {v.progress !== null ? (
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label={v.caption} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v.progress * 100)}>
                  <div className={cx("h-full rounded-full", v.progress >= 1 ? "bg-[#2a9d6f]" : "bg-accent")} style={{ width: `${v.progress * 100}%` }} />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {readOnly ? null : (
        <IconButton label="Edit summary tiles" size="sm" onClick={onEdit} className="self-start opacity-60 group-hover/summary:opacity-100 focus-visible:opacity-100">
          <Pencil size={13} aria-hidden />
        </IconButton>
      )}
    </div>
  );
}

const KIND_LABELS: Record<Tile["kind"], string> = { words: "Word count", tasks: "Checklist progress", count: "Count of…", date: "Days to a date", number: "A number" };
const sel = "h-8 min-w-0 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus";

function blank(kind: Tile["kind"]): Tile {
  if (kind === "count") return { kind, label: "", of: "headings" };
  if (kind === "date") {
    const d = new Date(Date.now() + 14 * 86_400_000);
    return { kind, label: "", date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
  }
  if (kind === "number") return { kind, label: "", value: 0, unit: "" };
  return { kind, label: "" };
}

export function SummaryDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [tiles, setTiles] = useState<Tile[]>(() => readTiles(editor.state.doc.attrs.summary));
  const set = (i: number, t: Tile) => setTiles((all) => all.map((x, j) => (j === i ? t : x)));
  const apply = (value: Tile[] | null) => {
    editor.chain().command(({ tr }) => (tr.setDocAttribute("summary", value && value.length ? value : null), true)).run();
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Summary tiles"
      description="Up to three tiles above the document. They update as you write and are saved in the document."
      width={560}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => apply(null)}>
            Remove all
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => apply(tiles)}>
            Save
          </Button>
        </>
      }
    >
      <ol className="flex flex-col gap-3">
        {tiles.map((t, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-md border border-line-subtle p-2.5">
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`tile-kind-${i}`}>
                Tile {i + 1} shows
              </label>
              <select id={`tile-kind-${i}`} className={cx(sel, "flex-1")} value={t.kind} onChange={(e) => set(i, { ...blank(e.target.value as Tile["kind"]), label: t.label })}>
                {Object.entries(KIND_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <IconButton label={`Remove tile ${i + 1}`} size="sm" onClick={() => setTiles((all) => all.filter((_, j) => j !== i))}>
                <Trash2 size={14} aria-hidden />
              </IconButton>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <TextField label="Label (optional)" value={t.label} maxLength={40} onChange={(e) => set(i, { ...t, label: e.target.value })} />
              {t.kind === "count" ? (
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-ink-2">Count</span>
                  <select className={sel} value={t.of} onChange={(e) => set(i, { ...t, of: e.target.value as typeof t.of })}>
                    <option value="headings">Headings</option>
                    <option value="tables">Tables</option>
                    <option value="images">Pictures</option>
                    <option value="links">Links</option>
                  </select>
                </label>
              ) : t.kind === "date" ? (
                <TextField label="Date" type="date" value={t.date} onChange={(e) => e.target.value && set(i, { ...t, date: e.target.value })} />
              ) : t.kind === "number" ? (
                <div className="grid grid-cols-[1fr_5rem] gap-2">
                  <TextField label="Value" inputMode="decimal" defaultValue={String(t.value)} onChange={(e) => Number.isFinite(Number(e.target.value)) && e.target.value.trim() !== "" && set(i, { ...t, value: Number(e.target.value) })} />
                  <TextField label="Unit" value={t.unit} maxLength={12} onChange={(e) => set(i, { ...t, unit: e.target.value })} />
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {tiles.length < MAX_TILES ? (
        <Button className="mt-3" icon={<Plus size={14} aria-hidden />} onClick={() => setTiles((all) => [...all, blank(all.length === 0 ? "tasks" : all.length === 1 ? "date" : "words")])}>
          Add a tile
        </Button>
      ) : (
        <p className="mt-3 text-xs text-ink-3">A document shows up to three tiles.</p>
      )}
    </Dialog>
  );
}
