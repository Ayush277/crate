"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, EmptyState, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Segmented, TextField } from "@crate/ui";
import { ArrowDown, ArrowUp, ChartColumn, Filter, GripVertical, LayoutDashboard, MoreHorizontal, Plus, Sigma, Table2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import type { BookModel, CellValue } from "@/lib/sheets/book";
import {
  AGG_LABELS,
  AGGS,
  bookTables,
  chartValue,
  chipCounts,
  EMPTY_DASHBOARD,
  filterApplies,
  filterColumns,
  filterOptions,
  formatKpi,
  kpiValue,
  MAX_PER_ROW,
  MAX_WIDGETS,
  moveWidget,
  readDashboard,
  oddTotals,
  suggestDashboard,
  tableValue,
  widgetId,
  type Agg,
  type ChartWidget,
  type Dashboard,
  type KpiWidget,
  type Table,
  type TableWidget,
  type Widget,
} from "@/lib/sheets/dashboard";
import type { ChartKind } from "@/lib/sheets/chart";
import { ChartSvg } from "./sheet-chart";
import { CopyButton } from "@/components/shell/copy-button";

/** Grid spans for each width; phones get one column, tablets two, wide screens four. */
const SPAN: Record<number, string> = {
  1: "sm:col-span-1 lg:col-span-1",
  2: "sm:col-span-2 lg:col-span-2",
  3: "sm:col-span-2 lg:col-span-3",
  4: "sm:col-span-2 lg:col-span-4",
};

const selectCls = "h-8 min-w-0 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus";

const TYPE_ICON = { kpi: Sigma, chart: ChartColumn, table: Table2 } as const;

/**
 * A spreadsheet's dashboard: KPI tiles, live charts and table views over its sheets, with one
 * filter across them all. It's saved with the file's entry in the Crate library (not inside the
 * spreadsheet), and is worked out from the current cells, so it updates as you edit.
 */
export function SheetDashboard({ file, book, onOpenGrid }: { file: FileRecord; book: BookModel; onOpenGrid: () => void }) {
  const { snapshot, setDashboard } = useLibrary();
  const record = snapshot.files.find((f) => f.id === file.id) ?? file;
  const stored = useMemo(() => readDashboard(record.dashboard), [record.dashboard]);
  const dash = stored ?? EMPTY_DASHBOARD;
  const tables = useMemo(() => bookTables(book), [book]);
  const [editing, setEditing] = useState<Widget | "new" | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const readOnly = !!record.trashedAt;

  const save = (next: Dashboard | null) => void setDashboard(record, next);
  const update = (id: string, fn: (w: Widget) => Widget) => save({ ...dash, widgets: dash.widgets.map((w) => (w.id === id ? fn(w) : w)) });
  const odd = useMemo(() => (readOnly ? [] : oddTotals(book, dash)), [book, dash, readOnly]);
  const full = dash.widgets.length >= MAX_WIDGETS;

  if (!dash.widgets.length) {
    return (
      <div className="grid h-full place-items-center overflow-auto p-6">
        <EmptyState
          icon={<LayoutDashboard size={20} aria-hidden />}
          title="No dashboard yet"
          actions={
            readOnly ? null : (
              <>
                <Button variant="primary" onClick={() => save(suggestDashboard(book))} disabled={!tables.some((t) => t.rows.length)}>
                  Suggest a dashboard
                </Button>
                <Button icon={<Plus size={14} aria-hidden />} onClick={() => setEditing("new")} disabled={!tables.some((t) => t.columns.length)}>
                  Add a widget
                </Button>
                <Button variant="ghost" onClick={onOpenGrid}>
                  Back to the grid
                </Button>
              </>
            )
          }
        >
          <p className="max-w-md">
            Show totals, charts and tables from this spreadsheet, kept up to date as you edit. Row 1 of each sheet names its columns. The dashboard is saved with this file in your Crate library, not inside the spreadsheet, so Excel and Sheets won&apos;t show it.
          </p>
        </EmptyState>
        {editing ? <WidgetDialog initial={null} tables={tables} onClose={() => setEditing(null)} onSave={(w) => (save({ ...dash, widgets: [...dash.widgets, w] }), setEditing(null))} /> : null}
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-start gap-2">
          <FilterBar tables={tables} dash={dash} onChange={(filter) => save({ ...dash, filter })} />
          <div className="ml-auto flex items-center gap-1">
            {readOnly ? null : (
              <Button size="sm" icon={<Plus size={14} aria-hidden />} disabled={full} title={full ? `A dashboard holds up to ${MAX_WIDGETS} widgets` : undefined} onClick={() => setEditing("new")}>
                Add widget
              </Button>
            )}
            <Menu>
              <MenuTrigger asChild>
                <IconButton label="Dashboard options" size="sm">
                  <MoreHorizontal size={14} aria-hidden />
                </IconButton>
              </MenuTrigger>
              <MenuContent label="Dashboard options">
                <MenuItem disabled={readOnly} onSelect={() => save(suggestDashboard(book))}>
                  Start over with suggestions
                </MenuItem>
                <MenuSeparator />
                <MenuItem danger disabled={readOnly} onSelect={() => save(null)}>
                  Remove dashboard
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>

        {odd.length ? (
          <div role="note" className="flex flex-wrap items-center gap-3 rounded-lg border border-line-subtle bg-sunken px-3 py-2 text-sm text-ink-2">
            <span className="min-w-[220px] flex-1">
              This dashboard adds up {odd.map((c) => `“${c}”`).join(", ")}, and that total doesn&apos;t mean much.
            </span>
            <Button size="sm" onClick={() => save(suggestDashboard(book))}>
              Suggest a better one
            </Button>
          </div>
        ) : null}
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Dashboard widgets">
          {dash.widgets.map((w, i) => (
            <li
              key={w.id}
              className={cx("min-w-0", SPAN[w.span], dragging === w.id && "opacity-40")}
              onDragOver={(e) => dragging && dragging !== w.id && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging) save(moveWidget(dash, dragging, i));
                setDragging(null);
              }}
            >
              <WidgetCard
                widget={w}
                tables={tables}
                dash={dash}
                readOnly={readOnly}
                first={i === 0}
                last={i === dash.widgets.length - 1}
                onDragStart={() => setDragging(w.id)}
                onDragEnd={() => setDragging(null)}
                onEdit={() => setEditing(w)}
                onSpan={(d) => update(w.id, (x) => ({ ...x, span: Math.max(1, Math.min(MAX_PER_ROW, x.span + d)) }))}
                onMove={(d) => save(moveWidget(dash, w.id, i + d))}
                onDuplicate={() => !full && save({ ...dash, widgets: [...dash.widgets.slice(0, i + 1), { ...w, id: widgetId(), title: w.title ? `${w.title} (copy)` : "" }, ...dash.widgets.slice(i + 1)] })}
                canDuplicate={!full}
                onRemove={() => save({ ...dash, widgets: dash.widgets.filter((x) => x.id !== w.id) })}
              />
            </li>
          ))}
        </ol>
        <p className="text-xs text-ink-3">Saved with this file in your Crate library, not inside the spreadsheet. Drag a widget by its handle to move it, or use its menu.</p>
      </div>
      {editing ? (
        <WidgetDialog
          initial={editing === "new" ? null : editing}
          tables={tables}
          onClose={() => setEditing(null)}
          onSave={(w) => {
            save(editing === "new" ? { ...dash, widgets: [...dash.widgets, w] } : { ...dash, widgets: dash.widgets.map((x) => (x.id === w.id ? w : x)) });
            setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function FilterBar({ tables, dash, onChange }: { tables: Table[]; dash: Dashboard; onChange: (f: Dashboard["filter"]) => void }) {
  const columns = useMemo(() => filterColumns(tables), [tables]);
  const f = dash.filter;
  const options = useMemo(() => (f ? filterOptions(tables, f.column) : []), [tables, f]);
  const chosen = new Set(f?.values.map((v) => v.toLowerCase()) ?? []);
  if (!columns.length) return null;
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" role="group" aria-label="Dashboard filter">
      <Filter size={14} aria-hidden className="text-ink-3" />
      <label className="sr-only" htmlFor="dash-filter-col">
        Filter by column
      </label>
      <select id="dash-filter-col" className={selectCls} value={f?.column ?? ""} onChange={(e) => onChange(e.target.value ? { column: e.target.value, values: [] } : null)}>
        <option value="">Filter by…</option>
        {columns.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      {f ? (
        <>
          <div className="flex max-w-full flex-wrap gap-1">
            {options.slice(0, 40).map((o) => {
              const on = chosen.has(o.value.toLowerCase());
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ column: f.column, values: on ? f.values.filter((v) => v.toLowerCase() !== o.value.toLowerCase()) : [...f.values, o.value] })}
                  className={cx("h-7 rounded-full border px-2.5 text-xs outline-none transition-colors focus-visible:shadow-focus", on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-ink-2 hover:bg-sunken")}
                >
                  {o.value} <span className={on ? "opacity-80" : "text-ink-3"}>{o.count}</span>
                </button>
              );
            })}
            {options.length > 40 ? <span className="self-center text-xs text-ink-3">+{options.length - 40} more</span> : null}
          </div>
          <Button size="sm" variant="ghost" icon={<X size={13} aria-hidden />} onClick={() => onChange(null)}>
            Clear
          </Button>
        </>
      ) : null}
    </div>
  );
}

function WidgetCard(p: {
  widget: Widget;
  tables: Table[];
  dash: Dashboard;
  readOnly: boolean;
  first: boolean;
  last: boolean;
  canDuplicate: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onEdit: () => void;
  onSpan: (d: 1 | -1) => void;
  onMove: (d: 1 | -1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const w = p.widget;
  const f = p.dash.filter;
  const table = p.tables.find((t) => t.sheet.toLowerCase() === w.sheet.toLowerCase());
  const unfiltered = !!f && f.values.length > 0 && !!table && !filterApplies(table, f);
  const Icon = TYPE_ICON[w.type];
  const title = w.title || defaultTitle(w);
  return (
    <section aria-label={title} className="flex h-full min-h-[120px] flex-col rounded-lg border border-line-subtle bg-surface shadow-0">
      <header className="flex items-center gap-1 px-2 pt-2">
        {p.readOnly ? null : (
          <span draggable onDragStart={(e) => (e.dataTransfer.setData("text/plain", w.id), (e.dataTransfer.effectAllowed = "move"), p.onDragStart())} onDragEnd={p.onDragEnd} className="cursor-grab text-ink-3 active:cursor-grabbing" title="Drag to move" aria-hidden>
            <GripVertical size={14} />
          </span>
        )}
        <Icon size={13} aria-hidden className="shrink-0 text-ink-3" />
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{title}</h3>
        {unfiltered ? (
          <span className="shrink-0 rounded-full bg-sunken px-2 py-0.5 text-[11px] text-ink-2" title={`“${w.sheet}” has no “${f!.column}” column, so the filter doesn't apply here.`}>
            Not filtered
          </span>
        ) : null}
        {p.readOnly ? null : (
          <Menu>
            <MenuTrigger asChild>
              <IconButton label={`Options for ${title}`} size="sm">
                <MoreHorizontal size={14} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent label={`Options for ${title}`}>
              <MenuItem onSelect={p.onEdit}>Edit…</MenuItem>
              <MenuItem disabled={w.span >= MAX_PER_ROW} onSelect={() => p.onSpan(1)}>
                Wider
              </MenuItem>
              <MenuItem disabled={w.span <= 1} onSelect={() => p.onSpan(-1)}>
                Narrower
              </MenuItem>
              <MenuItem disabled={p.first} onSelect={() => p.onMove(-1)}>
                Move earlier
              </MenuItem>
              <MenuItem disabled={p.last} onSelect={() => p.onMove(1)}>
                Move later
              </MenuItem>
              <MenuItem disabled={!p.canDuplicate} onSelect={p.onDuplicate}>
                Duplicate
              </MenuItem>
              <MenuSeparator />
              <MenuItem danger onSelect={p.onRemove}>
                Remove
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
      </header>
      <div className="min-h-0 flex-1 px-3 pb-3 pt-1">
        {w.type === "kpi" ? <KpiBody w={w} tables={p.tables} dash={p.dash} onEdit={p.onEdit} /> : w.type === "chart" ? <ChartBody w={w} tables={p.tables} dash={p.dash} onEdit={p.onEdit} /> : <TableBody w={w} tables={p.tables} dash={p.dash} onEdit={p.onEdit} />}
      </div>
    </section>
  );
}

function defaultTitle(w: Widget): string {
  if (w.type === "kpi") return w.agg === "count" ? `Rows in ${w.sheet}` : `${AGG_LABELS[w.agg]} of ${w.column ?? "…"}`;
  if (w.type === "chart") return w.agg === "count" ? `Rows by ${w.label}` : `${w.values.join(", ")} by ${w.label}`;
  return w.sheet;
}

function Problem({ text, onEdit }: { text: string; onEdit: () => void }) {
  return (
    <div className="flex h-full flex-col items-start justify-center gap-2 text-sm text-ink-2">
      <p>{text}</p>
      <Button size="sm" onClick={onEdit}>
        Edit widget
      </Button>
    </div>
  );
}

function KpiBody({ w, tables, dash, onEdit }: { w: KpiWidget; tables: Table[]; dash: Dashboard; onEdit: () => void }) {
  const r = kpiValue(tables, w, dash.filter);
  if (!r.ok) return <Problem text={r.problem} onEdit={onEdit} />;
  const pct = w.target && r.value !== null ? r.value / w.target : null;
  return (
    <div className="flex h-full flex-col justify-end">
      <p className="text-3xl font-semibold tabular-nums tracking-tight text-ink" aria-live="polite">
        {formatKpi(r.value, w.format)}
      </p>
      <p className="mt-0.5 truncate text-xs text-ink-3">
        {w.agg === "count" ? "Rows" : `${AGG_LABELS[w.agg]} of ${w.column}`} · {w.sheet}
        {r.filtered ? " · filtered" : ""}
      </p>
      {pct !== null ? (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, Math.max(0, pct)) * 100)} aria-label="Progress to target">
            <div className={cx("h-full rounded-full", pct >= 1 ? "bg-[#2a9d6f]" : "bg-accent")} style={{ width: `${Math.min(100, Math.max(0, pct * 100))}%` }} />
          </div>
          <p className="mt-1 text-xs text-ink-2">
            {Math.round(pct * 100)}% of target {formatKpi(w.target, w.format)}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function ChartBody({ w, tables, dash, onEdit }: { w: ChartWidget; tables: Table[]; dash: Dashboard; onEdit: () => void }) {
  const r = chartValue(tables, w, dash.filter);
  if (!r.ok) return <Problem text={r.problem} onEdit={onEdit} />;
  return <ChartSvg data={r.value} kind={w.kind} title={w.title || defaultTitle(w)} bare />;
}

function TableBody({ w, tables, dash, onEdit }: { w: TableWidget; tables: Table[]; dash: Dashboard; onEdit: () => void }) {
  const [sort, setSort] = useState<{ by: string; dir: 1 | -1 } | undefined>(undefined);
  const [chip, setChip] = useState<string | null>(null);
  const [hot, setHot] = useState(-1);
  const chips = chipCounts(tables, w, dash.filter);
  const activeChip = chip && chips?.some((c) => c.value.toLowerCase() === chip.toLowerCase()) ? chip : null;
  const r = tableValue(tables, w, dash.filter, sort, activeChip);
  if (!r.ok) return <Problem text={r.problem} onEdit={onEdit} />;
  const active = sort ?? (w.sortBy ? { by: w.sortBy, dir: w.dir } : null);
  const show = (v: CellValue) => (v === null ? "" : typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: 4 }) : String(v));
  return (
    <div className="flex h-full flex-col">
      {chips ? (
        <div role="group" aria-label={`Filter by ${w.chips}`} className="mb-2 flex flex-wrap gap-1">
          {[{ value: null as string | null, label: "All", count: chips.reduce((a, c) => a + c.count, 0) }, ...chips.map((c) => ({ value: c.value as string | null, label: c.value, count: c.count }))].map((c) => {
            const on = (activeChip?.toLowerCase() ?? null) === (c.value?.toLowerCase() ?? null);
            return (
              <button
                key={c.value ?? "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setChip(c.value)}
                className={cx("h-6 rounded-full border px-2 text-[11px] outline-none transition-colors focus-visible:shadow-focus", on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-ink-2 hover:bg-sunken")}
              >
                {c.label} <span className={cx("tabular-nums", on ? "opacity-80" : "text-ink-3")}>{c.count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="max-h-[360px] min-h-0 flex-1 overflow-auto rounded-sm border border-line-subtle">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-sunken">
            <tr>
              {r.value.columns.map((c) => {
                const on = active?.by.toLowerCase() === c.toLowerCase();
                return (
                  <th key={c} scope="col" aria-sort={on ? (active!.dir === 1 ? "ascending" : "descending") : undefined} className="whitespace-nowrap px-2 py-1.5 text-left font-medium text-ink-2">
                    <button type="button" className="inline-flex items-center gap-1 rounded-xs outline-none focus-visible:shadow-focus" onClick={() => setSort({ by: c, dir: on && active!.dir === 1 ? -1 : 1 })}>
                      {c}
                      {on ? active!.dir === 1 ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden /> : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {r.value.rows.map((row, i) => (
              <tr key={i} className="border-t border-line-subtle" onMouseEnter={() => setHot(i)} onFocus={() => setHot(i)} onClick={() => setHot(i)}>
                {row.map((v, j) => (
                  <td key={j} className={cx("group/copy max-w-[220px] px-2 py-1 text-ink", typeof v === "number" && "text-right tabular-nums")}>
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="min-w-0 flex-1 truncate">{show(v)}</span>
                      {/* Copy buttons are only drawn for the row in use, so big tables stay light; tapping a row shows them on touch screens. */}
                      {hot === i && v !== null && v !== "" ? <CopyButton value={String(v)} label={`${r.value.columns[j]} value`} /> : null}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!r.value.rows.length ? <p className="p-3 text-xs text-ink-3">No rows match.</p> : null}
      </div>
      <p className="mt-1 text-xs text-ink-3">
        Showing {r.value.rows.length} of {r.value.total} {r.value.total === 1 ? "row" : "rows"}
        {r.filtered ? " (filtered)" : ""}
      </p>
    </div>
  );
}

const KINDS: { value: ChartKind; label: string }[] = [
  { value: "column", label: "Column" },
  { value: "bar", label: "Bar" },
  { value: "line", label: "Line" },
  { value: "area", label: "Area" },
  { value: "pie", label: "Pie" },
  { value: "doughnut", label: "Doughnut" },
];

function WidgetDialog({ initial, tables, onClose, onSave }: { initial: Widget | null; tables: Table[]; onClose: () => void; onSave: (w: Widget) => void }) {
  const usable = tables.filter((t) => t.columns.length);
  const [type, setType] = useState<Widget["type"]>(initial?.type ?? "kpi");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [sheet, setSheet] = useState(initial?.sheet ?? usable[0]?.sheet ?? "");
  const [span, setSpan] = useState(initial?.span ?? (type === "kpi" ? 1 : 2));
  const t = usable.find((x) => x.sheet === sheet) ?? usable[0];
  const cols = t?.columns ?? [];
  const [column, setColumn] = useState<string>(initial?.type === "kpi" ? (initial.column ?? "") : (cols[1] ?? cols[0] ?? ""));
  const [agg, setAgg] = useState<Agg>(initial?.type === "kpi" || initial?.type === "chart" ? initial.agg : "sum");
  const [target, setTarget] = useState(initial?.type === "kpi" && initial.target !== null ? String(initial.target) : "");
  const [format, setFormat] = useState<KpiWidget["format"]>(initial?.type === "kpi" ? initial.format : "number");
  const [kind, setKind] = useState<ChartKind>(initial?.type === "chart" ? initial.kind : "column");
  const [label, setLabel] = useState(initial?.type === "chart" ? initial.label : (cols[0] ?? ""));
  const [values, setValues] = useState<string[]>(initial?.type === "chart" ? initial.values : cols[1] ? [cols[1]] : []);
  const [columns, setColumns] = useState<string[]>(initial?.type === "table" ? initial.columns : []);
  const [sortBy, setSortBy] = useState(initial?.type === "table" ? (initial.sortBy ?? "") : "");
  const [dir, setDir] = useState<1 | -1>(initial?.type === "table" ? initial.dir : 1);
  const [limit, setLimit] = useState(initial?.type === "table" ? initial.limit : 25);
  const [chips, setChips] = useState(initial?.type === "table" ? (initial.chips ?? "") : "");

  const changeSheet = (s: string) => {
    setSheet(s);
    const c = usable.find((x) => x.sheet === s)?.columns ?? [];
    setColumn(c[1] ?? c[0] ?? "");
    setLabel(c[0] ?? "");
    setValues(c[1] ? [c[1]] : []);
    setColumns([]);
    setSortBy("");
    setChips("");
  };
  const toggle = (list: string[], set: (v: string[]) => void, c: string, max: number) => set(list.includes(c) ? list.filter((x) => x !== c) : list.length >= max ? list : [...list, c]);
  const targetNum = target.trim() === "" ? null : Number(target.replace(/[,\s]/g, ""));
  const targetBad = targetNum !== null && !Number.isFinite(targetNum);

  const build = (): Widget | null => {
    if (!t) return null;
    const common = { id: initial?.id ?? widgetId(), title: title.trim(), sheet: t.sheet, span };
    if (type === "kpi") return { ...common, type, column: agg === "count" ? null : column || null, agg, target: targetBad ? null : targetNum, format };
    if (type === "chart") return { ...common, type, kind, label, values: agg === "count" ? [] : values, agg };
    return { ...common, type, columns, sortBy: sortBy || null, dir, limit, chips: chips || null };
  };
  const w = build();
  const invalid = !w || (type === "kpi" && agg !== "count" && !column) || (type === "chart" && (!label || (agg !== "count" && !values.length))) || targetBad;

  const field = "flex flex-col gap-1 text-sm";
  const lab = "text-ink-2";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={initial ? "Edit widget" : "Add a widget"}
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={invalid} onClick={() => w && onSave(w)}>
            {initial ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Segmented
          label="Widget type"
          value={type}
          onValueChange={(v) => {
            setType(v as Widget["type"]);
            if (!initial) setSpan(v === "kpi" ? 1 : 2);
          }}
          options={[
            { value: "kpi", label: "Number", icon: <Sigma size={14} aria-hidden /> },
            { value: "chart", label: "Chart", icon: <ChartColumn size={14} aria-hidden /> },
            { value: "table", label: "Table", icon: <Table2 size={14} aria-hidden /> },
          ]}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={w ? defaultTitle(w) : ""} />
          <label className={field}>
            <span className={lab}>Sheet</span>
            <select className={selectCls} value={t?.sheet ?? ""} onChange={(e) => changeSheet(e.target.value)}>
              {usable.map((x) => (
                <option key={x.sheet} value={x.sheet}>
                  {x.sheet}
                </option>
              ))}
            </select>
          </label>
        </div>

        {type === "kpi" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={field}>
              <span className={lab}>Calculate</span>
              <select className={selectCls} value={agg} onChange={(e) => setAgg(e.target.value as Agg)}>
                {AGGS.map((a) => (
                  <option key={a} value={a}>
                    {AGG_LABELS[a]}
                  </option>
                ))}
              </select>
            </label>
            {agg !== "count" ? (
              <label className={field}>
                <span className={lab}>Column</span>
                <select className={selectCls} value={column} onChange={(e) => setColumn(e.target.value)}>
                  {cols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className={field}>
              <span className={lab}>Show as</span>
              <select className={selectCls} value={format} onChange={(e) => setFormat(e.target.value as KpiWidget["format"])}>
                <option value="number">Number</option>
                <option value="currency">Money (2 decimals)</option>
                <option value="percent">Percent (0.25 → 25%)</option>
              </select>
            </label>
            <TextField label="Target (optional)" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} error={targetBad ? "Enter a number" : undefined} hint="Shows progress toward it" />
          </div>
        ) : null}

        {type === "chart" ? (
          <>
            <label className={field}>
              <span className={lab}>Chart type</span>
              <select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value as ChartKind)}>
                {KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={field}>
                <span className={lab}>Group by</span>
                <select className={selectCls} value={label} onChange={(e) => setLabel(e.target.value)}>
                  {cols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className={field}>
                <span className={lab}>Calculate</span>
                <select className={selectCls} value={agg} onChange={(e) => setAgg(e.target.value as Agg)}>
                  {AGGS.filter((a) => a !== "countDistinct").map((a) => (
                    <option key={a} value={a}>
                      {AGG_LABELS[a]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {agg !== "count" ? (
              <fieldset className="text-sm">
                <legend className={lab}>Values (up to {kind === "pie" || kind === "doughnut" ? "1 shown" : "8"})</legend>
                <ColumnChecks cols={cols.filter((c) => c !== label)} chosen={values} onToggle={(c) => toggle(values, setValues, c, 8)} />
              </fieldset>
            ) : null}
            <p className="text-xs text-ink-3">Up to 50 groups are shown, in the order they first appear.</p>
          </>
        ) : null}

        {type === "table" ? (
          <>
            <fieldset className="text-sm">
              <legend className={lab}>Columns (none chosen shows all)</legend>
              <ColumnChecks cols={cols} chosen={columns} onToggle={(c) => toggle(columns, setColumns, c, 30)} />
            </fieldset>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className={field}>
                <span className={lab}>Sort by</span>
                <select className={selectCls} value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                  <option value="">Sheet order</option>
                  {cols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className={field}>
                <span className={lab}>Order</span>
                <select className={selectCls} value={dir} disabled={!sortBy} onChange={(e) => setDir(Number(e.target.value) as 1 | -1)}>
                  <option value={1}>Smallest / A first</option>
                  <option value={-1}>Largest / Z first</option>
                </select>
              </label>
              <label className={field}>
                <span className={lab}>Rows shown</span>
                <select className={selectCls} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                  {[5, 10, 25, 50, 100, 500].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className={field}>
              <span className={lab}>Status chips (optional)</span>
              <select className={selectCls} value={chips} onChange={(e) => setChips(e.target.value)}>
                <option value="">None</option>
                {cols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="text-xs text-ink-3">Chips above the table with a count for each value, like “Done 18”. Click one to show only those rows.</span>
            </label>
          </>
        ) : null}

        <label className={field}>
          <span className={lab}>Width</span>
          <select className={selectCls} value={span} onChange={(e) => setSpan(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n === 4 ? "Full row" : `${n} of 4 columns`}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Dialog>
  );
}

function ColumnChecks({ cols, chosen, onToggle }: { cols: string[]; chosen: string[]; onToggle: (c: string) => void }) {
  return (
    <div className="mt-1 flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-auto">
      {cols.map((c) => (
        <label key={c} className="flex items-center gap-1.5 text-ink">
          <input type="checkbox" checked={chosen.includes(c)} onChange={() => onToggle(c)} className="size-4 accent-[var(--accent)]" />
          {c}
        </label>
      ))}
    </div>
  );
}
