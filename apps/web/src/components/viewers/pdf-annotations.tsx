"use client";

import {
  arrowHead,
  boundsOf,
  eraseAt,
  hitTest,
  INK_STYLE,
  moved,
  multiplies,
  NOTE_SIZE,
  opacityOf,
  parseAnnotationSet,
  simplify,
  type Annotation,
  type FileRecord,
  type Point,
  type ShapeKind,
} from "@crate/file-core";
import { SaveSpot } from "@/components/editors/save-spot";
import type { LiveProvider } from "@/lib/live/provider";
import { LOCAL, marksFromDoc, pushMarks } from "@/lib/live/content";
import { Button, cx, Glide, GLIDE_OVER, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, Tooltip } from "@crate/ui";
import { AlertTriangle, ArrowUpRight, Brush, Check, ChevronDown, Circle, Download, Eraser, FilePlus2, Highlighter, Loader2, Minus, MousePointer2, Pen, Redo2, Save, Shapes, Signature, Square, SquareDashed, StickyNote, Strikethrough, Trash2, Type, Underline, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { SignatureDialog, useSavedSignatures, type Stamp } from "./pdf-signature";

export type Tool = "select" | "pen" | "marker" | "highlighter" | "eraser" | "text" | "note" | "sign" | ShapeKind;

export const COLOURS = [
  { value: "#e5484d", name: "Red" },
  { value: "#f76b15", name: "Orange" },
  { value: "#ffc53d", name: "Yellow" },
  { value: "#30a46c", name: "Green" },
  { value: "#0090ff", name: "Blue" },
  { value: "#8e4ec6", name: "Purple" },
  { value: "#1c2024", name: "Black" },
] as const;

/** Thin, medium and thick, per kind of tool (page points). */
const WIDTHS: Record<"pen" | "marker" | "highlighter" | "shape" | "text", readonly [number, number, number]> = {
  pen: [1, INK_STYLE.pen.defaultWidth, 4],
  marker: [4, INK_STYLE.marker.defaultWidth, 10],
  highlighter: [8, INK_STYLE.highlighter.defaultWidth, 22],
  shape: [1, 2, 4],
  text: [10, 14, 20],
};

function widthGroup(tool: Tool): keyof typeof WIDTHS | null {
  if (tool === "pen" || tool === "marker" || tool === "highlighter" || tool === "text") return tool;
  if (tool === "select" || tool === "eraser" || tool === "note" || tool === "sign" || tool === "highlight") return null;
  return "shape";
}

const SHAPES: { kind: ShapeKind; label: string; icon: ReactNode }[] = [
  { kind: "rect", label: "Rectangle", icon: <Square size={14} aria-hidden /> },
  { kind: "ellipse", label: "Ellipse", icon: <Circle size={14} aria-hidden /> },
  { kind: "line", label: "Line", icon: <Minus size={14} aria-hidden /> },
  { kind: "arrow", label: "Arrow", icon: <ArrowUpRight size={14} aria-hidden /> },
  { kind: "highlight", label: "Highlight an area", icon: <SquareDashed size={14} aria-hidden /> },
  { kind: "underline", label: "Underline", icon: <Underline size={14} aria-hidden /> },
  { kind: "strike", label: "Strike through", icon: <Strikethrough size={14} aria-hidden /> },
];

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);

/** The fields every new annotation starts with. */
export function fresh(page: number, colour: string) {
  return { id: newId(), page, colour, createdAt: Date.now() };
}

// ---------------------------------------------------------------------------------------------
// State and saving

export type SaveState = "loading" | "empty" | "saving" | "saved" | "failed" | "unreadable";

export interface Annotations {
  list: Annotation[];
  state: SaveState;
  /** Why stored annotations couldn't be read; editing is locked until the person chooses to start over. */
  problem: string | null;
  /** The PDF's bytes differ from those the annotations were made on. */
  mismatch: boolean;
  commit: (next: Annotation[]) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  retry: () => void;
  startOver: () => void;
  /** Forgets every mark, saved straight away: used once they've been written into the PDF itself. */
  clear: () => Promise<void>;
}

const SAVE_DELAY = 400;

/**
 * Loads one PDF's annotations, keeps an undo history, and saves every change shortly after it's
 * made. A failed save keeps the changes in memory, says so, and blocks leaving the page.
 */
export function useAnnotations(file: FileRecord, room: LiveProvider | null = null): Annotations {
  const { annotations: store } = useLibrary();
  const [list, setList] = useState<Annotation[]>([]);
  const [state, setState] = useState<SaveState>("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);
  // Kept in a ref and read after each change (every change re-renders through setList).
  const history = useRef<{ past: Annotation[][]; future: Annotation[][] }>({ past: [], future: [] });
  const latest = useRef(list);
  const version = useRef(0);
  const savedVersion = useRef(0);
  const timer = useRef<number | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    let cancelled = false;
    store.get(file.id).then(
      (raw) => {
        if (cancelled) return;
        const { set, error } = parseAnnotationSet(raw);
        if (error) {
          setProblem(error);
          setState("unreadable");
          return;
        }
        latest.current = set?.annotations ?? [];
        setList(latest.current);
        setMismatch(!!(set?.sha256 && file.sha256 && set.sha256 !== file.sha256));
        setState(set ? "saved" : "empty");
      },
      (e: unknown) => {
        if (cancelled) return;
        setProblem(e instanceof Error ? e.message : "The annotation store couldn't be read.");
        setState("unreadable");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file.id, file.sha256, store]);

  // The save loop re-arms itself through a ref, since a callback can't name itself.
  const again = useRef<() => void>(() => {});
  const save = useCallback(async () => {
    timer.current = null;
    if (saving.current) return;
    saving.current = true;
    const v = version.current;
    setState("saving");
    try {
      await store.put({ fileId: file.id, sha256: file.sha256 ?? null, annotations: latest.current, updatedAt: Date.now() });
      savedVersion.current = v;
      setState(version.current === v ? "saved" : "saving");
    } catch {
      setState("failed");
    } finally {
      saving.current = false;
    }
    // Changes made while that save was running.
    if (version.current !== savedVersion.current && timer.current === null) timer.current = window.setTimeout(() => again.current(), SAVE_DELAY);
  }, [file.id, file.sha256, store]);
  useEffect(() => {
    again.current = () => void save();
  }, [save]);

  const [counts, setCounts] = useState({ past: 0, future: 0 });
  const schedule = useCallback(
    (next: Annotation[]) => {
      setCounts({ past: history.current.past.length, future: history.current.future.length });
      latest.current = next;
      version.current++;
      setList(next);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), SAVE_DELAY);
      setState((s) => (s === "failed" ? s : "saving"));
    },
    [save],
  );

  const locked = state === "loading" || state === "unreadable" || (room !== null && !room.canEdit);
  // Live: everyone's marks are kept in the room; this device follows them and saves its own copy.
  const roomRef = useRef(room);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);
  const share = useCallback((next: Annotation[]) => {
    const r = roomRef.current;
    if (r?.canEdit) pushMarks(r.doc, next);
  }, []);
  const loaded = state !== "loading" && state !== "unreadable";
  useEffect(() => {
    if (!room || !loaded) return;
    const map = room.doc.getMap<string>("marks");
    const pull = () => {
      history.current = { past: [], future: [] };
      schedule(marksFromDoc<Annotation>(room.doc));
    };
    const onChange = (e: { transaction: { origin: unknown } }) => {
      if (e.transaction.origin !== LOCAL) pull();
    };
    map.observe(onChange);
    if (map.size > 0) pull();
    else if (latest.current.length && room.canEdit) pushMarks(room.doc, latest.current);
    return () => map.unobserve(onChange);
  }, [room, loaded, schedule]);

  const commit = useCallback(
    (next: Annotation[]) => {
      if (locked) return;
      const h = history.current;
      history.current = { past: [...h.past.slice(-199), latest.current], future: [] };
      schedule(next);
      share(next);
    },
    [locked, schedule, share],
  );

  const undo = useCallback(() => {
    const h = history.current;
    const prev = h.past.at(-1);
    if (locked || !prev) return;
    history.current = { past: h.past.slice(0, -1), future: [...h.future, latest.current] };
    schedule(prev);
    share(prev);
  }, [locked, schedule, share]);

  const redo = useCallback(() => {
    const h = history.current;
    const next = h.future.at(-1);
    if (locked || !next) return;
    history.current = { past: [...h.past, latest.current], future: h.future.slice(0, -1) };
    schedule(next);
    share(next);
  }, [locked, schedule, share]);

  // Unsaved or failed changes: keep the person from leaving without knowing.
  const unsaved = state === "saving" || state === "failed";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // Leaving the PDF (another file, another tab) saves what's pending straight away.
  useEffect(
    () => () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        void save();
      }
    },
    [save],
  );

  return {
    list,
    state,
    problem,
    mismatch,
    commit,
    undo,
    redo,
    canUndo: !locked && counts.past > 0,
    canRedo: !locked && counts.future > 0,
    retry: () => void save(),
    clear: async () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      history.current = { past: [], future: [] };
      setCounts({ past: 0, future: 0 });
      latest.current = [];
      version.current++;
      setList([]);
      await store.put({ fileId: file.id, sha256: null, annotations: [], updatedAt: Date.now() });
      savedVersion.current = version.current;
      setState("empty");
    },
    startOver: () => {
      setProblem(null);
      history.current = { past: [], future: [] };
      setCounts({ past: 0, future: 0 });
      latest.current = [];
      setList([]);
      setState("empty");
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Toolbar

export interface ToolSettings {
  tool: Tool;
  colour: string;
  /** 0, 1 or 2: thin, medium, thick. */
  size: number;
  /** The eraser rubs out only what it passes over ("part"), or removes each mark it touches ("whole"). */
  eraser?: "part" | "whole";
  /** The signature the Sign tool places on the next click. */
  stamp?: Stamp;
}

/** Eraser radius in page points, small to large. */
const ERASER_RADII = [4, 10, 20] as const;
export const eraserRadius = (s: ToolSettings) => ERASER_RADII[s.size] ?? 10;
const newPieceId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);

/** Runs the eraser along the path from `from` to `to`, so a quick swipe doesn't skip over marks. */
function rubAlong(marks: Annotation[], from: Point | null, to: Point, radius: number): Annotation[] {
  const steps = from ? Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (radius / 2))) : 1;
  let out = marks;
  for (let k = 1; k <= steps; k++) {
    const p: Point = from ? [from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps] : to;
    out = out.flatMap((a) => (a.kind === "note" ? [a] : eraseAt(a, p, radius, newPieceId)));
  }
  return out;
}

export function strokeWidth(s: ToolSettings): number {
  const g = widthGroup(s.tool) ?? "shape";
  return WIDTHS[g][s.size]!;
}

function ToolButton({ tool, current, onPick, label, icon, shortcut }: { tool: Tool; current: Tool; onPick: (t: Tool) => void; label: string; icon: ReactNode; shortcut?: string }) {
  const on = tool === current;
  return (
    <Tooltip content={label} shortcut={shortcut ? [shortcut] : undefined}>
      <button
        type="button"
        aria-pressed={on}
        aria-label={label}
        onClick={() => onPick(tool)}
        className={cx("grid size-7 place-items-center rounded-sm outline-none focus-visible:shadow-focus", on ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
      >
        {icon}
      </button>
    </Tooltip>
  );
}

const STATUS: Record<SaveState, string> = {
  loading: "Loading annotations…",
  empty: "No annotations yet",
  saving: "Saving…",
  saved: "Saved in Crate",
  failed: "Not saved",
  unreadable: "Annotations couldn't be read",
};

export function AnnotationToolbar({
  settings,
  onChange,
  notes,
  selected,
  onDelete,
  onExport,
  exporting,
  page,
  onClear,
}: {
  settings: ToolSettings;
  onChange: (s: ToolSettings) => void;
  notes: Annotations;
  selected: string | null;
  onDelete: () => void;
  /** The page being read, for "Erase all marks on page N". */
  page: number;
  onClear: (scope: "page" | "all") => void;
  onExport: (to: "download" | "library" | "into") => void;
  exporting: boolean;
}) {
  const pick = (tool: Tool) => onChange({ ...settings, tool });
  const locked = notes.state === "loading" || notes.state === "unreadable";
  const shape = SHAPES.find((s) => s.kind === settings.tool);
  const erasing = settings.tool === "eraser";
  const sized = widthGroup(settings.tool) ?? (erasing ? "eraser" : null);
  const onPage = notes.list.filter((a) => a.page === page).length;
  return (
    <div role="toolbar" aria-label="Annotation tools" className={cx("crate-tools relative flex min-h-11 shrink-0 flex-wrap items-center gap-1 border-b border-line-subtle px-2 py-1 text-xs text-ink-2", locked && "pointer-events-none opacity-50")}>
      <Glide hover={GLIDE_OVER} />
      <ToolButton tool="select" current={settings.tool} onPick={pick} label="Select and move" icon={<MousePointer2 size={14} aria-hidden />} shortcut="V" />
      <ToolButton tool="pen" current={settings.tool} onPick={pick} label="Pen" icon={<Pen size={14} aria-hidden />} shortcut="P" />
      <ToolButton tool="marker" current={settings.tool} onPick={pick} label="Marker" icon={<Brush size={14} aria-hidden />} shortcut="M" />
      <ToolButton tool="highlighter" current={settings.tool} onPick={pick} label="Highlighter" icon={<Highlighter size={14} aria-hidden />} shortcut="H" />
      <ToolButton tool="eraser" current={settings.tool} onPick={pick} label="Eraser" icon={<Eraser size={14} aria-hidden />} shortcut="E" />
      <ToolButton tool="text" current={settings.tool} onPick={pick} label="Text" icon={<Type size={14} aria-hidden />} shortcut="T" />
      <ToolButton tool="note" current={settings.tool} onPick={pick} label="Sticky note" icon={<StickyNote size={14} aria-hidden />} shortcut="N" />
      <SignButton settings={settings} onChange={onChange} />
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label={shape ? `Shapes: ${shape.label}` : "Shapes and text marks"}
            aria-pressed={!!shape}
            className={cx("inline-flex h-7 items-center gap-0.5 rounded-sm px-1.5 outline-none focus-visible:shadow-focus", shape ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
          >
            {shape?.icon ?? <Shapes size={14} aria-hidden />}
            <ChevronDown size={12} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent label="Shapes and text marks">
          {SHAPES.map((s) => (
            <MenuItem key={s.kind} icon={s.icon} onSelect={() => pick(s.kind)}>
              {s.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>

      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <div role="group" aria-label="Colour" className="flex items-center gap-0.5">
        {COLOURS.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-label={c.name}
            aria-pressed={settings.colour === c.value}
            onClick={() => onChange({ ...settings, colour: c.value })}
            className={cx("grid size-6 place-items-center rounded-full outline-none focus-visible:shadow-focus", settings.colour === c.value && "ring-2 ring-ink-2")}
          >
            <span className="size-3.5 rounded-full border border-black/10" style={{ background: c.value }} />
          </button>
        ))}
      </div>
      {erasing ? (
        <div role="group" aria-label="Eraser mode" className="crate-pop flex items-center rounded-sm bg-sunken p-0.5">
          {(
            [
              ["part", "Rub out", "Erases only what it passes over, splitting strokes"],
              ["whole", "Whole marks", "Removes each mark it touches"],
            ] as const
          ).map(([mode, name, hint]) => (
            <Tooltip key={mode} content={hint}>
              <button
                type="button"
                aria-pressed={(settings.eraser ?? "part") === mode}
                onClick={() => onChange({ ...settings, eraser: mode })}
                className={cx("h-6 rounded-xs px-2 outline-none focus-visible:shadow-focus", (settings.eraser ?? "part") === mode ? "bg-surface text-ink shadow-1" : "hover:bg-hover")}
              >
                {name}
              </button>
            </Tooltip>
          ))}
        </div>
      ) : null}
      <div role="group" aria-label={sized === "text" ? "Text size" : sized === "eraser" ? "Eraser size" : "Stroke width"} className={cx("flex items-center rounded-sm bg-sunken p-0.5", !sized && "opacity-40")}>
        {(["Thin", "Medium", "Thick"] as const).map((name, i) => (
          <button
            key={name}
            type="button"
            disabled={!sized}
            aria-label={sized === "text" || sized === "eraser" ? ["Small", "Medium", "Large"][i] : name}
            aria-pressed={settings.size === i}
            onClick={() => onChange({ ...settings, size: i })}
            className={cx("grid h-6 w-7 place-items-center rounded-xs outline-none focus-visible:shadow-focus", settings.size === i ? "bg-surface shadow-1" : "hover:bg-hover")}
          >
            {sized === "eraser" ? <span className="rounded-full border border-ink-2" style={{ width: 5 + i * 4, height: 5 + i * 4 }} /> : <span className="rounded-full bg-ink-2" style={{ width: 4 + i * 4, height: 1 + i * 2 }} />}
          </button>
        ))}
      </div>

      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <IconButton label="Undo" size="sm" disabled={!notes.canUndo} onClick={notes.undo}>
        <Undo2 size={14} aria-hidden />
      </IconButton>
      <IconButton label="Redo" size="sm" disabled={!notes.canRedo} onClick={notes.redo}>
        <Redo2 size={14} aria-hidden />
      </IconButton>
      <IconButton label="Delete selected annotation" size="sm" disabled={!selected} onClick={onDelete}>
        <Trash2 size={14} aria-hidden />
      </IconButton>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label="Erase all…" disabled={notes.list.length === 0} className="inline-flex h-7 items-center gap-0.5 rounded-sm px-1.5 text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus disabled:opacity-40">
            <Eraser size={14} aria-hidden />
            <ChevronDown size={12} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent label="Erase all">
          <MenuItem icon={<Eraser size={14} aria-hidden />} disabled={onPage === 0} onSelect={() => onClear("page")}>
            Erase all marks on page {page}
          </MenuItem>
          <MenuItem icon={<Trash2 size={14} aria-hidden />} onSelect={() => onClear("all")}>
            Erase every mark in this PDF
          </MenuItem>
        </MenuContent>
      </Menu>

      <span className="ml-auto flex items-center gap-2">
        <SaveSpot widest="No annotations yet">
          <span role="status" data-testid="annotation-status" className={cx("inline-flex items-center gap-1", notes.state === "failed" && "font-medium text-danger")}>
          {notes.state === "saving" ? <Loader2 size={12} aria-hidden className="animate-spin motion-reduce:animate-none" /> : null}
          {notes.state === "saved" ? <Check size={12} aria-hidden /> : null}
          {notes.state === "failed" ? <AlertTriangle size={12} aria-hidden /> : null}
          {STATUS[notes.state]}
          </span>
        </SaveSpot>
        {notes.state === "failed" ? (
          <Button size="sm" onClick={notes.retry}>
            Try again
          </Button>
        ) : null}
        <Button size="sm" variant="primary" disabled={exporting || notes.list.length === 0 || notes.state === "saving"} icon={exporting ? <Loader2 size={14} aria-hidden className="animate-spin" /> : <Save size={14} aria-hidden />} onClick={() => onExport("into")}>
          Save to this PDF
        </Button>
        <Menu>
          <MenuTrigger asChild>
            <Button size="sm" disabled={exporting || notes.list.length === 0} icon={<Download size={14} aria-hidden />}>
              Copy…
            </Button>
          </MenuTrigger>
          <MenuContent label="Export annotated PDF">
            <MenuItem icon={<Download size={14} aria-hidden />} onSelect={() => onExport("download")}>
              Download a copy
            </MenuItem>
            <MenuItem icon={<FilePlus2 size={14} aria-hidden />} onSelect={() => onExport("library")}>
              Save a copy to the library
            </MenuItem>
          </MenuContent>
        </Menu>
      </span>
    </div>
  );
}

/** Problems with stored annotations, shown above the pages. */
export function AnnotationNotices({ notes }: { notes: Annotations }) {
  if (notes.state === "unreadable") {
    return (
      <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-warn/30 bg-warn/10 px-3 py-2 text-xs text-ink">
        <AlertTriangle size={14} aria-hidden className="text-warn" />
        <span>
          The saved annotations for this PDF couldn&apos;t be read ({notes.problem}). They&apos;re left as they are; nothing will overwrite them unless you start over.
        </span>
        <Button size="sm" variant="danger" onClick={notes.startOver}>
          Start over
        </Button>
      </div>
    );
  }
  if (notes.mismatch) {
    return (
      <p role="note" className="flex shrink-0 items-center gap-2 border-b border-warn/30 bg-warn/10 px-3 py-2 text-xs text-ink">
        <AlertTriangle size={14} aria-hidden className="text-warn" />
        These annotations were made on a different version of this file, so some may not line up.
      </p>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Drawing

function Shape({ a, selected }: { a: Annotation; selected?: boolean }) {
  const common = { stroke: a.colour, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const, opacity: opacityOf(a), style: multiplies(a) ? { mixBlendMode: "multiply" as const } : undefined };
  let body: ReactNode;
  switch (a.kind) {
    case "ink":
      body = a.points.length === 1 ? <circle cx={a.points[0]![0]} cy={a.points[0]![1]} r={a.width / 2} fill={a.colour} opacity={common.opacity} style={common.style} /> : <polyline {...common} strokeWidth={a.width} points={a.points.map((p) => p.join(",")).join(" ")} />;
      break;
    case "rect":
    case "highlight": {
      const b = boundsOf(a);
      body = a.kind === "highlight" ? <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={a.colour} opacity={common.opacity} style={common.style} /> : <rect {...common} strokeWidth={a.width} x={b.x} y={b.y} width={b.w} height={b.h} />;
      break;
    }
    case "ellipse": {
      const b = boundsOf(a);
      body = <ellipse {...common} strokeWidth={a.width} cx={b.x + b.w / 2} cy={b.y + b.h / 2} rx={b.w / 2} ry={b.h / 2} />;
      break;
    }
    case "line":
      body = <line {...common} strokeWidth={a.width} x1={a.from[0]} y1={a.from[1]} x2={a.to[0]} y2={a.to[1]} />;
      break;
    case "arrow":
      body = (
        <g {...common} strokeWidth={a.width}>
          <line x1={a.from[0]} y1={a.from[1]} x2={a.to[0]} y2={a.to[1]} />
          <polyline points={arrowHead(a.from, a.to, a.width).map((p) => p.join(",")).join(" ")} />
        </g>
      );
      break;
    case "underline":
    case "strike":
      body = <line {...common} strokeWidth={a.width} x1={a.from[0]} y1={a.from[1]} x2={a.to[0]} y2={a.from[1]} />;
      break;
    case "text":
      body = (
        <text x={a.at[0]} y={a.at[1]} fill={a.colour} fontSize={a.size} fontFamily="Helvetica, Arial, sans-serif">
          {a.text.split("\n").map((line, i) => (
            <tspan key={i} x={a.at[0]} y={a.at[1] + a.size + i * a.size * 1.25 - a.size * 0.22}>
              {line || " "}
            </tspan>
          ))}
        </text>
      );
      break;
    case "sign":
      body = <image href={a.image} x={a.at[0]} y={a.at[1]} width={a.w} height={a.h} preserveAspectRatio="none" />;
      break;
    case "note":
      body = (
        <g>
          {/* Drawn by the note's button instead, at a size you can see and tap at any zoom. */}
          <rect x={a.at[0]} y={a.at[1]} width={NOTE_SIZE} height={NOTE_SIZE} fill="transparent" />
        </g>
      );
      break;
  }
  return (
    <g data-annotation={a.id} data-kind={a.kind}>
      {body}
      {selected ? <SelectionBox a={a} /> : null}
    </g>
  );
}

function SelectionBox({ a }: { a: Annotation }) {
  const b = boundsOf(a);
  const pad = 3;
  const box = <rect x={b.x - pad} y={b.y - pad} width={b.w + pad * 2} height={b.h + pad * 2} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />;
  if (a.kind !== "sign") return box;
  const r = handleSize(b);
  return (
    <>
      {box}
      <rect data-resize-handle x={b.x + b.w + pad - r / 2} y={b.y + b.h + pad - r / 2} width={r} height={r} rx={r / 5} fill="var(--surface, #fff)" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: "nwse-resize" }} />
    </>
  );
}

/** The resize corner's size in page points: big enough to grab, small next to a small signature. */
function handleSize(b: { w: number; h: number }) {
  return Math.max(6, Math.min(10, Math.min(b.w, b.h) / 3));
}

/** A new signature's box: about the width of a signature line, centred where the page was clicked. */
export function placeStamp(stamp: Stamp, at: Point, page: { w: number; h: number }) {
  let w = Math.min(170, page.w * 0.4);
  let h = w / stamp.ratio;
  if (h > 70) {
    h = 70;
    w = h * stamp.ratio;
  }
  const x = Math.max(0, Math.min(page.w - w, at[0] - w / 2));
  const y = Math.max(0, Math.min(page.h - h, at[1] - h / 2));
  return { at: [x, y] as Point, w, h };
}

/**
 * The Sign tool: places a saved signature, or opens the dialog to make one. Signatures are kept in
 * this browser only, and can be removed from the menu.
 */
function SignButton({ settings, onChange }: { settings: ToolSettings; onChange: (s: ToolSettings) => void }) {
  const { saved, add, remove } = useSavedSignatures();
  const [making, setMaking] = useState(false);
  const on = settings.tool === "sign";
  const use = (stamp: Stamp) => onChange({ ...settings, tool: "sign", stamp: { image: stamp.image, ratio: stamp.ratio } });
  const button = (
    <button
      type="button"
      aria-label="Sign: add your signature"
      aria-pressed={on}
      onClick={saved.length ? undefined : () => setMaking(true)}
      className={cx("inline-flex h-7 items-center gap-1 rounded-sm px-1.5 outline-none focus-visible:shadow-focus", on ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
    >
      <Signature size={14} aria-hidden />
      <span>Sign</span>
      {saved.length ? <ChevronDown size={12} aria-hidden /> : null}
    </button>
  );
  return (
    <>
      {saved.length ? (
        <Menu>
          <MenuTrigger asChild>{button}</MenuTrigger>
          <MenuContent label="Signatures">
            {saved.map((s, i) => (
              <div key={s.id} className="flex items-center gap-1">
                <MenuItem onSelect={() => use(s)}>
                  <span className="flex h-9 w-40 items-center rounded-xs bg-white px-1.5">
                    <img src={s.image} alt={`Saved signature ${i + 1}`} className="max-h-8 max-w-full object-contain" />
                  </span>
                </MenuItem>
                <button
                  type="button"
                  aria-label={`Remove saved signature ${i + 1} from this browser`}
                  onClick={() => remove(s.id)}
                  className="grid size-7 shrink-0 place-items-center rounded-sm text-ink-3 outline-none hover:bg-hover hover:text-danger focus-visible:shadow-focus"
                >
                  <X size={13} aria-hidden />
                </button>
              </div>
            ))}
            <MenuItem icon={<Signature size={14} aria-hidden />} onSelect={() => setMaking(true)}>
              New signature…
            </MenuItem>
          </MenuContent>
        </Menu>
      ) : (
        button
      )}
      <SignatureDialog
        open={making}
        onOpenChange={setMaking}
        onCreate={(stamp, remember) => {
          if (remember) add(stamp);
          use(stamp);
        }}
      />
    </>
  );
}

const list0 = (n: Annotations) => n.list;
const NOTE_COLOURS = ["#f5a524", "#f5d90a", "#30a46c", "#0091ff", "#e5484d", "#8e4ec6"];

type Editing = { kind: "text"; at: Point; id: string | null; text: string } | { kind: "note"; id: string };

/**
 * One page's annotations, drawn in an SVG whose viewBox is the page in points, so zooming and
 * resizing scale them with the page. Pointer input is only taken while annotating; otherwise the
 * layer lets scrolling and clicks through, except on sticky notes, which open to show their text.
 */
/**
 * Stylus mode: once a pen (Apple Pencil, Surface Pen…) touches any page, fingers scroll and
 * only the pen draws, so a resting palm leaves no marks. Shared by every page of every PDF.
 */
let stylusSeen = false;
const stylusListeners = new Set<() => void>();
function noteStylus() {
  if (stylusSeen) return;
  stylusSeen = true;
  for (const l of stylusListeners) l();
}
function useStylusMode(): boolean {
  return useSyncExternalStore(
    (cb) => {
      stylusListeners.add(cb);
      return () => stylusListeners.delete(cb);
    },
    () => stylusSeen,
    () => false,
  );
}

export function PageAnnotations({
  page,
  size,
  scale,
  notes,
  active,
  settings,
  selected,
  onSelect,
  pending = null,
  onPendingDone,
  reveal = null,
  onRevealed,
  onTool,
}: {
  page: number;
  size: { w: number; h: number };
  scale: number;
  notes: Annotations;
  active: boolean;
  settings: ToolSettings;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** A note just added from the right-click menu, open for typing. */
  pending?: string | null;
  onPendingDone?: () => void;
  /** A note to open, chosen in the notes panel. */
  reveal?: string | null;
  onRevealed?: () => void;
  /** Switches tool: after placing a signature, back to select so it can be moved and resized. */
  onTool?: (t: Tool) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [erasing, setErasing] = useState<Set<string> | null>(null);
  // "Rub out" eraser: the page's marks as they are mid-swipe, and where the pointer was last.
  const [rub, setRub] = useState<Annotation[] | null>(null);
  const lastRub = useRef<Point | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [drag, setDrag] = useState<{ id: string; start: Point; d: Point } | null>(null);
  // Resizing a signature from its corner, keeping its proportions.
  const [resize, setResize] = useState<{ id: string; start: Point; w: number; d: number } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const stylus = useStylusMode();
  /** The pointer drawing the current stroke; other fingers are ignored until it lifts. */
  const drawingPointer = useRef<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Sticky notes can be dragged around the page in either mode; a short press still opens them.
  const [noteDrag, setNoteDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  if (reveal && reveal !== revealed) {
    setRevealed(reveal);
    if (list0(notes).some((a) => a.id === reveal && a.page === page)) setOpen(reveal);
  }
  const { list, commit } = notes;
  const mine = list.filter((a) => a.page === page);
  const tolerance = 6 / scale;

  const toPage = (e: { clientX: number; clientY: number }): Point => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size.w, ((e.clientY - r.top) / r.height) * size.h];
  };

  const base = () => fresh(page, settings.colour);

  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!active || e.button !== 0) return;
    if (e.pointerType === "pen") noteStylus();
    // With a stylus in use, a finger or palm scrolls instead of drawing.
    if (e.pointerType === "touch" && (stylus || stylusSeen)) return;
    if (drawingPointer.current !== null && drawingPointer.current !== e.pointerId) return;
    drawingPointer.current = e.pointerId;
    const p = toPage(e);
    const t = settings.tool;
    if (t === "text") {
      e.preventDefault();
      const hit = hitTest(mine, page, p, tolerance);
      if (hit?.kind === "text") setEditing({ kind: "text", at: hit.at, id: hit.id, text: hit.text });
      else setEditing({ kind: "text", at: p, id: null, text: "" });
      return;
    }
    if (t === "sign") {
      e.preventDefault();
      if (!settings.stamp) return;
      const box = placeStamp(settings.stamp, p, size);
      const sig: Annotation = { ...base(), kind: "sign", ...box, image: settings.stamp.image };
      commit([...list, sig]);
      onSelect(sig.id);
      onTool?.("select");
      return;
    }
    if (t === "select" && selected) {
      const sel = mine.find((a) => a.id === selected);
      if (sel?.kind === "sign") {
        const r = handleSize(sel) + tolerance;
        if (Math.abs(p[0] - (sel.at[0] + sel.w + 3)) <= r && Math.abs(p[1] - (sel.at[1] + sel.h + 3)) <= r) {
          e.currentTarget.setPointerCapture(e.pointerId);
          e.preventDefault();
          setResize({ id: sel.id, start: p, w: sel.w, d: 0 });
          return;
        }
      }
    }
    if (t === "note") {
      e.preventDefault();
      const note: Annotation = { ...base(), kind: "note", at: [p[0] - NOTE_SIZE / 2, p[1] - NOTE_SIZE / 2], text: "" };
      commit([...list, note]);
      onSelect(note.id);
      setEditing({ kind: "note", id: note.id });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    if (t === "pen" || t === "marker" || t === "highlighter") setDraft({ ...base(), kind: "ink", tool: t, width: strokeWidth(settings), points: [p] });
    else if (t === "eraser" && (settings.eraser ?? "part") === "part") {
      lastRub.current = p;
      setRub(rubAlong(mine, null, p, eraserRadius(settings)));
    } else if (t === "eraser") setErasing(new Set(mine.filter((a) => hitTest([a], page, p, Math.max(tolerance, eraserRadius(settings)))).map((a) => a.id)));
    else if (t === "select") {
      const hit = hitTest(mine, page, p, tolerance);
      onSelect(hit?.id ?? null);
      if (hit) setDrag({ id: hit.id, start: p, d: [0, 0] });
    } else setDraft({ ...base(), kind: t, width: strokeWidth(settings), from: p, to: p } as Annotation);
  };

  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!active) return;
    if (drawingPointer.current !== null && drawingPointer.current !== e.pointerId) return;
    if (settings.tool === "eraser" || settings.tool === "sign") setHover(toPage(e));
    if (resize) {
      const p = toPage(e);
      setResize({ ...resize, d: p[0] - resize.start[0] });
      return;
    }
    if (rub) {
      const p = toPage(e);
      setRub(rubAlong(rub, lastRub.current, p, eraserRadius(settings)));
      lastRub.current = p;
      return;
    }
    if (!draft && !erasing && !drag) return;
    const p = toPage(e);
    if (draft?.kind === "ink") setDraft({ ...draft, points: [...draft.points, p] });
    else if (draft && "from" in draft) setDraft({ ...draft, to: draft.kind === "underline" || draft.kind === "strike" ? [p[0], draft.from[1]] : p });
    else if (erasing) {
      const hit = hitTest(mine.filter((a) => !erasing.has(a.id)), page, p, Math.max(tolerance, eraserRadius(settings)));
      if (hit) setErasing(new Set([...erasing, hit.id]));
    } else if (drag) setDrag({ ...drag, d: [p[0] - drag.start[0], p[1] - drag.start[1]] });
  };

  const resized = (a: Annotation): Annotation => {
    if (!resize || a.id !== resize.id || a.kind !== "sign") return a;
    const w = Math.max(24, Math.min(size.w - a.at[0], resize.w + resize.d));
    return { ...a, w, h: (w * a.h) / a.w };
  };

  const up = (e?: ReactPointerEvent<SVGSVGElement>) => {
    if (e && drawingPointer.current !== null && drawingPointer.current !== e.pointerId) return;
    drawingPointer.current = null;
    if (resize) {
      if (resize.d !== 0) commit(list.map(resized));
      setResize(null);
      return;
    }
    if (rub) {
      const changed = rub.length !== mine.length || rub.some((a, i) => a !== mine[i]);
      if (changed) {
        commit([...list.filter((a) => a.page !== page), ...rub]);
        if (selected && !rub.some((a) => a.id === selected)) onSelect(null);
      }
      setRub(null);
      lastRub.current = null;
      return;
    }
    if (draft?.kind === "ink") commit([...list, { ...draft, points: simplify(draft.points, 0.5) }]);
    else if (draft && "from" in draft && Math.hypot(draft.to[0] - draft.from[0], draft.to[1] - draft.from[1]) >= 3) commit([...list, draft]);
    else if (erasing?.size) {
      commit(list.filter((a) => !erasing.has(a.id)));
      if (selected && erasing.has(selected)) onSelect(null);
    } else if (drag && (drag.d[0] !== 0 || drag.d[1] !== 0)) commit(list.map((a) => (a.id === drag.id ? moved(a, drag.d[0], drag.d[1]) : a)));
    setDraft(null);
    setErasing(null);
    setDrag(null);
  };

  const doubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!active || settings.tool !== "select") return;
    const hit = hitTest(mine, page, toPage(e), tolerance);
    if (hit?.kind === "text") setEditing({ kind: "text", at: hit.at, id: hit.id, text: hit.text });
    if (hit?.kind === "note") setEditing({ kind: "note", id: hit.id });
  };

  const finishText = (text: string) => {
    if (editing?.kind !== "text") return;
    const trimmed = text.replace(/\s+$/, "");
    if (editing.id) {
      commit(trimmed ? list.map((a) => (a.id === editing.id && a.kind === "text" ? { ...a, text: trimmed } : a)) : list.filter((a) => a.id !== editing.id));
    } else if (trimmed) {
      commit([...list, { ...base(), kind: "text", at: editing.at, size: WIDTHS.text[settings.size]!, text: trimmed }]);
    }
    setEditing(null);
  };

  const finishNote = (id: string, text: string) => {
    const current = list.find((a) => a.id === id);
    if (current?.kind === "note" && current.text !== text) {
      // An empty new note is dropped rather than kept as an empty marker.
      commit(text.trim() ? list.map((a) => (a.id === id ? { ...current, text } : a)) : list.filter((a) => a.id !== id));
    } else if (current?.kind === "note" && !text.trim()) {
      commit(list.filter((a) => a.id !== id));
    }
    setEditing(null);
  };

  const noteShown = (id: string) => (editing?.kind === "note" && editing.id === id) || pending === id;
  const editable = notes.state !== "unreadable" && notes.state !== "loading";
  const notePointerDown = (e: ReactPointerEvent<HTMLButtonElement>, a: Extract<Annotation, { kind: "note" }>) => {
    if (e.button !== 0 || !editable || (active && settings.tool !== "select")) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setNoteDrag({ id: a.id, x: e.clientX, y: e.clientY, dx: 0, dy: 0, moved: false });
  };
  const notePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!noteDrag) return;
    const r = svg.current!.getBoundingClientRect();
    const dx = ((e.clientX - noteDrag.x) / r.width) * size.w;
    const dy = ((e.clientY - noteDrag.y) / r.height) * size.h;
    setNoteDrag({ ...noteDrag, dx, dy, moved: noteDrag.moved || Math.hypot(e.clientX - noteDrag.x, e.clientY - noteDrag.y) > 3 });
  };
  const notePointerUp = (a: Extract<Annotation, { kind: "note" }>) => {
    const d = noteDrag;
    setNoteDrag(null);
    if (!d) return false;
    if (!d.moved) return false;
    const x = Math.max(0, Math.min(size.w - NOTE_SIZE, a.at[0] + d.dx));
    const y = Math.max(0, Math.min(size.h - NOTE_SIZE, a.at[1] + d.dy));
    commit(list.map((n) => (n.id === a.id ? { ...a, at: [x, y] as Point } : n)));
    return true;
  };
  const noteAt = (a: Extract<Annotation, { kind: "note" }>): Point =>
    noteDrag?.id === a.id && noteDrag.moved ? [Math.max(0, Math.min(size.w - NOTE_SIZE, a.at[0] + noteDrag.dx)), Math.max(0, Math.min(size.h - NOTE_SIZE, a.at[1] + noteDrag.dy))] : a.at;
  const recolour = (id: string, colour: string) => commit(list.map((n) => (n.id === id ? { ...n, colour } : n)));
  const removeNote = (id: string) => {
    commit(list.filter((n) => n.id !== id));
    setOpen(null);
    setEditing(null);
    onRevealed?.();
  };
  const shown = (rub ?? mine)
    .filter((a) => !erasing?.has(a.id))
    .map((a) => (a.kind === "note" && noteDrag?.id === a.id ? { ...a, at: noteAt(a) } : a))
    .map((a) => (drag?.id === a.id ? moved(a, drag.d[0], drag.d[1]) : a))
    .map(resized);
  const cursor = !active ? undefined : settings.tool === "select" ? "default" : settings.tool === "text" ? "text" : settings.tool === "eraser" ? "none" : settings.tool === "sign" ? "copy" : "crosshair";
  // A note's on-screen width in page points: never smaller than NOTE_MIN pixels.
  const noteW = Math.max(NOTE_SIZE, NOTE_MIN / scale);
  const pct = (p: Point) => ({ left: `${(p[0] / size.w) * 100}%`, top: `${(p[1] / size.h) * 100}%` });

  return (
    <>
      <svg
        ref={svg}
        viewBox={`0 0 ${size.w} ${size.h}`}
        preserveAspectRatio="none"
        aria-hidden
        data-annotation-layer={page}
        className={cx("absolute inset-0 h-full w-full overflow-visible", active ? (stylus ? "touch-pan-x touch-pan-y" : "touch-none") : "pointer-events-none")}
        style={{ cursor }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={doubleClick}
      >
        {shown.map((a) => (
          <Shape key={a.id} a={a} selected={active && a.id === selected} />
        ))}
        {draft ? <Shape a={draft} /> : null}
        {active && settings.tool === "sign" && settings.stamp && hover ? (
          (() => {
            const g = placeStamp(settings.stamp, hover, size);
            return <image href={settings.stamp.image} x={g.at[0]} y={g.at[1]} width={g.w} height={g.h} opacity={0.55} preserveAspectRatio="none" pointerEvents="none" />;
          })()
        ) : null}
        {active && settings.tool === "eraser" && hover ? (
          <circle
            cx={hover[0]}
            cy={hover[1]}
            r={(settings.eraser ?? "part") === "part" ? eraserRadius(settings) : Math.max(tolerance, eraserRadius(settings))}
            fill={rub || erasing ? "rgba(229,72,77,.12)" : "rgba(255,255,255,.35)"}
            stroke="var(--accent)"
            strokeWidth={1.25}
            strokeDasharray={(settings.eraser ?? "part") === "part" ? undefined : "3 2"}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ) : null}
      </svg>

      {/* Sticky notes stay reachable by keyboard and screen readers in both modes. */}
      {mine.map((a) =>
        a.kind === "note" ? (
          <button
            key={a.id}
            type="button"
            aria-label={a.text ? `Note: ${a.text}. Drag to move.` : "Empty note. Drag to move."}
            aria-expanded={open === a.id || noteShown(a.id)}
            onPointerDown={(e) => notePointerDown(e, a)}
            onPointerMove={notePointerMove}
            onPointerUp={(e) => {
              e.stopPropagation();
              if (notePointerUp(a)) return;
              if (active) onSelect(a.id);
              setOpen(open === a.id ? null : a.id);
            }}
            onPointerCancel={() => setNoteDrag(null)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setOpen(open === a.id ? null : a.id);
              }
            }}
            onDoubleClick={() => editable && setEditing({ kind: "note", id: a.id })}
            className={cx(
              "absolute touch-none rounded-xs outline-none transition-[filter,transform] duration-150 focus-visible:shadow-focus",
              noteDrag?.id === a.id && noteDrag.moved ? "scale-110 cursor-grabbing drop-shadow-lg" : editable && "cursor-grab",
              active && settings.tool !== "select" && "pointer-events-none",
            )}
            style={{ ...pct(noteAt(a)), width: `max(${NOTE_SIZE * scale}px, ${NOTE_MIN}px)`, height: `max(${NOTE_SIZE * scale}px, ${NOTE_MIN}px)` }}
          >
            <NoteIcon colour={a.colour} />
          </button>
        ) : null,
      )}

      {mine.map((a) =>
        a.kind === "note" && (open === a.id || noteShown(a.id)) && !(noteDrag?.id === a.id && noteDrag.moved) ? (
          <NotePopover
            key={`pop-${a.id}-${noteShown(a.id)}`}
            note={a}
            editable={noteShown(a.id)}
            canChange={editable}
            flip={a.at[0] + noteW + 4 + 260 / scale > size.w}
            style={a.at[0] + noteW + 4 + 260 / scale > size.w ? { right: `${((size.w - a.at[0] + 4) / size.w) * 100}%`, top: pct(a.at).top } : pct([a.at[0] + noteW + 4, a.at[1]])}
            onEdit={() => setEditing({ kind: "note", id: a.id })}
            onColour={(c) => recolour(a.id, c)}
            onDelete={() => removeNote(a.id)}
            onDone={(t) => {
              if (!noteShown(a.id)) {
                setOpen(null);
                onRevealed?.();
                return;
              }
              finishNote(a.id, t);
              setOpen(t.trim() ? a.id : null);
              if (pending === a.id) onPendingDone?.();
            }}
          />
        ) : null,
      )}

      {editing?.kind === "text" ? (
        <TextInput
          key={editing.id ?? "new"}
          initial={editing.text}
          colour={editing.id ? (list.find((a) => a.id === editing.id)?.colour ?? settings.colour) : settings.colour}
          fontSize={(editing.id ? ((list.find((a) => a.id === editing.id) as Extract<Annotation, { kind: "text" }> | undefined)?.size ?? 14) : WIDTHS.text[settings.size]!) * scale}
          style={pct(editing.at)}
          onDone={finishText}
          onCancel={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function TextInput({ initial, colour, fontSize, style, onDone, onCancel }: { initial: string; colour: string; fontSize: number; style: React.CSSProperties; onDone: (t: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const done = useRef(false);
  const finish = (cancel: boolean) => {
    if (done.current) return;
    done.current = true;
    if (cancel) onCancel();
    else onDone(text);
  };
  return (
    <textarea
      autoFocus
      aria-label="Annotation text"
      value={text}
      rows={Math.max(1, text.split("\n").length)}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(false)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") finish(true);
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          finish(false);
        }
      }}
      className="absolute z-10 min-w-[8ch] resize-none rounded-xs border border-accent bg-white/90 p-0 leading-[1.25] outline-none"
      style={{ ...style, color: colour, fontSize, fontFamily: "Helvetica, Arial, sans-serif", width: `${Math.max(8, ...text.split("\n").map((l) => l.length + 2))}ch` }}
    />
  );
}

/** Smallest on-screen size of a sticky note, in pixels, so it stays easy to find and tap when zoomed out. */
const NOTE_MIN = 26;

/** The sticky note itself: a coloured square with lines, filling its button. */
export function NoteIcon({ colour }: { colour: string }) {
  return (
    <span aria-hidden className="grid size-full place-items-center rounded-xs border border-black/30 shadow-[0_1px_3px_rgb(0_0_0/0.3)]" style={{ background: colour }}>
      <StickyNote className="size-[60%] text-black/60" strokeWidth={2} />
    </span>
  );
}

function NotePopover({
  note,
  editable,
  canChange,
  flip,
  style,
  onDone,
  onEdit,
  onColour,
  onDelete,
}: {
  note: Extract<Annotation, { kind: "note" }>;
  editable: boolean;
  canChange: boolean;
  flip: boolean;
  style: React.CSSProperties;
  onDone: (t: string) => void;
  onEdit: () => void;
  onColour: (c: string) => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(note.text);
  const when = new Date(note.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div
      role="dialog"
      aria-label="Sticky note"
      className={cx("crate-pop absolute z-10 w-64 overflow-hidden rounded-md bg-raised text-sm text-ink shadow-3", flip ? "origin-top-right" : "origin-top-left")}
      style={style}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-2xs font-medium text-black/70" style={{ background: note.colour }}>
        <StickyNote size={12} aria-hidden />
        <span>Page {note.page}</span>
        <span className="ml-auto font-normal">{when}</span>
      </div>
      <div className="p-2.5">
        {editable ? (
          <textarea
            autoFocus
            aria-label="Note text"
            value={text}
            placeholder="Write a note…"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e: ReactKeyboardEvent) => {
              e.stopPropagation();
              if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) onDone(text);
            }}
            rows={4}
            className="w-full resize-y rounded-xs border border-line bg-surface p-1.5 text-sm outline-none focus-visible:shadow-focus"
          />
        ) : (
          <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{note.text || <span className="text-ink-3">Empty note</span>}</p>
        )}
        <div className="mt-2 flex items-center gap-1">
          {canChange ? (
            <>
              <span role="group" aria-label="Note colour" className="flex gap-1">
                {NOTE_COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={c === note.colour}
                    onClick={() => onColour(c)}
                    className={cx("size-4 rounded-full border border-black/15 outline-none transition-transform focus-visible:shadow-focus", c === note.colour && "ring-2 ring-accent ring-offset-1 ring-offset-raised")}
                    style={{ background: c }}
                  />
                ))}
              </span>
              <IconButton label="Delete note" size="xs" className="ml-1" onClick={onDelete}>
                <Trash2 size={13} aria-hidden />
              </IconButton>
            </>
          ) : null}
          <span className="flex-1" />
          {!editable && canChange ? (
            <Button size="sm" variant="ghost" onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          <Button size="sm" variant={editable ? "primary" : "secondary"} onClick={() => onDone(text)}>
            {editable ? "Done" : "Close"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Keyboard shortcuts while annotating; ignored while typing in a field. */
export function annotationKeys(e: ReactKeyboardEvent, api: { notes: Annotations; selected: string | null; setSelected: (id: string | null) => void; setTool: (t: Tool) => void }): boolean {
  const target = e.target as HTMLElement;
  if (target.closest("input, textarea, [contenteditable=true]")) return false;
  const mod = e.metaKey || e.ctrlKey;
  const { notes, selected } = api;
  if (mod && e.key.toLowerCase() === "z") {
    if (e.shiftKey) notes.redo();
    else notes.undo();
    return true;
  }
  if (mod && e.key.toLowerCase() === "y") {
    notes.redo();
    return true;
  }
  if ((e.key === "Delete" || e.key === "Backspace") && selected) {
    notes.commit(notes.list.filter((a) => a.id !== selected));
    api.setSelected(null);
    return true;
  }
  if (e.key === "Escape" && selected) {
    api.setSelected(null);
    return true;
  }
  if (mod || e.altKey) return false;
  const tools: Record<string, Tool> = { v: "select", p: "pen", m: "marker", h: "highlighter", e: "eraser", t: "text", n: "note" };
  const t = tools[e.key.toLowerCase()];
  if (t) {
    api.setTool(t);
    return true;
  }
  return false;
}
