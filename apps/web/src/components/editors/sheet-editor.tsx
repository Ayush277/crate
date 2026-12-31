"use client";

import { useAccount } from "@/components/account/account-context";
import { MacroDialog } from "./sheet-macros";
import { splitName, uniqueName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, TextField, useToast } from "@crate/ui";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownAZ, ArrowDownToLine, Braces, ArrowRightToLine, ArrowUpZA, ChartColumn, Check, ChevronDown, ChevronUp, Copy, Database, DecimalsArrowLeft, DecimalsArrowRight, Download, ExternalLink, Filter, Paintbrush, PanelTop, Plus, Redo2, Rows3, Search, Sigma, SquareFunction, StickyNote, Undo2, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { leftSaver, readLeft } from "@/lib/left-at";
import { columnName } from "@/components/viewers/csv-viewer";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, ViewSwitch, type ViewerProps } from "@/components/viewers/frame";
import { downloadBlob } from "@/lib/download";
import { takenNames } from "@/lib/library/ops";
import { fileHref, inCrate } from "@/lib/places";
import {
  cellLink,
  columnCount,
  deleteColumn,
  deleteRow,
  display,
  editText,
  insertColumn,
  insertRow,
  KEPT,
  KEPT_PLAIN,
  mimeFor,
  noteText,
  parseInput,
  readBook,
  recalcBook,
  shiftSheetRefs,
  setCell,
  SHEET_FORMATS,
  sheetNameProblem,
  withNote,
  sortRows,
  writeBook,
  type BookModel,
  type Cell,
  type LoadedBook,
  type Row,
  type SheetModel, macroBook } from "@/lib/sheets/book";
import type { Scalar } from "@/lib/sheets/formula";
import { printHtml, sheetTableHtml } from "@/lib/print";
import { buildPivot, type PivotSpec } from "@/lib/sheets/pivot";
import { blockRects, cellCss, conditional, describeValidation, isValid, listOptions, newId, rowHeight, shiftRects, styleBlock, validationAt, withBorders, withFill, type BorderKind, type CellStyle, type CfRule, type Validation } from "@/lib/sheets/styles";
import { usePhone } from "./phone-bar";
import { SheetPhoneBar } from "./sheet-phone-bar";
import { FormatBar, PivotDialog, RulesDialog, ValidationDialog } from "./sheet-format";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession, type Session } from "./session";
import { cellAt, useSpot } from "@/lib/spot";
import { blockStats, blockText, bumpDecimals, clearBlock, fillDown, fillRight, fillSeries, formatBlock, NUMBER_FORMATS, removeDuplicates, splitToColumns, trimBlock, type Block } from "@/lib/sheets/range";
import { chartData } from "@/lib/sheets/chart";
import { ChartDialog, ChartSvg } from "./sheet-chart";
import { FindBar, useFindShortcut } from "@/components/find/find-bar";
import { findPattern, NO_OPTIONS, type FindOptions } from "@/lib/find";
import { CHART_COLOURS } from "@/lib/sheets/chart";
import { drawnFrom, fileCharts, madeChart, type FileChart } from "@/lib/sheets/file-charts";
import type { NewChart } from "@/lib/sheets/keep-drawings";
import { SheetDashboard } from "./sheet-dashboard";
import { useShell } from "@/components/shell/shell-context";
import type { LiveProvider } from "@/lib/live/provider";
import { bookFromDoc, sameBook, LOCAL, pushBook } from "@/lib/live/content";

/** Functions offered in the Functions menu, grouped as in Sheets' function list. */
const FUNCTION_GROUPS: { label: string; fns: string[] }[] = [
  { label: "Common", fns: ["SUM", "AVERAGE", "COUNT", "MIN", "MAX", "IF", "ROUND"] },
  { label: "Lookup", fns: ["VLOOKUP", "XLOOKUP", "INDEX", "MATCH", "HLOOKUP"] },
  { label: "Conditional", fns: ["SUMIF", "SUMIFS", "COUNTIF", "COUNTIFS", "AVERAGEIF", "IFS", "IFERROR", "SWITCH"] },
  { label: "Statistics", fns: ["MEDIAN", "MODE", "STDEV", "VAR", "PERCENTILE", "QUARTILE", "RANK", "LARGE", "SMALL", "SUMPRODUCT"] },
  { label: "Maths", fns: ["ABS", "ROUNDUP", "ROUNDDOWN", "MROUND", "TRUNC", "MOD", "POWER", "SQRT", "RAND", "RANDBETWEEN"] },
  { label: "Text", fns: ["TEXT", "CONCAT", "TEXTJOIN", "TEXTBEFORE", "TEXTAFTER", "LEFT", "RIGHT", "MID", "LEN", "TRIM", "PROPER", "UPPER", "LOWER", "SUBSTITUTE", "SEARCH", "EXACT"] },
  { label: "Date", fns: ["TODAY", "NOW", "DATE", "EDATE", "EOMONTH", "DATEDIF", "NETWORKDAYS", "WORKDAY", "YEAR", "MONTH", "DAY", "WEEKDAY", "DAYS"] },
  { label: "Finance", fns: ["PMT", "FV", "PV", "NPV"] },
  { label: "Logic", fns: ["AND", "OR", "NOT", "XOR", "IFNA", "CHOOSE", "ISBLANK", "ISNUMBER", "ISTEXT"] },
];

const ROW_H = 28;
const HEAD_H = 28;
const NUM_W = 56;
const COL_W = 120;

/** Columns as wide as the file says, or wide enough for what's in them when it doesn't say. */
function startWidths(book: BookModel, base: LoadedBook["base"]): Record<string, number> {
  const out: Record<string, number> = {};
  const ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  const family = ctx ? getComputedStyle(document.body).fontFamily : "";
  book.sheets.forEach((s, i) => {
    const own = base?.Sheets[s.origin ?? s.name]?.["!cols"];
    for (let c = 0; c < Math.min(100, columnCount(s.rows)); c++) {
      const set = own?.[c]?.wpx;
      if (set && !own[c]!.hidden) {
        out[`${i}:${c}`] = Math.max(32, Math.min(600, Math.round(set)));
        continue;
      }
      if (!ctx) continue;
      let max = 0;
      for (let r = 0; r < Math.min(300, s.rows.length); r++) {
        const cell = s.rows[r]?.[c];
        if (!cell || cell.st?.wrap) continue;
        ctx.font = `${cell.st?.b || r === 0 ? 600 : 400} ${cell.st?.sz ? Math.round(cell.st.sz * 1.1) : 12}px ${family}`;
        max = Math.max(max, ctx.measureText(display(cell).slice(0, 200)).width);
      }
      if (max) out[`${i}:${c}`] = Math.max(72, Math.min(320, Math.ceil(max) + 22));
    }
  });
  return out;
}
const EXTRA_ROWS = 50;

/** One of the sheet's charts, over the cells where Excel shows it. */
function SheetChartCard({ chart, book, style, onHide }: { chart: FileChart; book: BookModel; style: React.CSSProperties; onHide: () => void }) {
  const data = useMemo(() => drawnFrom(chart, book), [chart, book]);
  if (!data) return null;
  return (
    <figure className="group absolute z-[13] flex flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-sm" style={style} onMouseDown={(e) => e.stopPropagation()}>
      <figcaption className="flex h-9 shrink-0 items-center gap-2 pl-3 pr-1.5 text-xs font-medium">
        <span className="min-w-0 flex-1 truncate">{chart.title || "Chart"}</span>
        <button type="button" onClick={onHide} className="rounded-md px-2 py-1 text-2xs font-normal text-ink-3 opacity-0 transition-opacity hover:bg-hover hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100">
          Hide charts
        </button>
      </figcaption>
      <div className="min-h-0 flex-1 px-1 pb-1 [&>svg]:size-full">
        <ChartSvg data={data} kind={chart.kind} title={chart.title} bare />
      </div>
    </figure>
  );
}
const EXTRA_COLS = 8;
const HISTORY = 100;

type Props = ViewerProps & { editable: boolean; onReload: () => void; live?: boolean; room?: LiveProvider | null };

/**
 * Spreadsheet Studio. CSV/TSV, workbooks Crate made and imported .xlsx files whose every part
 * Crate can keep are edited in place. Other workbooks open read-only with an explicit "Edit a
 * copy", and the banner lists what saving would lose.
 */
/** A selected row number or column letter: the selection tint over a solid header, so cells scrolling underneath don't show through. */
const SELECTED_HEAD = "bg-[linear-gradient(var(--bg-selected),var(--bg-selected))] text-ink";

export default function SheetEditor({ file, blob: latest, editable: asked, live = false, onReload, room = null }: Props) {
  // Read once and kept: after a save the viewer hands over the new bytes, but the open workbook and the file it was
  // read from must stay a pair, or added rows and new charts would be counted twice when saving again.
  const [first] = useState(latest);
  const blob = room ? latest : first;
  const source = SHEET_FORMATS[file.formatId] ?? "csv";
  const [loaded, setLoaded] = useState<LoadedBook | { error: string } | null>(null);
  const baseRef = useRef<LoadedBook["base"]>(null);
  const session = useEditorSession<BookModel>({ file, kind: "sheet", serialize: (m) => new Blob([writeBook(m, baseRef.current)], { type: mimeFor[m.source] }) });
  const { change } = session;
  const [initial, setInitial] = useState<BookModel | null>(null);

  useEffect(() => {
    let cancelled = false;
    blob
      .arrayBuffer()
      .then((b) => readBook(new Uint8Array(b), source))
      .then(
        (l) => {
          if (cancelled) return;
          baseRef.current = l.base;
          setLoaded(l);
        },
        (e) => !cancelled && setLoaded({ error: e instanceof Error ? e.message : "Unknown error" }),
      );
    return () => {
      cancelled = true;
    };
  }, [blob, source]);

  const ready = loaded && !("error" in loaded) ? loaded : null;
  const editable = room ? asked : asked || (live && source === "xlsx" && !!ready && ready.fidelity.lost.length === 0);
  useEffect(() => {
    // Live: the shared workbook is the source; this file is this person's copy of it.
    if (!ready || initial !== null || !(room || !editable || session.recovery === null)) return;
    const shared = room && bookFromDoc(room.doc);
    setInitial(shared || ready.model); // eslint-disable-line react-hooks/set-state-in-effect
    // What others changed while it was closed goes into this person's own file too.
    if (shared && !sameBook(shared, ready.model)) change(shared);
  }, [ready, initial, editable, session.recovery, room, change]);

  if (loaded === null || (editable && !room && session.recovery === undefined)) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in loaded) {
    return (
      <ViewerError file={file} title="This spreadsheet couldn't be read">
        It may be damaged, password-protected, or a variant SheetJS can&apos;t read. ({loaded.error})
      </ViewerError>
    );
  }
  if (editable && !room && session.recovery) {
    return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setInitial(v ?? loaded.model))} />;
  }
  if (!initial) return null;
  return <Workspace file={file} blob={blob} loaded={loaded} initial={initial} editable={editable} session={session} onReload={onReload} room={room} />;
}


interface Active {
  /** Index into the visible rows. */
  vr: number;
  c: number;
}

function Workspace({ file, blob, loaded, initial, editable, session, onReload, room }: { file: FileRecord; blob: Blob; loaded: LoadedBook; initial: BookModel; editable: boolean; session: Session<BookModel>; onReload: () => void; room: LiveProvider | null }) {
  const { guest } = useAccount();
  const { prefs, setPrefs, navigate } = useShell();
  const [book, setBook] = useState(initial);
  const [past, setPast] = useState<BookModel[]>([]);
  const [future, setFuture] = useState<BookModel[]>([]);
  const [left] = useState(() => readLeft(file.id));
  const [sheetIndex, setSheetIndex] = useState(() => Math.min(left.sheet ?? 0, initial.sheets.length - 1));
  const [view, setView] = useState<"grid" | "dashboard">("grid");
  const [active, setActive] = useState<Active>({ vr: left.row ?? 0, c: left.col ?? 0 });
  /** The other corner of a selected block; null when one cell is selected. */
  const [anchor, setAnchor] = useState<Active | null>(null);
  const dragging = useRef(false);
  /** Dragging across row numbers or column letters selects whole rows or columns. */
  const lineDrag = useRef<{ axis: "row" | "col"; from: number } | null>(null);
  const [lineMenu, setLineMenu] = useState<{ x: number; y: number; axis: "row" | "col" } | null>(null);
  const [charting, setCharting] = useState(false);
  const [macros, setMacros] = useState(false);
  // On a phone the grid gets the room until the tools are asked for.
  const [tools, setTools] = useState(() => (window.innerWidth < 768 ? false : prefs.sheetTools));
  const [splitting, setSplitting] = useState(false);
  const [editing, setEditingState] = useState<string | null>(null);
  // Mirrors `editing` synchronously so a blur right after a commit can't commit twice.
  const editingRef = useRef<string | null>(null);
  const setEditing = (v: string | null) => {
    editingRef.current = v;
    setEditingState(v);
  };
  /** Where typing goes: the cell itself or the formula bar above the grid. */
  const [editIn, setEditIn] = useState<"cell" | "bar">("cell");
  const startEdit = (v: string, where: "cell" | "bar" = "cell") => {
    setEditIn(where);
    setEditing(v);
  };
  const bar = useRef<HTMLInputElement>(null);
  const phone = usePhone();
  const [cellMenu, setCellMenu] = useState<{ x: number; y: number } | null>(null);
  const [sheetMenu, setSheetMenu] = useState<{ x: number; y: number; index: number } | null>(null);
  const [noteFor, setNoteFor] = useState<{ r: number; c: number; text: string } | null>(null);
  const [renaming, setRenaming] = useState<{ index: number; name: string } | null>(null);
  const [header, setHeader] = useState(true);
  const [filter, setFilter] = useState("");
  const [find, setFind] = useState("");
  const [finding, setFinding] = useState(false);
  const [findOpts, setFindOpts] = useState<FindOptions>(NO_OPTIONS);
  const [findAt, setFindAt] = useState(0);
  const [replaceWith, setReplaceWith] = useState("");
  /** The fill handle's drag: where the pointer is, while dragging. */
  const [fillTo, setFillTo] = useState<{ vr: number; c: number } | null>(null);
  const fillRef = useRef<{ vr: number; c: number } | null>(null);
  const filling = useRef(false);
  const [widths, setWidths] = useState<Record<string, number>>(() => startWidths(initial, loaded.base));
  /** Row heights you dragged, as in Excel and Google Sheets (this session; saved files keep automatic heights). */
  const [tall, setTall] = useState<Record<string, number>>({});
  /** Paint format: the style being copied, until the next selection takes it. */
  const [painter, setPainter] = useState<{ st: CellStyle | undefined } | null>(null);
  const painterDone = useRef<(() => void) | null>(null);
  const [dialog, setDialog] = useState<"rules" | "validation" | "pivot" | null>(null);
  const [pick, setPick] = useState<{ x: number; y: number; r: number; c: number; options: string[] } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const findHost = useRef<HTMLDivElement>(null);
  useFindShortcut(findHost, () => setFinding(true));
  const toast = useToast();
  const { createFile, snapshot, getBytes } = useLibrary();
  const router = useRouter();

  // Live: other people's edits arrive as changed cells; this copy follows them and saves.
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  });
  useEffect(() => {
    if (!room) return;
    let frame = 0;
    const onTx = (tr: { origin: unknown; changed: Map<unknown, unknown> }) => {
      if (tr.origin === LOCAL || tr.changed.size === 0) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = bookFromDoc(room.doc);
        if (!next) return;
        setBook(next);
        sessionRef.current.change(next);
      });
    };
    room.doc.on("afterTransaction", onTx);
    return () => {
      cancelAnimationFrame(frame);
      room.doc.off("afterTransaction", onTx);
    };
  }, [room]);

  const sheet = book.sheets[sheetIndex] ?? book.sheets[0]!;
  const rows = sheet.rows;
  const deferredFilter = useDeferredValue(filter.trim().toLowerCase());
  const visible = useMemo(() => {
    const all = rows.map((_, i) => i);
    if (!deferredFilter) return all;
    return all.filter((i) => (header && i === 0) || (rows[i] ?? []).some((cell) => display(cell).toLowerCase().includes(deferredFilter)));
  }, [rows, deferredFilter, header]);
  const filtering = deferredFilter !== "";
  const rowCount = visible.length + (editable && !filtering ? EXTRA_ROWS : 0);
  const cols = Math.max(1, columnCount(rows)) + (editable ? EXTRA_COLS : 0);
  const rowAt = (vr: number) => (vr < visible.length ? visible[vr]! : rows.length + (vr - visible.length));
  const width = (c: number) => widths[`${sheetIndex}:${c}`] ?? COL_W;
  const cfAt = useMemo(() => {
    const other = (name: string) => book.sheets.find((x) => x.name.toLowerCase() === name.toLowerCase())?.rows;
    return conditional(sheet.cf, rows, (r, c, name) => ((name ? other(name) : rows)?.[r]?.[c]?.v ?? null) as Scalar);
  }, [sheet.cf, rows, book.sheets]);
  const optionsOf = useMemo(() => {
    const cache = new Map<string, string[]>();
    return (rule: Validation) => {
      let o = cache.get(rule.id);
      if (!o) cache.set(rule.id, (o = listOptions(rule, rows, (name) => book.sheets.find((x) => x.name.toLowerCase() === name.toLowerCase())?.rows)));
      return o;
    };
  }, [rows, book.sheets]);
  const heights = useMemo(() => rows.map((row, r) => tall[`${sheetIndex}:${r}`] ?? rowHeight(row, (c) => widths[`${sheetIndex}:${c}`] ?? COL_W, ROW_H)), [rows, widths, sheetIndex, tall]);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual manages its own memoisation
  const rv = useVirtualizer({ count: rowCount, getScrollElement: () => scroller.current, estimateSize: (vr) => heights[rowAt(vr)] ?? ROW_H, overscan: 12 });
  const cv = useVirtualizer({ horizontal: true, count: cols, getScrollElement: () => scroller.current, estimateSize: width, overscan: 4 });
  // The charts on this sheet: the file's own, and those made here since it was opened.
  const [chartsHidden, setChartsHidden] = useState(false);
  const [ownCharts, setOwnCharts] = useState<FileChart[]>([]);
  useEffect(() => {
    if (initial.source !== "xlsx") return;
    let gone = false;
    void blob.arrayBuffer().then((b) => !gone && setOwnCharts(fileCharts(new Uint8Array(b))));
    return () => {
      gone = true;
    };
  }, [blob, initial.source]);
  const drawn = useMemo(() => [...ownCharts.filter((x) => x.sheet.toLowerCase() === (sheet.origin ?? sheet.name).toLowerCase()), ...(sheet.charts ?? []).map((x, i) => madeChart(sheet.name, x, i))], [ownCharts, sheet]);
  const leftOf = (c: number) => Array.from({ length: c }, (_, i) => width(i)).reduce((a, b) => a + b, 0);
  const topOf = (r: number) => Array.from({ length: r }, (_, i) => heights[i] ?? ROW_H).reduce((a, b) => a + b, 0);
  // Back to the sheet and cell it was left at, and remembered as they change.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (active.vr >= rowCount || active.c >= cols) setActive({ vr: 0, c: 0 }); // the file got smaller since
    else if (active.vr || active.c) {
      rv.scrollToIndex(active.vr, { align: "center" });
      cv.scrollToIndex(active.c, { align: "auto" });
    }
  }, [active, rowCount, cols, rv, cv]);
  // An answer or a card pointed at a cell here: go to it.
  useSpot(file.id, true, (s) => {
    const at = s.cell ? cellAt(s.cell) : null;
    if (!at) return false;
    const i = s.sheet ? book.sheets.findIndex((x) => x.name.toLowerCase() === s.sheet!.toLowerCase()) : sheetIndex;
    if (i >= 0) setSheetIndex(i);
    setView("grid");
    setFilter("");
    setEditing(null);
    setActive({ vr: at.r, c: at.c });
    setAnchor(at.r2 !== at.r || at.c2 !== at.c ? { vr: at.r2, c: at.c2 } : null);
    window.setTimeout(() => {
      rv.scrollToIndex(at.r, { align: "center" });
      cv.scrollToIndex(at.c, { align: "center" });
    }, 60);
    return true;
  });
  const saver = useRef<ReturnType<typeof leftSaver> | null>(null);
  useEffect(() => {
    const s = (saver.current = leftSaver(file.id));
    return () => s.stop();
  }, [file.id]);
  useEffect(() => saver.current?.note({ sheet: sheetIndex, row: active.vr, col: active.c }), [sheetIndex, active]);
  useEffect(() => cv.measure(), [widths, cv]);
  useEffect(() => rv.measure(), [heights, visible, rv]);

  const structural = editable && sheet.merges === 0;
  const lockReason = sheet.merges ? "Off because this sheet has merged cells" : undefined;
  // A sheet that's saved back into its own Excel file moves its merged cells along with the rows and columns.
  const lined = structural || (editable && !!sheet.src);

  const isBook = book.source !== "csv" && book.source !== "tsv";

  /** Applies a change to the whole book as one undo step. */
  const commitBook = (nextBook: BookModel) => {
    setPast((p) => [...p.slice(-HISTORY + 1), book]);
    setFuture([]);
    setBook(nextBook);
    session.change(nextBook);
    if (room?.canEdit) pushBook(room.doc, book, nextBook);
  };

  /** Applies a change to the current sheet as one undo step; workbook formulas are recalculated. */
  /** Rows and columns can't move under a pivot table: Excel would call the file damaged. */
  const held = () => {
    const what = sheet.src ? loaded.fidelity.fixed?.[sheet.origin ?? sheet.name] : undefined;
    if (what) toast.show({ message: `“${sheet.name}” has ${what}, so rows and columns can't be added or removed on it here. Its cells can be edited.`, tone: "danger" });
    return !!what;
  };
  const commitRows = (next: Row[], extra?: Partial<SheetModel>, moves?: { axis: "row" | "col"; at: number; count: number }[]) => {
    if (moves?.length && held()) return;
    let nextBook: BookModel = { ...book, sheets: book.sheets.map((s, i) => (i === sheetIndex ? { ...s, rows: next, ...extra, ...(moves?.length && s.src ? { moved: [...(s.moved ?? []), ...moves] } : {}) } : s)) };
    // References written with this sheet's name, here or on other sheets, follow inserted and deleted lines.
    if (isBook && moves?.length) nextBook = shiftSheetRefs(nextBook, sheetIndex, moves);
    commitBook(isBook ? recalcBook(nextBook, sheetIndex) : nextBook);
  };
  const commitSheet = (patch: Partial<SheetModel>) => commitBook({ ...book, sheets: book.sheets.map((s, i) => (i === sheetIndex ? { ...s, ...patch } : s)) });

  /** Inserting or deleting rows and columns moves conditional formatting and drop-down ranges too. */
  const shiftRules = (axis: "row" | "col", at: number, count: number): Partial<SheetModel> => ({
    ...(sheet.cf ? { cf: sheet.cf.map((r) => ({ ...r, ranges: shiftRects(r.ranges, axis, at, count) })).filter((r) => r.ranges.length) } : {}),
    ...(sheet.dv ? { dv: sheet.dv.map((r) => ({ ...r, ranges: shiftRects(r.ranges, axis, at, count) })).filter((r) => r.ranges.length) } : {}),
  });
  const insRow = (at: number) => commitRows(insertRow(rows, at), shiftRules("row", at, 1), [{ axis: "row", at, count: 1 }]);
  const delRow = (at: number) => commitRows(deleteRow(rows, at), shiftRules("row", at, -1), [{ axis: "row", at, count: -1 }]);
  const insCol = (at: number) => commitRows(insertColumn(rows, at), shiftRules("col", at, 1), [{ axis: "col", at, count: 1 }]);
  const delCol = (at: number) => commitRows(deleteColumn(rows, at), shiftRules("col", at, -1), [{ axis: "col", at, count: -1 }]);
  /** Inserts n rows or columns at one place, as one undo step. */
  const insertLines = (axis: "row" | "col", at: number, n: number) => {
    let next = rows;
    for (let i = 0; i < n; i++) next = axis === "row" ? insertRow(next, at) : insertColumn(next, at);
    commitRows(next, shiftRules(axis, at, n), [{ axis, at, count: n }]);
  };
  /** Deletes several rows or columns (sheet indexes) as one undo step, from the far end so indexes stay put. */
  const deleteLines = (axis: "row" | "col", list: number[]) => {
    const limit = axis === "row" ? rows.length : columnCount(rows);
    const desc = [...new Set(list)].filter((i) => i < limit).sort((a, b) => b - a);
    if (!desc.length) return;
    let next = rows;
    let cf = sheet.cf;
    let dv = sheet.dv;
    for (const at of desc) {
      next = axis === "row" ? deleteRow(next, at) : deleteColumn(next, at);
      cf = cf?.map((r) => ({ ...r, ranges: shiftRects(r.ranges, axis, at, -1) })).filter((r) => r.ranges.length);
      dv = dv?.map((r) => ({ ...r, ranges: shiftRects(r.ranges, axis, at, -1) })).filter((r) => r.ranges.length);
    }
    commitRows(
      next,
      { ...(cf ? { cf } : {}), ...(dv ? { dv } : {}) },
      desc.map((at) => ({ axis, at, count: -1 })),
    );
    setAnchor(null);
    setActive((a) => ({ vr: Math.min(a.vr, Math.max(0, rowCount - 1)), c: Math.min(a.c, Math.max(0, cols - 1)) }));
  };

  const addSheet = () => {
    const names = book.sheets.map((s) => s.name);
    let n = book.sheets.length + 1;
    while (names.some((x) => x.toLowerCase() === `sheet${n}`)) n++;
    commitBook({ ...book, sheets: [...book.sheets, { name: `Sheet${n}`, rows: [], merges: 0 }] });
    setSheetIndex(book.sheets.length);
    setActive({ vr: 0, c: 0 });
  };

  const renameSheet = (index: number, name: string) => {
    const old = book.sheets[index]!;
    const n = name.trim();
    if (n === old.name) return;
    const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const quoted = (x: string) => (/^[A-Za-z_][\w.]*$/.test(x) ? x : `'${x.replace(/'/g, "''")}'`);
    const find = new RegExp(`(^|[^\\w.'])(${esc(old.name)}|'${esc(old.name.replace(/'/g, "''"))}')!`, "gi");
    // Formulas on any sheet that point at this one follow the new name, as in Excel.
    const sheets = book.sheets.map((s, i) => {
      const rows2 = s.rows.map((row) => (row.some((c) => c?.f) ? row.map((c) => (c?.f ? { ...c, f: c.f.replace(find, (_m, pre: string) => `${pre}${quoted(n)}!`) } : c)) : row));
      return i === index ? { ...s, rows: rows2, name: n, origin: s.origin ?? old.name } : { ...s, rows: rows2 };
    });
    commitBook({ ...book, sheets });
  };

  const deleteSheet = (index: number) => {
    if (book.sheets.length < 2) return;
    const name = book.sheets[index]!.name;
    // Formulas that read the deleted sheet now show #REF!.
    commitBook(recalcBook({ ...book, sheets: book.sheets.filter((_, i) => i !== index) }, 0));
    setSheetIndex((i) => Math.max(0, i >= index ? i - 1 : i));
    setActive({ vr: 0, c: 0 });
    toast.show({ message: `Deleted sheet “${name}”.`, action: { label: "Undo", onClick: () => travel("undo") } });
  };

  /** Sheet order, as dragging tabs does in Excel. Formulas name sheets, so they still point at the same data. */
  const moveSheet = (index: number, dir: -1 | 1) => {
    const to = index + dir;
    if (to < 0 || to >= book.sheets.length) return;
    const sheets = [...book.sheets];
    [sheets[index], sheets[to]] = [sheets[to]!, sheets[index]!];
    commitBook({ ...book, sheets });
    setSheetIndex(to);
  };

  const duplicateSheet = (index: number) => {
    const src = book.sheets[index]!;
    const names = book.sheets.map((s) => s.name);
    let n = 2;
    const stem = src.name.slice(0, 25);
    while (names.some((x) => x.toLowerCase() === `${stem} (${n})`.toLowerCase())) n++;
    const { origin: _origin, src: _src, moved: _moved, ...rest } = src;
    void [_origin, _src, _moved];
    const copy = { ...rest, name: `${stem} (${n})` };
    commitBook({ ...book, sheets: [...book.sheets.slice(0, index + 1), copy, ...book.sheets.slice(index + 1)] });
    setSheetIndex(index + 1);
  };

  /** Σ: sums the run of numbers above the cell (or to its left) and opens the formula to confirm. */
  const autoSum = () => {
    const r = rowAt(active.vr);
    const c = active.c;
    const num = (rr: number, cc: number) => typeof rows[rr]?.[cc]?.v === "number";
    let top = r;
    while (top > 0 && num(top - 1, c)) top--;
    if (top < r) return startEdit(`=SUM(${columnName(c)}${top + 1}:${columnName(c)}${r})`);
    let left = c;
    while (left > 0 && num(r, left - 1)) left--;
    if (left < c) return startEdit(`=SUM(${columnName(left)}${r + 1}:${columnName(c - 1)}${r + 1})`);
    startEdit("=SUM()");
  };

  const insertFunction = (fn: string) => {
    const current = editingRef.current ?? "";
    const base = current.startsWith("=") ? current : "=";
    startEdit(`${base}${fn}(`, "bar");
    requestAnimationFrame(() => {
      const el = bar.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const saveNote = (r: number, c: number, text: string) => {
    commitRows(setCell(rows, r, c, withNote(rows[r]?.[c] ?? null, text)));
  };

  const travel = (dir: "undo" | "redo") => {
    const from = dir === "undo" ? past : future;
    const target = from.at(-1);
    if (!target) return;
    if (dir === "undo") {
      setPast(from.slice(0, -1));
      setFuture((f) => [...f, book]);
    } else {
      setFuture(from.slice(0, -1));
      setPast((p) => [...p, book]);
    }
    setBook(target);
    session.change(target);
    if (room?.canEdit) pushBook(room.doc, book, target);
  };

  const move = (vr: number, c: number, extend = false) => {
    const next = { vr: Math.max(0, Math.min(rowCount - 1, vr)), c: Math.max(0, Math.min(cols - 1, c)) };
    if (extend) setAnchor((a) => a ?? active);
    else setAnchor(null);
    setActive(next);
    rv.scrollToIndex(next.vr, { align: "auto" });
    cv.scrollToIndex(next.c, { align: "auto" });
  };

  const commitEdit = (text: string, then?: [number, number]) => {
    if (editingRef.current === null) return;
    editingRef.current = null;
    const r = rowAt(active.vr);
    const prev = rows[r]?.[active.c] ?? null;
    if (text !== editText(prev)) {
      const next = parseInput(text, prev, book.source);
      const rule = validationAt(sheet.dv, r, active.c);
      if (rule?.strict && next && !next.f && !isValid(rule, next.v, optionsOf(rule))) {
        toast.show({ message: `${columnName(active.c)}${r + 1} only accepts: ${describeValidation(rule).replace(/^One of: /, "")}.`, tone: "danger" });
        setEditing(null);
        scroller.current?.focus();
        return;
      }
      commitRows(setCell(rows, r, active.c, next));
    }
    setEditing(null);
    if (then) move(active.vr + then[0], active.c + then[1]);
    // On a phone, leaving the typing box would drop the keyboard between one cell and the next.
    if (!(phone && then && document.activeElement === bar.current)) scroller.current?.focus();
  };

  /** Every cell whose shown text matches, in reading order (rows, then columns). */
  const hitsFor = (q: string, o: FindOptions) => {
    const re = findPattern(q, o);
    const out: { vr: number; c: number }[] = [];
    if (!re) return out;
    for (let vr = 0; vr < visible.length && out.length < 5000; vr++)
      for (let c = 0; c < cols; c++) {
        re.lastIndex = 0;
        if (re.test(display(rows[visible[vr]!]?.[c] ?? null))) out.push({ vr, c });
      }
    return out;
  };
  const hits = finding ? hitsFor(find, findOpts) : [];
  const findGo = (dir: 1 | -1) => {
    if (!hits.length) return;
    const here = active.vr * cols + active.c;
    const onHit = hits.findIndex((h) => h.vr * cols + h.c === here);
    let i = onHit >= 0 ? onHit + dir : dir === 1 ? hits.findIndex((h) => h.vr * cols + h.c > here) : hits.findLastIndex((h) => h.vr * cols + h.c < here);
    if (i < 0 || i >= hits.length) i = dir === 1 ? 0 : hits.length - 1;
    setFindAt(i);
    move(hits[i]!.vr, hits[i]!.c);
  };
  const findQuery = (q: string, o: FindOptions) => {
    setFind(q);
    setFindOpts(o);
    setFindAt(0);
    const first = hitsFor(q, o)[0];
    if (first) move(first.vr, first.c);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing !== null) return;
    if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      openPick(active.vr, active.c);
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const page = Math.max(1, Math.floor((scroller.current?.clientHeight ?? 300) / ROW_H) - 2);
    const ext = e.shiftKey;
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(active.vr + 1, active.c, ext),
      ArrowUp: () => move(active.vr - 1, active.c, ext),
      ArrowRight: () => move(active.vr, active.c + 1, ext),
      ArrowLeft: () => move(active.vr, active.c - 1, ext),
      Tab: () => move(active.vr, active.c + (e.shiftKey ? -1 : 1)),
      PageDown: () => move(active.vr + page, active.c),
      PageUp: () => move(active.vr - page, active.c),
      Home: () => (mod ? move(0, 0) : move(active.vr, 0)),
      End: () => (mod ? move(visible.length - 1, columnCount(rows) - 1) : move(active.vr, Math.max(0, (rows[rowAt(active.vr)]?.length ?? 1) - 1))),
    };
    if (e.key === "Tab" && ((e.shiftKey && active.c === 0) || (!e.shiftKey && active.c === cols - 1))) return; // let focus leave the grid
    if (keys[e.key] && !(mod && e.key.startsWith("Arrow"))) {
      e.preventDefault();
      keys[e.key]!();
      return;
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setAnchor({ vr: 0, c: 0 });
      setActive({ vr: Math.max(0, visible.length - 1), c: Math.max(0, columnCount(rows) - 1) });
      return;
    }
    if (e.key === "Escape" && painter) return setPainter(null);
    if (e.key === "Escape" && anchor) return setAnchor(null);
    if (!editable) return;
    if (formatKey(e)) return;
    if (mod && (e.key.toLowerCase() === "d" || e.key.toLowerCase() === "r")) {
      e.preventDefault();
      fill(e.key.toLowerCase() === "d" ? "down" : "right");
    } else if (mod && (e.key === ";" || e.key === ":")) {
      e.preventDefault();
      stamp(e.key === ":" || e.shiftKey ? "time" : "date");
    } else if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      travel(e.shiftKey ? "redo" : "undo");
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      travel("redo");
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      startEdit(editText(rows[rowAt(active.vr)]?.[active.c] ?? null));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const r = rowAt(active.vr);
      if (multi) commitRows(clearBlock(rows, block()));
      else if (rows[r]?.[active.c]) commitRows(setCell(rows, r, active.c, parseInput("", rows[r]![active.c]!, book.source)));
    } else if (e.key === " " && validationAt(sheet.dv, rowAt(active.vr), active.c)?.kind === "checkbox") {
      e.preventDefault();
      toggleBox(rowAt(active.vr), active.c);
    } else if (e.key.length === 1 && !mod && !e.altKey) {
      e.preventDefault();
      startEdit(e.key);
    }
  };

  const onCopy = (e: ClipboardEvent) => {
    if (editing !== null) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", multi ? blockText(rows, block()) : display(rows[rowAt(active.vr)]?.[active.c] ?? null));
  };

  const onPaste = (e: ClipboardEvent) => {
    if (editing !== null || !editable) return;
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\r?\n$/, "");
    if (!text) return;
    let next = rows;
    text.split(/\r?\n/).forEach((line, i) => {
      line.split("\t").forEach((v, j) => {
        const r = rowAt(active.vr + i);
        next = setCell(next, r, active.c + j, parseInput(v, next[r]?.[active.c + j] ?? null, book.source));
      });
    });
    commitRows(next);
  };

  const sort = (dir: 1 | -1) => {
    commitRows(sortRows(rows, active.c, dir, header));
    toast.show({ message: `Sorted by column ${columnName(active.c)}, ${dir === 1 ? "A to Z" : "Z to A"}.`, action: { label: "Undo", onClick: () => travel("undo") } });
  };

  const exportAs = (kind: "csv" | "xlsx") => {
    const { base } = splitName(file.name);
    if (kind === "csv") {
      const one: BookModel = { source: "csv", sheets: [sheet], delimiter: "," };
      downloadBlob(`${base}${book.sheets.length > 1 ? ` - ${sheet.name}` : ""}.csv`, new Blob([writeBook(one, null)], { type: "text/csv" }));
    } else {
      const made = writeBook({ ...book, source: "xlsx" }, loaded.base, "xlsx");
      // An .xlsx can't hold macros, so they're left out of it.
      downloadBlob(`${base}.xlsx`, new Blob([/\.xlsm$/i.test(file.name) ? macroBook(made, false) : made], { type: mimeFor.xlsx }));
    }
  };

  const fetchOriginal = async () => {
    // A file opened from a share link isn't in the library: the bytes it was opened with are the original.
    const b = (await getBytes(file).catch(() => null)) ?? blob;
    if (!b) throw new Error("The original's contents are missing.");
    return b;
  };

  const editCopy = async () => {
    try {
      const { base } = splitName(file.name);
      const ext = book.source === "xls" ? "xlsx" : book.source;
      const bytes = book.source === "xls" ? writeBook({ ...book, source: "xlsx" }, loaded.base, "xlsx") : new Uint8Array(await (await fetchOriginal()).arrayBuffer());
      const name = uniqueName(`${base} (edited).${/\.xlsm$/i.test(file.name) ? "xlsm" : ext}`, takenNames(snapshot, file.folderId));
      const copy = await createFile(name, file.folderId, new Blob([bytes], { type: mimeFor[ext] }));
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };
  const sel = anchor
    ? { vr1: Math.min(anchor.vr, active.vr), vr2: Math.max(anchor.vr, active.vr), c1: Math.min(anchor.c, active.c), c2: Math.max(anchor.c, active.c) }
    : { vr1: active.vr, vr2: active.vr, c1: active.c, c2: active.c };
  const multi = sel.vr1 !== sel.vr2 || sel.c1 !== sel.c2;
  const inSel = (vr: number, c: number) => multi && vr >= sel.vr1 && vr <= sel.vr2 && c >= sel.c1 && c <= sel.c2;
  /** The selection in sheet rows, clipped to rows that exist (a filter can hide some). */
  const block = (): Block => ({ rows: Array.from({ length: sel.vr2 - sel.vr1 + 1 }, (_, i) => rowAt(sel.vr1 + i)), c1: sel.c1, c2: sel.c2 });
  const stats = multi ? blockStats(rows, block()) : null;
  const selLabel = multi ? `${columnName(sel.c1)}${rowAt(sel.vr1) + 1}:${columnName(sel.c2)}${rowAt(sel.vr2) + 1}` : null;
  const lastRow = Math.max(0, visible.length - 1);
  const lastCol = Math.max(0, columnCount(rows) - 1);
  /** Whole columns or rows are selected (from a column letter or row number, or select all). */
  const colsPicked = sel.vr1 === 0 && sel.vr2 >= lastRow && (multi || lastRow === 0);
  const rowsPicked = sel.c1 === 0 && sel.c2 >= lastCol && (multi || lastCol === 0);
  const leaveEdit = () => {
    if (editingRef.current !== null) commitEdit(editingRef.current);
  };
  /** Columns from..to, top to bottom of the data; the active cell is the top of the first one. */
  const selectCols = (from: number, to: number) => {
    leaveEdit();
    setActive({ vr: 0, c: from });
    setAnchor({ vr: lastRow, c: to });
  };
  const selectRows = (from: number, to: number) => {
    leaveEdit();
    setActive({ vr: from, c: 0 });
    setAnchor({ vr: to, c: lastCol });
  };
  const selectAll = () => {
    leaveEdit();
    setActive({ vr: 0, c: 0 });
    setAnchor({ vr: lastRow, c: lastCol });
    scroller.current?.focus();
  };
  const startLineDrag = (axis: "row" | "col", at: number, e: MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    scroller.current?.focus();
    const from = e.shiftKey ? (axis === "col" ? active.c : active.vr) : at;
    if (axis === "col") selectCols(from, at);
    else selectRows(from, at);
    lineDrag.current = { axis, from };
    const stop = () => {
      lineDrag.current = null;
      window.removeEventListener("mouseup", stop);
    };
    window.addEventListener("mouseup", stop);
  };
  const dragLine = (axis: "row" | "col", at: number) => {
    const d = lineDrag.current;
    if (!d || d.axis !== axis) return;
    if (axis === "col") selectCols(d.from, at);
    else selectRows(d.from, at);
  };
  const openLineMenu = (axis: "row" | "col", at: number, e: MouseEvent) => {
    e.preventDefault();
    const inside = axis === "col" ? colsPicked && at >= sel.c1 && at <= sel.c2 : rowsPicked && at >= sel.vr1 && at <= sel.vr2;
    if (!inside) {
      if (axis === "col") selectCols(at, at);
      else selectRows(at, at);
    }
    setLineMenu({ x: e.clientX, y: e.clientY, axis });
  };
  /** Sets column widths to fit their longest value (Excel's double-click on the column edge). */
  const fitWidth = (cs: number[]) => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    const family = scroller.current ? getComputedStyle(scroller.current).fontFamily : "sans-serif";
    const next: Record<string, number> = {};
    for (const c of cs) {
      let max = 0;
      const n = Math.min(rows.length, 5000);
      for (let r = 0; r < n; r++) {
        const cell = rows[r]?.[c];
        if (!cell) continue;
        ctx.font = `${cell.st?.b || (header && r === 0) ? 600 : 400} ${cell.st?.sz ? Math.round(cell.st.sz * 1.1) : 12}px ${family}`;
        max = Math.max(max, ctx.measureText(display(cell)).width + (validationAt(sheet.dv, r, c)?.kind === "list" ? 22 : 0));
      }
      next[`${sheetIndex}:${c}`] = Math.max(40, Math.min(600, Math.ceil(max) + 18));
    }
    setWidths((w) => ({ ...w, ...next }));
  };
  /** Where the fill would go: further down or further right, whichever the pointer has moved more. */
  const fillPlan = (to: { vr: number; c: number } | null) => {
    if (!to) return null;
    const dv = to.vr - sel.vr2;
    const dc = to.c - sel.c2;
    if (dv <= 0 && dc <= 0) return null;
    return dv >= dc ? { dir: "down" as const, n: dv } : { dir: "right" as const, n: dc };
  };
  const startFill = (e: MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    leaveEdit();
    filling.current = true;
    fillRef.current = null;
    const stop = () => {
      window.removeEventListener("mouseup", stop);
      filling.current = false;
      const plan = fillPlan(fillRef.current);
      setFillTo(null);
      if (!plan) return;
      commitRows(fillSeries(rows, block(), plan.dir, plan.n));
      setAnchor({ vr: sel.vr1, c: sel.c1 });
      setActive(plan.dir === "down" ? { vr: sel.vr2 + plan.n, c: sel.c2 } : { vr: sel.vr2, c: sel.c2 + plan.n });
    };
    window.addEventListener("mouseup", stop);
  };
  const endOf = (m: { end: number } | undefined) => m?.end ?? 0;
  const startOf = (m: { start: number } | undefined) => m?.start ?? 0;
  const fillGuide = (() => {
    const plan = fillPlan(fillTo);
    if (!plan) return null;
    const top = plan.dir === "down" ? endOf(rv.measurementsCache[sel.vr2]) : startOf(rv.measurementsCache[sel.vr1]);
    const bottom = endOf(rv.measurementsCache[plan.dir === "down" ? Math.min(rowCount - 1, sel.vr2 + plan.n) : sel.vr2]);
    const left = plan.dir === "right" ? endOf(cv.measurementsCache[sel.c2]) : startOf(cv.measurementsCache[sel.c1]);
    const right = endOf(cv.measurementsCache[plan.dir === "right" ? Math.min(cols - 1, sel.c2 + plan.n) : sel.c2]);
    return { top: HEAD_H + top, left: NUM_W + left, width: right - left, height: bottom - top };
  })();

  const replaceIn = (cell: Cell | null, q: string) => {
    if (!cell || cell.f) return null;
    const text = editText(cell);
    const re = findPattern(q, findOpts);
    if (!re || !re.test(text)) return null;
    re.lastIndex = 0;
    return parseInput(text.replace(re, () => replaceWith), cell, book.source);
  };
  /** Replaces the match in the current cell, then moves to the next match. */
  const replaceOne = () => {
    const q = find.trim();
    if (!q) return;
    const r = rowAt(active.vr);
    const next = replaceIn(rows[r]?.[active.c] ?? null, q);
    if (next) commitRows(setCell(rows, r, active.c, next));
    findGo(1);
  };
  const replaceAll = () => {
    const q = find.trim();
    if (!q) return;
    let next = rows;
    let count = 0;
    let formulas = 0;
    const re = findPattern(q, findOpts);
    for (const r of visible)
      (rows[r] ?? []).forEach((cell, c) => {
        if (!cell || !re) return;
        re.lastIndex = 0;
        if (!re.test(editText(cell))) return;
        if (cell.f) return void formulas++;
        const made = replaceIn(cell, q);
        if (made) {
          next = setCell(next, r, c, made);
          count++;
        }
      });
    if (count) commitRows(next);
    toast.show({
      message: `${count ? `Replaced in ${count} ${count === 1 ? "cell" : "cells"}.` : "No matches to replace."}${formulas ? ` ${formulas} ${formulas === 1 ? "formula was" : "formulas were"} left as they are.` : ""}`,
      ...(count ? { action: { label: "Undo", onClick: () => travel("undo") } } : {}),
    });
  };

  const lineMenuContent = (() => {
    if (!lineMenu) return null;
    const axis = lineMenu.axis;
    const isCol = axis === "col";
    const list = isCol ? Array.from({ length: sel.c2 - sel.c1 + 1 }, (_, i) => sel.c1 + i) : block().rows;
    const n = list.length;
    const lo = Math.min(...list);
    const hi = Math.max(...list);
    const name = isCol ? (n === 1 ? `column ${columnName(lo)}` : `columns ${columnName(lo)}–${columnName(hi)}`) : n === 1 ? `row ${lo + 1}` : `rows ${lo + 1}–${hi + 1}`;
    const unit = isCol ? (n === 1 ? "column" : `${n} columns`) : n === 1 ? "row" : `${n} rows`;
    return (
      <MenuContent label={isCol ? "Columns" : "Rows"}>
        <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={() => void navigator.clipboard.writeText(blockText(rows, block())).catch(() => toast.show({ message: "Couldn't copy. Use Ctrl+C (⌘C on a Mac) instead.", tone: "danger" }))}>
          Copy {name}
        </MenuItem>
        {editable ? (
          <>
            <MenuSeparator />
            <MenuItem disabled={!lined} onSelect={() => insertLines(axis, lo, n)}>
              Insert {unit} {isCol ? "left" : "above"}
            </MenuItem>
            <MenuItem disabled={!lined} onSelect={() => insertLines(axis, hi + 1, n)}>
              Insert {unit} {isCol ? "right" : "below"}
            </MenuItem>
            <MenuItem danger disabled={!lined} onSelect={() => deleteLines(axis, list)}>
              Delete {name}
            </MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => commitRows(clearBlock(rows, block()))}>Clear contents</MenuItem>
          </>
        ) : null}
        {isCol ? <MenuItem onSelect={() => fitWidth(list)}>Fit width to contents</MenuItem> : null}
        {editable && lockReason && !lined ? <p className="px-2 py-1 text-2xs text-ink-3">Insert and delete are {lockReason.toLowerCase()}.</p> : null}
      </MenuContent>
    );
  })();
  const fill = (dir: "down" | "right") => {
    if (!multi) return toast.show({ message: dir === "down" ? "Select the cell to copy and the cells below it, then fill down." : "Select the cell to copy and the cells to its right, then fill right." });
    commitRows(dir === "down" ? fillDown(rows, block()) : fillRight(rows, block()));
  };
  /** Ctrl+; puts today's date in the active cell, Ctrl+Shift+; the time, as in Excel. */
  const stamp = (kind: "date" | "time") => {
    const now = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    const text = kind === "time" ? `${two(now.getHours())}:${two(now.getMinutes())}` : `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const r = rowAt(active.vr);
    commitRows(setCell(rows, r, active.c, parseInput(text, rows[r]?.[active.c] ?? null, book.source)));
  };
  const setFormat = (z: string | null) => commitRows(formatBlock(rows, block(), z));
  const decimals = (by: 1 | -1) => commitRows(formatBlock(rows, block(), bumpDecimals(rows[rowAt(sel.vr1)]?.[sel.c1]?.z, by)));
  const dedupe = () => {
    const { rows: next, removed } = removeDuplicates(rows, multi ? sel.c1 : 0, multi ? sel.c2 : Math.max(0, columnCount(rows) - 1), header);
    if (!removed) return toast.show({ message: "No duplicate rows found." });
    commitRows(next);
    toast.show({ message: `Removed ${removed} duplicate row${removed === 1 ? "" : "s"}.`, action: { label: "Undo", onClick: () => travel("undo") } });
  };
  const trim = () => {
    const b = multi ? block() : { rows: rows.map((_, i) => i), c1: 0, c2: Math.max(0, columnCount(rows) - 1) };
    const { rows: next, changed } = trimBlock(rows, b);
    if (!changed) return toast.show({ message: "No extra spaces found." });
    commitRows(next);
    toast.show({ message: `Trimmed ${changed} cell${changed === 1 ? "" : "s"}.` });
  };
  const splitCol = (sep: string) => {
    const { rows: next, width } = splitToColumns(rows, active.c, sep, header);
    if (width === 1) return toast.show({ message: `Nothing in column ${columnName(active.c)} has that separator.` });
    commitRows(next);
    toast.show({ message: `Split column ${columnName(active.c)} into ${width} columns.`, action: { label: "Undo", onClick: () => travel("undo") } });
  };
  const chart = charting ? chartData(rows, block()) : null;
  const activeRow = rowAt(active.vr);
  const activeCell = rows[activeRow]?.[active.c] ?? null;
  const address = `${columnName(active.c)}${activeRow + 1}`;
  const workbook = isBook;
  const activeNote = noteText(activeCell);
  const activeLink = cellLink(activeCell);
  const notesOk = editable && isBook;
  const lost = loaded.fidelity.lost;

  // ---- Formatting, conditional formatting, drop-downs and pivots ----
  const restyle = (f: Parameters<typeof styleBlock>[2]) => commitRows(styleBlock(rows, block(), f));
  const applyStyle = (patch: Partial<CellStyle>) => restyle((st) => ({ ...("fill" in patch ? withFill(st, patch.fill) : st), ...patch }));
  const borders = (kind: BorderKind) => restyle((st, pos) => withBorders(st, kind, pos));
  const clearFormat = () => restyle(() => undefined);
  const formatKey = (e: KeyboardEvent<HTMLElement>): boolean => {
    if (!editable || !isBook || !(e.metaKey || e.ctrlKey) || e.altKey) return false;
    const k = e.key.toLowerCase();
    const st = activeCell?.st ?? {};
    const patch = !e.shiftKey && k === "b" ? { b: !st.b } : !e.shiftKey && k === "i" ? { i: !st.i } : !e.shiftKey && k === "u" ? { u: !st.u } : e.shiftKey && k === "x" ? { s: !st.s } : null;
    if (patch) applyStyle(patch);
    else if (k === "\\") clearFormat();
    else return false;
    e.preventDefault();
    return true;
  };
  useEffect(() => {
    painterDone.current = painter
      ? () => {
          restyle(() => painter.st);
          setPainter(null);
        }
      : null;
  });
  const toggleBox = (r: number, c: number) => {
    const cell = rows[r]?.[c] ?? null;
    if (cell?.f) return;
    commitRows(setCell(rows, r, c, { ...(cell ?? {}), v: cell?.v !== true }));
  };
  const addCheckboxes = () => {
    const b = block();
    let next = rows;
    for (const r of b.rows)
      for (let c = b.c1; c <= b.c2; c++) {
        const cell = next[r]?.[c] ?? null;
        if (!cell || cell.v === null || cell.v === "") next = setCell(next, r, c, { ...(cell ?? {}), v: false });
      }
    commitRows(next, { dv: [...(sheet.dv ?? []), { id: newId(), ranges: blockRects(b), strict: true, kind: "checkbox" }] });
  };
  const openPick = (vr: number, c: number) => {
    const r = rowAt(vr);
    const rule = validationAt(sheet.dv, r, c);
    if (!editable || !rule || (rule.kind !== "list" && rule.kind !== "listRange")) return;
    const box = document.getElementById(`cell-${vr}-${c}`)?.getBoundingClientRect();
    if (box) setPick({ x: box.left, y: box.bottom, r, c, options: optionsOf(rule) });
  };
  const insertEmoji = (e: string) => {
    const cur = editingRef.current;
    const input = document.activeElement instanceof HTMLInputElement ? document.activeElement : null;
    if (cur !== null && input && (input === bar.current || input.dataset.cellEditor !== undefined)) {
      const a = input.selectionStart ?? cur.length;
      const z = input.selectionEnd ?? a;
      setEditing(cur.slice(0, a) + e + cur.slice(z));
      requestAnimationFrame(() => input.setSelectionRange(a + e.length, a + e.length));
      return;
    }
    if (activeCell?.f) return toast.show({ message: `${address} has a formula. Double-click it and add the emoji inside quotes, like ="Done ✅".` });
    const before = editText(activeCell);
    commitRows(setCell(rows, activeRow, active.c, parseInput(before && !/\s$/.test(before) ? `${before} ${e}` : before + e, activeCell, book.source)));
  };
  const headers = Array.from({ length: Math.max(1, columnCount(rows)) }, (_, c) => display(rows[0]?.[c] ?? null) || `Column ${columnName(c)}`);
  const makePivot = (spec: PivotSpec) => {
    const names = book.sheets.map((x) => x.name.toLowerCase());
    let n = 1;
    while (names.includes(`pivot ${n}`)) n++;
    const next = { ...book, sheets: [...book.sheets, { name: `Pivot ${n}`, rows: buildPivot(sheet.name, rows, spec), merges: 0 }] };
    commitBook(recalcBook(next, next.sheets.length - 1));
    setSheetIndex(next.sheets.length - 1);
    setActive({ vr: 0, c: 0 });
    setAnchor(null);
    setDialog(null);
    toast.show({ message: `Made “Pivot ${n}”. It updates as “${sheet.name}” changes.` });
  };
  const suggestions =
    dialog === "validation"
      ? [...new Set((multi ? block().rows : rows.map((_, i) => i).slice(header ? 1 : 0)).flatMap((r) => Array.from({ length: sel.c2 - sel.c1 + 1 }, (_, i) => display(rows[r]?.[sel.c1 + i] ?? null))).filter(Boolean))]
      : [];

  const viewSwitch = <ViewSwitch value={view} onChange={setView} label="View" options={[["grid", "Grid"], ["dashboard", "Dashboard"]]} />;
  if (view === "dashboard")
    return (
      <ViewerFrame
        toolbar={
          <>
            {viewSwitch}
            {editable ? <SaveStatus session={session} /> : null}
          </>
        }
      >
        <SheetDashboard file={file} book={book} onOpenGrid={() => setView("grid")} />
      </ViewerFrame>
    );

  return (
    <ViewerFrame
      toolbar={
        <>
          {viewSwitch}
          <Sep />
          {editable ? (
            <>
              <SaveStatus session={session} />
              <IconButton label="Undo" size="sm" disabled={!past.length} onClick={() => travel("undo")}>
                <Undo2 size={14} aria-hidden />
              </IconButton>
              <IconButton label="Redo" size="sm" disabled={!future.length} onClick={() => travel("redo")}>
                <Redo2 size={14} aria-hidden />
              </IconButton>
              {tools ? (
              <>
              <Sep />
              <IconButton label={lockReason ?? `Sort column ${columnName(active.c)} A to Z`} size="sm" disabled={!structural} onClick={() => sort(1)}>
                <ArrowDownAZ size={14} aria-hidden />
              </IconButton>
              <IconButton label={lockReason ?? `Sort column ${columnName(active.c)} Z to A`} size="sm" disabled={!structural} onClick={() => sort(-1)}>
                <ArrowUpZA size={14} aria-hidden />
              </IconButton>
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" icon={<Rows3 size={14} aria-hidden />} disabled={!lined} title={lined ? undefined : lockReason}>
                    <span className="max-2xl:sr-only">Rows &amp; columns</span> <ChevronDown size={12} aria-hidden />
                  </Button>
                </MenuTrigger>
                <MenuContent label="Rows and columns">
                  <MenuItem onSelect={() => insRow(activeRow)}>Insert row above</MenuItem>
                  <MenuItem onSelect={() => insRow(activeRow + 1)}>Insert row below</MenuItem>
                  <MenuItem danger disabled={activeRow >= rows.length} onSelect={() => delRow(activeRow)}>
                    Delete row {activeRow + 1}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem onSelect={() => insCol(active.c)}>Insert column left</MenuItem>
                  <MenuItem onSelect={() => insCol(active.c + 1)}>Insert column right</MenuItem>
                  <MenuItem danger onSelect={() => delCol(active.c)}>
                    Delete column {columnName(active.c)}
                  </MenuItem>
                </MenuContent>
              </Menu>
              {isBook ? (
                <>
                  <Sep />
                  <IconButton label="AutoSum: add up the numbers above or to the left" size="sm" onClick={autoSum}>
                    <Sigma size={14} aria-hidden />
                  </IconButton>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button size="sm" variant="ghost" icon={<SquareFunction size={14} aria-hidden />}>
                        <span className="max-2xl:sr-only">Functions</span> <ChevronDown size={12} aria-hidden />
                      </Button>
                    </MenuTrigger>
                    <MenuContent label="Insert a function" className="max-h-[70vh] overflow-auto">
                      {FUNCTION_GROUPS.map((g, gi) => (
                        <div key={g.label} role="group" aria-label={g.label}>
                          {gi ? <MenuSeparator /> : null}
                          <div className="px-2 pb-0.5 pt-1.5 text-2xs font-medium uppercase tracking-wider text-ink-3">{g.label}</div>
                          {g.fns.map((fn) => (
                            <MenuItem key={fn} onSelect={() => insertFunction(fn)}>
                              <span className="font-mono text-xs">{fn}</span>
                            </MenuItem>
                          ))}
                        </div>
                      ))}
                    </MenuContent>
                  </Menu>
                  <IconButton label={activeNote ? `Edit note on ${address}` : `Add a note to ${address}`} size="sm" onClick={() => setNoteFor({ r: activeRow, c: active.c, text: activeNote })}>
                    <StickyNote size={14} aria-hidden />
                  </IconButton>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button size="sm" variant="ghost" aria-label="Number format">
                        <span className="font-mono text-xs">123</span> <ChevronDown size={12} aria-hidden />
                      </Button>
                    </MenuTrigger>
                    <MenuContent label="Number format">
                      {NUMBER_FORMATS.map((f) => (
                        <MenuItem key={f.label} onSelect={() => setFormat(f.z)}>
                          <span className="flex w-52 items-center justify-between gap-4">
                            <span>{f.label}</span>
                            <span className="font-mono text-xs text-ink-3">{f.sample}</span>
                          </span>
                        </MenuItem>
                      ))}
                    </MenuContent>
                  </Menu>
                  <IconButton label="Fewer decimal places" size="sm" onClick={() => decimals(-1)}>
                    <DecimalsArrowLeft size={14} aria-hidden />
                  </IconButton>
                  <IconButton label="More decimal places" size="sm" onClick={() => decimals(1)}>
                    <DecimalsArrowRight size={14} aria-hidden />
                  </IconButton>
                </>
              ) : null}
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" icon={<Database size={14} aria-hidden />}>
                    <span className="max-2xl:sr-only">Data</span> <ChevronDown size={12} aria-hidden />
                  </Button>
                </MenuTrigger>
                <MenuContent label="Data">
                  <MenuItem icon={<ArrowDownToLine size={14} aria-hidden />} onSelect={() => fill("down")}>
                    Fill down <span className="ml-auto pl-6 text-xs text-ink-3">Ctrl D</span>
                  </MenuItem>
                  <MenuItem icon={<ArrowRightToLine size={14} aria-hidden />} onSelect={() => fill("right")}>
                    Fill right <span className="ml-auto pl-6 text-xs text-ink-3">Ctrl R</span>
                  </MenuItem>
                  <MenuItem onSelect={() => stamp("date")}>
                    Insert today&apos;s date <span className="ml-auto pl-6 text-xs text-ink-3">Ctrl ;</span>
                  </MenuItem>
                  <MenuItem onSelect={() => stamp("time")}>
                    Insert current time <span className="ml-auto pl-6 text-xs text-ink-3">Ctrl Shift ;</span>
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem disabled={!structural} onSelect={dedupe}>
                    {multi ? "Remove duplicates in the selected columns" : "Remove duplicate rows"}
                  </MenuItem>
                  <MenuItem onSelect={trim}>Trim whitespace</MenuItem>
                  <MenuItem disabled={!structural} onSelect={() => setSplitting(true)}>
                    Split column {columnName(active.c)} to columns…
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<Braces size={14} aria-hidden />} onSelect={() => setMacros(true)}>
                    Macros…
                  </MenuItem>
                </MenuContent>
              </Menu>
              </>
              ) : null}
              <Sep />
            </>
          ) : null}
          <IconButton label={editable ? "Find and replace (⌘F)" : "Find (⌘F)"} size="sm" aria-pressed={finding} className={cx(finding && "bg-surface text-ink shadow-1")} onClick={() => setFinding(!finding)}>
            <Search size={14} aria-hidden />
          </IconButton>
          <label className="flex h-7 items-center gap-1 rounded-sm border border-line bg-surface px-1.5 focus-within:shadow-focus">
            <Filter size={13} aria-hidden className="text-ink-3" />
            <span className="sr-only">Filter rows</span>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter rows" className="w-20 bg-transparent text-xs text-ink outline-none placeholder:text-ink-3" />
          </label>
          <IconButton label="Freeze header row" size="sm" aria-pressed={header} onClick={() => setHeader(!header)}>
            <PanelTop size={14} aria-hidden />
          </IconButton>
          <IconButton label={multi ? `Chart from ${selLabel}` : "Chart: select the cells to chart first"} size="sm" onClick={() => (multi ? setCharting(true) : toast.show({ message: "Select the cells to chart first: drag across them, or hold Shift and use the arrow keys." }))}>
            <ChartColumn size={14} aria-hidden />
          </IconButton>
          {chartsHidden && drawn.length ? (
            <Button variant="ghost" size="sm" onClick={() => setChartsHidden(false)}>
              Show {drawn.length === 1 ? "the chart" : `${drawn.length} charts`}
            </Button>
          ) : null}
          <IconButton label="Macros: run a small program on this sheet" size="sm" className={cx(tools && editable && "max-2xl:hidden")} onClick={() => setMacros(true)}>
            <Braces size={14} aria-hidden />
          </IconButton>
          <span className="flex-1" />
          {editable ? (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={tools}
              title={tools ? "Hide the formatting tools and give the sheet more room" : "Show fonts, colours, sorting, functions and more"}
              icon={tools ? <ChevronUp size={14} aria-hidden /> : <Paintbrush size={14} aria-hidden />}
              onClick={() => {
                setTools(!tools);
                if (window.innerWidth >= 768) setPrefs({ sheetTools: !tools });
              }}
            >
              {tools ? <span className="max-2xl:sr-only">Hide tools</span> : "Tools"}
            </Button>
          ) : null}
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />}>
                <span className={cx(tools && "max-2xl:sr-only")}>Export</span> <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="Export" align="end">
              <MenuItem onSelect={() => exportAs("csv")}>{book.sheets.length > 1 ? "This sheet as CSV" : "CSV (.csv)"}</MenuItem>
              <MenuItem onSelect={() => exportAs("xlsx")}>Excel workbook (.xlsx)</MenuItem>
              <MenuItem icon={<Printer size={14} aria-hidden />} onSelect={() => printHtml(sheetTableHtml(book.sheets.length > 1 ? `${file.name} · ${sheet.name}` : file.name, rows.map((r) => r.map((c) => (c ? (typeof c.v === "number" ? c.v : display(c)) : null)))), file.name, "sheet")}>
                Print or save as PDF…
              </MenuItem>
            </MenuContent>
          </Menu>
        </>
      }
    >
      <div ref={findHost} className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {finding ? (
          <FindBar
            label="Find in sheet"
            query={find}
            onQuery={(q) => findQuery(q, findOpts)}
            options={findOpts}
            onOptions={(o) => findQuery(find, o)}
            count={hits.length}
            index={Math.min(findAt, Math.max(0, hits.length - 1))}
            onNext={() => findGo(1)}
            onPrev={() => findGo(-1)}
            onClose={() => {
              setFinding(false);
              scroller.current?.focus();
            }}
            replace={editable ? { value: replaceWith, onChange: setReplaceWith, onOne: replaceOne, onAll: replaceAll } : undefined}
            extra={hits.length ? <span className="px-1 text-ink-3">{`${columnName(hits[Math.min(findAt, hits.length - 1)]!.c)}${visible[hits[Math.min(findAt, hits.length - 1)]!.vr]! + 1}`}</span> : null}
          />
        ) : null}
        {!editable && workbook && !guest ? (
          <div role="note" className="flex flex-wrap items-start gap-3 border-b border-line-subtle bg-sunken px-3 py-2 text-xs text-ink-2">
            <span className="min-w-[240px] flex-1">
              <span className="font-medium text-ink">Read-only.</span> This file has parts Crate can&apos;t write back, so <span className="font-medium text-ink">{file.name}</span> stays as it is and you edit a copy. The copy keeps {book.source === "ods" ? KEPT_PLAIN : KEPT}.{" "}
              {lost.length ? <>Not kept from this file: {lost.join("; ")}.</> : null}
            </span>
            <Button size="xs" variant="primary" icon={<Copy size={13} aria-hidden />} onClick={() => void editCopy()}>
              Edit a copy
            </Button>
          </div>
        ) : null}
        {editable && !room ? (
          <ViewerNotice>
            Changes save to <span className="font-medium text-ink">{file.name}</span> itself as you type. Earlier versions are in Details → Version history.{" "}
            <button type="button" className="font-medium text-accent underline underline-offset-2" onClick={() => void editCopy()}>
              Edit a copy instead
            </button>
          </ViewerNotice>
        ) : null}
        {editable && workbook && lost.length ? (
          <ViewerNotice tone="warn">
            Saving keeps {book.source === "xlsx" ? KEPT : KEPT_PLAIN}. Not kept: {lost.join("; ")}.
          </ViewerNotice>
        ) : null}
        {editable && Object.keys(loaded.fidelity.fixed ?? {}).length ? (
          <ViewerNotice>
            This file has a pivot table. It stays in the file and Excel redraws it from your edited numbers when it opens; what&apos;s typed inside the pivot itself won&apos;t stay.
          </ViewerNotice>
        ) : null}
        {loaded.fidelity.unseen?.length ? (
          <ViewerNotice>
            Not shown here: {loaded.fidelity.unseen.map((n) => `“${n}”`).join(", ")} ({loaded.fidelity.unseen.length === 1 ? "a sheet that holds" : "sheets that hold"} only a chart or macro). It stays in the file.
          </ViewerNotice>
        ) : null}
        {loaded.fidelity.formulas ? (
          <ViewerNotice>
            {loaded.fidelity.formulas.toLocaleString()} {loaded.fidelity.formulas === 1 ? "cell has a formula" : "cells have formulas"}.{" "}
            {editable
              ? "Crate recalculates over 200 functions (SUM, XLOOKUP, SUMIFS, TEXT, PMT and more), including references to other sheets, as you edit; formulas that use functions it doesn't calculate keep their last result."
              : "Crate shows their last calculated results."}
          </ViewerNotice>
        ) : null}
        {editable && book.reencoded ? <ViewerNotice tone="warn">This file isn&apos;t UTF-8. Saving changes converts it to UTF-8.</ViewerNotice> : null}

        {editable && tools ? (
          <FormatBar
            style={activeCell?.st}
            workbook={isBook}
            painter={painter !== null}
            onStyle={applyStyle}
            onBorders={borders}
            onClear={clearFormat}
            onPainter={() => setPainter(painter ? null : { st: activeCell?.st })}
            onEmoji={insertEmoji}
            onCheckbox={addCheckboxes}
            onRules={() => setDialog("rules")}
            onValidation={() => setDialog("validation")}
            onPivot={() => setDialog("pivot")}
          />
        ) : null}
        {/* On a phone the typing box is at the bottom (SheetPhoneBar); this row stays for links, notes and filters. */}
        <div data-reader-hide className={cx("flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-2 font-mono text-xs", phone && editable && !activeLink && !activeNote && !filtering && "hidden")}>
          <span className="grid h-6 min-w-14 shrink-0 place-items-center rounded-sm border border-line-subtle bg-sunken px-1.5 font-semibold text-ink" aria-label="Selected cell">
            {address}
          </span>
          <span aria-hidden className="shrink-0 font-sans text-sm italic text-ink-3">fx</span>
          {editable && phone ? <span className="flex-1" /> : editable ? (
            <input
              ref={bar}
              aria-label={`Contents of ${address}`}
              value={editing !== null ? editing : editText(activeCell)}
              onFocus={() => {
                if (editingRef.current === null) startEdit(editText(activeCell), "bar");
                else setEditIn("bar");
              }}
              onChange={(e) => startEdit(e.target.value, "bar")}
              onBlur={() => editIn === "bar" && editingRef.current !== null && commitEdit(editingRef.current)}
              onKeyDown={(e) => {
                if (formatKey(e)) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitEdit(editing ?? "", [e.shiftKey ? -1 : 1, 0]);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(null);
                  scroller.current?.focus();
                }
              }}
              placeholder={isBook ? "Type a value, or = for a formula" : "Type a value"}
              className="h-6 min-w-0 flex-1 rounded-xs bg-transparent px-1 text-ink outline-none placeholder:text-ink-3 focus:bg-surface focus:shadow-focus"
            />
          ) : (
            <span className="truncate text-ink-2" aria-label="Cell contents">
              {editText(activeCell)}
            </span>
          )}
          {!editable ? <span className="flex-1" /> : null}
          {activeLink ? (
            <a
              href={activeLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                // A link to a file in Crate, as in a sheet of bills, opens here.
                const own = inCrate(activeLink);
                if (!own) return;
                e.preventDefault();
                navigate(own);
              }}
              className="flex h-6 shrink-0 items-center gap-1 rounded-sm px-1.5 font-sans font-medium text-accent outline-none hover:bg-hover focus-visible:shadow-focus">
              <ExternalLink size={12} aria-hidden /> Open link
            </a>
          ) : null}
          {activeNote ? (
            <span className="max-w-[30%] truncate font-sans text-ink-2" title={activeNote}>
              <StickyNote size={12} aria-hidden className="mr-1 inline text-amber-500" />
              {activeNote}
            </span>
          ) : null}
          {filtering ? <Meta>{`${Math.max(0, visible.length - (header ? 1 : 0)).toLocaleString()} of ${Math.max(0, rows.length - (header ? 1 : 0)).toLocaleString()} rows`}</Meta> : null}
        </div>

        <div
          ref={scroller}
          tabIndex={0}
          role="grid"
          aria-label={`Sheet ${sheet.name} in ${file.name}`}
          aria-readonly={!editable}
          aria-rowcount={rowCount + 1}
          aria-colcount={cols + 1}
          aria-activedescendant={`cell-${active.vr}-${active.c}`}
          onKeyDown={onKey}
          onCopy={onCopy}
          onPaste={onPaste}
          data-lenis-prevent
          className={cx("relative isolate min-h-0 flex-1 overflow-auto bg-surface text-xs outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]", painter && "cursor-copy")}
        >
          <div style={{ width: NUM_W + cv.getTotalSize(), height: HEAD_H + rv.getTotalSize(), position: "relative" }}>
            <div role="row" aria-rowindex={1} className="sticky top-0 z-20 flex" style={{ height: HEAD_H, width: NUM_W + cv.getTotalSize() }}>
              <div role="columnheader" aria-colindex={1} className="sticky left-0 z-30 border-b border-r border-line bg-sunken" style={{ width: NUM_W }}>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Select all cells"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectAll();
                  }}
                  className="group grid size-full place-items-end p-1 outline-none hover:bg-hover"
                >
                  <span aria-hidden className={cx("size-0 border-b-[8px] border-l-[8px] border-l-transparent", colsPicked && rowsPicked && multi ? "border-b-accent" : "border-b-ink-3 group-hover:border-b-ink-2")} />
                </button>
              </div>
              {cv.getVirtualItems().map((c) => (
                <div
                  key={c.key}
                  role="columnheader"
                  aria-colindex={c.index + 2}
                  aria-selected={colsPicked && c.index >= sel.c1 && c.index <= sel.c2}
                  onMouseDown={(e) => startLineDrag("col", c.index, e)}
                  onMouseEnter={() => dragLine("col", c.index)}
                  onContextMenu={(e) => openLineMenu("col", c.index, e)}
                  className={cx(
                    "absolute top-0 flex cursor-default select-none items-center justify-center border-b border-r border-line bg-sunken text-2xs font-semibold tracking-wide text-ink-3 hover:text-ink",
                    (c.index === active.c || (multi && c.index >= sel.c1 && c.index <= sel.c2)) && SELECTED_HEAD,
                    colsPicked && c.index >= sel.c1 && c.index <= sel.c2 && "border-b-2 border-b-accent text-accent",
                  )}
                  style={{ left: NUM_W + c.start, width: c.size, height: HEAD_H }}
                >
                  {columnName(c.index)}
                  <span
                    aria-hidden
                    title="Drag to resize; double-click to fit"
                    className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-accent/40"
                    onMouseDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      fitWidth(colsPicked && c.index >= sel.c1 && c.index <= sel.c2 ? Array.from({ length: sel.c2 - sel.c1 + 1 }, (_, i) => sel.c1 + i) : [c.index]);
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const startX = e.clientX;
                      const start = c.size;
                      const key = `${sheetIndex}:${c.index}`;
                      const onMove = (m: PointerEvent) => setWidths((w) => ({ ...w, [key]: Math.max(40, Math.min(600, start + m.clientX - startX)) }));
                      const onUp = () => {
                        window.removeEventListener("pointermove", onMove);
                        window.removeEventListener("pointerup", onUp);
                      };
                      window.addEventListener("pointermove", onMove);
                      window.addEventListener("pointerup", onUp);
                    }}
                  />
                </div>
              ))}
            </div>
            {header && rows.length > 1 && (rv.scrollOffset ?? 0) > ROW_H / 2 ? (
              <div aria-hidden className="sticky z-[15] flex shadow-[0_2px_4px_-2px_rgba(0,0,0,.25)]" style={{ top: HEAD_H, height: ROW_H, width: NUM_W + cv.getTotalSize() }}>
                <div onMouseDown={(e) => startLineDrag("row", 0, e)} className="sticky left-0 z-10 flex select-none items-center justify-end border-b border-r border-line bg-app pr-2 text-ink-3" style={{ width: NUM_W }}>
                  1
                </div>
                {cv.getVirtualItems().map((c) => (
                  <div
                    key={c.key}
                    onMouseDown={() => {
                      setAnchor(null);
                      move(0, c.index);
                    }}
                    className="absolute top-0 truncate border-b border-r border-line-subtle bg-raised px-1.5 font-semibold leading-[27px] text-ink"
                    style={{ left: NUM_W + c.start, width: c.size, height: ROW_H }}
                  >
                    {display(rows[0]?.[c.index] ?? null)}
                  </div>
                ))}
              </div>
            ) : null}
            {rv.getVirtualItems().map((v) => {
              const r = rowAt(v.index);
              const row = rows[r];
              const isHead = header && r === 0;
              return (
                <div key={v.key} role="row" aria-rowindex={v.index + 2} className="absolute left-0 flex" style={{ top: HEAD_H + v.start, height: v.size, width: NUM_W + cv.getTotalSize() }}>
                  <div
                    role="rowheader"
                    aria-selected={rowsPicked && v.index >= sel.vr1 && v.index <= sel.vr2}
                    onMouseDown={(e) => startLineDrag("row", v.index, e)}
                    onMouseEnter={() => dragLine("row", v.index)}
                    onContextMenu={(e) => openLineMenu("row", v.index, e)}
                    className={cx(
                      "sticky left-0 z-10 flex cursor-default select-none items-center justify-end border-b border-r border-line bg-sunken pr-2 text-2xs tabular-nums text-ink-3 hover:text-ink",
                      "relative",
                      (v.index === active.vr || (multi && v.index >= sel.vr1 && v.index <= sel.vr2)) && SELECTED_HEAD,
                      rowsPicked && v.index >= sel.vr1 && v.index <= sel.vr2 && "border-r-2 border-r-accent text-accent",
                    )}
                    style={{ width: NUM_W }}
                  >
                    {r + 1}
                    <span
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label={`Resize row ${r + 1}`}
                      title="Drag to resize; double-click to reset"
                      className="absolute inset-x-0 bottom-0 h-1.5 cursor-row-resize hover:bg-accent/40"
                      onMouseDown={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setTall((t) => {
                          const n = { ...t };
                          delete n[`${sheetIndex}:${r}`];
                          return n;
                        });
                      }}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const startY = e.clientY;
                        const start = v.size;
                        const picked = rowsPicked && v.index >= sel.vr1 && v.index <= sel.vr2 ? Array.from({ length: sel.vr2 - sel.vr1 + 1 }, (_, i) => rowAt(sel.vr1 + i)) : [r];
                        const onMove = (m: PointerEvent) => {
                          const h = Math.max(16, Math.min(400, Math.round(start + m.clientY - startY)));
                          setTall((t) => ({ ...t, ...Object.fromEntries(picked.map((x) => [`${sheetIndex}:${x}`, h])) }));
                        };
                        const onUp = () => {
                          window.removeEventListener("pointermove", onMove);
                          window.removeEventListener("pointerup", onUp);
                        };
                        window.addEventListener("pointermove", onMove);
                        window.addEventListener("pointerup", onUp);
                      }}
                    />
                  </div>
                  {cv.getVirtualItems().map((c) => {
                    const cell = row?.[c.index] ?? null;
                    const on = v.index === active.vr && c.index === active.c;
                    const text = display(cell);
                    const note = noteText(cell);
                    const link = text ? cellLink(cell) : null;
                    const st = cell?.st;
                    const cfS = cfAt(r, c.index, cell?.v ?? null);
                    const rule = sheet.dv ? validationAt(sheet.dv, r, c.index) : null;
                    const box = rule?.kind === "checkbox";
                    const list = rule?.kind === "list" || rule?.kind === "listRange";
                    const bad = !!rule && !!cell && cell.v !== null && !cell.f && !isValid(rule, cell.v, list ? optionsOf(rule) : []);
                    const align = st?.h ?? (typeof cell?.v === "number" ? "right" : box ? "center" : "left");
                    return (
                      <div
                        key={c.key}
                        id={`cell-${v.index}-${c.index}`}
                        role="gridcell"
                        aria-colindex={c.index + 2}
                        aria-selected={on}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          if (e.shiftKey) {
                            e.preventDefault();
                            setAnchor((a) => a ?? active);
                            setActive({ vr: v.index, c: c.index });
                            return;
                          }
                          dragging.current = true;
                          const stop = () => {
                            dragging.current = false;
                            window.removeEventListener("mouseup", stop);
                            painterDone.current?.();
                          };
                          window.addEventListener("mouseup", stop);
                          if (on && !anchor) return;
                          if (editingRef.current !== null) commitEdit(editingRef.current);
                          setAnchor(null);
                          setActive({ vr: v.index, c: c.index });
                        }}
                        onMouseEnter={() => {
                          if (filling.current) {
                            fillRef.current = { vr: v.index, c: c.index };
                            setFillTo(fillRef.current);
                            return;
                          }
                          if (!dragging.current || editingRef.current !== null || on) return;
                          setAnchor((a) => a ?? active);
                          setActive({ vr: v.index, c: c.index });
                        }}
                        onDoubleClick={() => editable && startEdit(editText(cell))}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!on && !inSel(v.index, c.index)) {
                            if (editingRef.current !== null) commitEdit(editingRef.current);
                            setAnchor(null);
                            setActive({ vr: v.index, c: c.index });
                          }
                          setCellMenu({ x: e.clientX, y: e.clientY });
                        }}
                        title={note ? `Note: ${note}` : text.length > 18 ? text : undefined}
                        className={cx(
                          "absolute top-0 flex overflow-hidden border-b border-r border-line-subtle px-1.5 text-ink",
                          st?.v === "top" ? "items-start pt-1" : st?.v === "bottom" ? "items-end pb-1" : "items-center",
                          align === "right" ? "justify-end text-right" : align === "center" ? "justify-center text-center" : "justify-start",
                          typeof cell?.v === "number" && "tabular-nums",
                          isHead && "font-semibold",
                          cell?.f && !st?.color && !cfS?.color && "text-[color:var(--syntax-property)]",
                          on && "z-10 shadow-[inset_0_0_0_2px_var(--accent)]",
                        )}
                        style={{ left: NUM_W + c.start, width: c.size, height: v.size, ...cellCss(st, cfS) }}
                      >
                        {inSel(v.index, c.index) ? <span aria-hidden className="pointer-events-none absolute inset-0 bg-accent/15" /> : null}
                        {note ? <span aria-hidden className="absolute right-0 top-0 size-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-amber-500" /> : null}
                        {note ? <span className="sr-only">(has a note)</span> : null}
                        {bad ? <span aria-hidden title={`Doesn't match this cell's rule: ${describeValidation(rule!)}`} className="absolute left-0 top-0 size-0 border-r-[7px] border-t-[7px] border-r-transparent border-t-red-500" /> : null}
                        {bad ? <span className="sr-only">(doesn&apos;t match this cell&apos;s rule)</span> : null}
                        {on && editing !== null && editIn === "cell" ? (
                          <input
                            autoFocus
                            data-cell-editor=""
                            spellCheck={prefs.spellcheck && !editing.startsWith("=")}
                            aria-label={`Edit cell ${address}`}
                            value={editing}
                            onChange={(e) => setEditing(e.target.value)}
                            onBlur={(e) => e.relatedTarget !== bar.current && editingRef.current !== null && commitEdit(editingRef.current)}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (formatKey(e)) return;
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitEdit(editing, [e.shiftKey ? -1 : 1, 0]);
                              } else if (e.key === "Tab") {
                                e.preventDefault();
                                commitEdit(editing, [0, e.shiftKey ? -1 : 1]);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setEditing(null);
                                scroller.current?.focus();
                              }
                            }}
                            className="absolute inset-0 z-[1] bg-surface px-1.5 text-left text-ink outline-none"
                          />
                        ) : box ? (
                          <button
                            type="button"
                            role="checkbox"
                            tabIndex={-1}
                            aria-checked={cell?.v === true}
                            aria-label={`${columnName(c.index)}${r + 1}`}
                            disabled={!editable}
                            onClick={() => toggleBox(r, c.index)}
                            className={cx("relative grid size-4 shrink-0 place-items-center rounded-xs border-2 transition-colors", cell?.v === true ? "border-[color:var(--ok)] bg-[color:var(--ok)] text-white" : "border-ink-3 bg-surface")}
                          >
                            {cell?.v === true ? <Check size={11} strokeWidth={3.5} aria-hidden /> : null}
                          </button>
                        ) : (
                          <>
                            <span className={cx("relative min-w-0 flex-1", st?.wrap ? "whitespace-pre-wrap break-words leading-[1.3]" : "truncate")}>
                              {link ? (
                                <a href={link} target="_blank" rel="noopener noreferrer" tabIndex={-1} draggable={false} title={`Open ${link}`} className={cx("underline underline-offset-2 hover:decoration-2", !(st?.fill || cfS?.fill) && "text-accent")}>
                                  {text}
                                </a>
                              ) : (
                                text
                              )}
                            </span>
                            {list && editable ? (
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label={`Choose a value for ${columnName(c.index)}${r + 1}`}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={() => {
                                  setAnchor(null);
                                  setActive({ vr: v.index, c: c.index });
                                  openPick(v.index, c.index);
                                }}
                                className={cx("relative ml-1 grid size-4 shrink-0 place-items-center rounded-sm hover:bg-hover", st?.fill || cfS?.fill ? "opacity-80 hover:opacity-100" : "text-ink-3 hover:text-ink")}
                              >
                                <ChevronDown size={12} aria-hidden />
                              </button>
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {editable && structural && !filtering && editing === null && rv.measurementsCache[sel.vr2] && cv.measurementsCache[sel.c2] ? (
              <span
                aria-hidden
                title="Drag to fill: continues numbers, dates and lists, and copies anything else"
                onMouseDown={startFill}
                className="absolute z-[12] size-[9px] cursor-crosshair rounded-[2px] border-2 border-surface bg-accent"
                style={{ top: HEAD_H + endOf(rv.measurementsCache[sel.vr2]) - 5, left: NUM_W + endOf(cv.measurementsCache[sel.c2]) - 5 }}
              />
            ) : null}
            {!filtering && !chartsHidden && drawn.length ? (
              <div className="contents">
                {drawn.map((ch, i) => {
                  const left = leftOf(ch.from.c);
                  const top = topOf(ch.from.r);
                  return (
                    <SheetChartCard key={i} chart={ch} book={book} style={{ left: NUM_W + left, top: HEAD_H + top, width: Math.max(260, Math.min(720, (ch.to ? leftOf(ch.to.c) - left : 0) || 440)), height: Math.max(180, Math.min(460, (ch.to ? topOf(ch.to.r) - top : 0) || 270)) }} onHide={() => setChartsHidden(true)} />
                  );
                })}
              </div>
            ) : null}
            {fillGuide ? <span aria-hidden className="pointer-events-none absolute z-[11] border-2 border-dashed border-accent bg-accent/5" style={fillGuide} /> : null}
          </div>
        </div>

        {stats ? (
          <div role="status" aria-label={`Summary of ${selLabel}`} className="flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-0.5 border-t border-line-subtle bg-raised px-3 py-1.5 font-mono text-2xs text-ink-2">
            <span className="mr-auto font-sans text-ink-3">{selLabel}</span>
            {stats.numbers ? (
              <>
                <span>Sum <b className="font-medium text-ink">{+stats.sum.toFixed(10)}</b></span>
                <span>Average <b className="font-medium text-ink">{+stats.average!.toFixed(6)}</b></span>
                <span>Min <b className="font-medium text-ink">{stats.min}</b></span>
                <span>Max <b className="font-medium text-ink">{stats.max}</b></span>
              </>
            ) : null}
            <span>Count <b className="font-medium text-ink">{stats.count}</b></span>
          </div>
        ) : null}
        {!(phone && editing !== null) && (book.sheets.length > 1 || (editable && isBook)) ? (
          <div role="group" aria-label="Sheets" className="crate-sheet-tabs flex shrink-0 items-center gap-1 overflow-x-auto border-t border-line-subtle bg-raised px-2 py-1.5">
            {book.sheets.map((s, i) => (
              <span
                key={`${i}:${s.name}`}
                onDoubleClick={() => editable && isBook && setRenaming({ index: i, name: s.name })}
                onContextMenu={(e) => {
                  if (!editable || !isBook) return;
                  e.preventDefault();
                  setSheetMenu({ x: e.clientX, y: e.clientY, index: i });
                }}
              >
                <ToolbarToggle
                  pressed={i === sheetIndex}
                  onClick={() => {
                    setSheetIndex(i);
                    setActive({ vr: 0, c: 0 });
                    setEditing(null);
                  }}
                >
                  {s.name}
                </ToolbarToggle>
              </span>
            ))}
            {editable && isBook ? (
              <IconButton label="Add a sheet" size="xs" onClick={addSheet}>
                <Plus size={13} aria-hidden />
              </IconButton>
            ) : null}
          </div>
        ) : null}

        {phone && editable ? (
          <SheetPhoneBar
            input={bar}
            address={address}
            value={editing !== null ? editing : editText(activeCell)}
            editing={editing !== null}
            workbook={isBook}
            lines={lined}
            st={activeCell?.st}
            onKeyboard={() => {
              // After the grid has shrunk to the room that's left.
              requestAnimationFrame(() => rv.scrollToIndex(active.vr, { align: "center" }));
            }}
            act={{
              startTyping: () => (editingRef.current === null ? startEdit(editText(activeCell), "bar") : setEditIn("bar")),
              change: (v) => startEdit(v, "bar"),
              next: (dir) => {
                const by: [number, number] = dir === "down" ? [1, 0] : [0, 1];
                if (editingRef.current !== null) commitEdit(editingRef.current, by);
                else move(active.vr + by[0], active.c + by[1]);
              },
              cancel: () => {
                setEditing(null);
                scroller.current?.focus();
              },
              blur: () => editIn === "bar" && editingRef.current !== null && commitEdit(editingRef.current),
              undo: past.length ? () => travel("undo") : null,
              redo: future.length ? () => travel("redo") : null,
              style: applyStyle,
              sum: () => {
                autoSum();
                setEditIn("bar");
              },
              clear: () => commitRows(clearBlock(rows, block())),
              addRow: () => insRow(activeRow + 1),
              addColumn: () => insCol(active.c + 1),
              deleteRow: () => activeRow < rows.length && delRow(activeRow),
              deleteColumn: () => delCol(active.c),
            }}
          />
        ) : null}

        <Menu open={cellMenu !== null} onOpenChange={(o) => !o && setCellMenu(null)}>
          <MenuTrigger asChild>
            <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: cellMenu?.x ?? 0, top: cellMenu?.y ?? 0 }} />
          </MenuTrigger>
          <MenuContent label={`Cell ${address}`}>
            <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={() => void navigator.clipboard.writeText(display(activeCell)).catch(() => undefined)}>
              Copy
            </MenuItem>
            {editable ? (
              <>
                <MenuSeparator />
                <MenuItem icon={<StickyNote size={14} aria-hidden />} disabled={!notesOk} onSelect={() => setNoteFor({ r: activeRow, c: active.c, text: activeNote })}>
                  {!isBook ? "Notes need a workbook (CSV can't keep them)" : activeNote ? "Edit note…" : "Add note…"}
                </MenuItem>
                {activeNote ? (
                  <MenuItem onSelect={() => saveNote(activeRow, active.c, "")}>Delete note</MenuItem>
                ) : null}
                <MenuSeparator />
                <MenuItem disabled={!lined} onSelect={() => insRow(activeRow)}>
                  Insert row above
                </MenuItem>
                <MenuItem disabled={!lined} onSelect={() => insRow(activeRow + 1)}>
                  Insert row below
                </MenuItem>
                <MenuItem disabled={!lined} onSelect={() => insCol(active.c)}>
                  Insert column left
                </MenuItem>
                <MenuItem disabled={!lined} onSelect={() => insCol(active.c + 1)}>
                  Insert column right
                </MenuItem>
                <MenuItem danger disabled={!lined || activeRow >= rows.length} onSelect={() => delRow(activeRow)}>
                  Delete row {activeRow + 1}
                </MenuItem>
                <MenuItem danger disabled={!lined} onSelect={() => delCol(active.c)}>
                  Delete column {columnName(active.c)}
                </MenuItem>
                <MenuSeparator />
                <MenuItem disabled={!activeCell} onSelect={() => commitRows(setCell(rows, activeRow, active.c, parseInput("", activeCell, book.source)))}>
                  Clear contents
                </MenuItem>
              </>
            ) : null}
          </MenuContent>
        </Menu>

        <Menu open={lineMenu !== null} onOpenChange={(o) => !o && setLineMenu(null)}>
          <MenuTrigger asChild>
            <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: lineMenu?.x ?? 0, top: lineMenu?.y ?? 0 }} />
          </MenuTrigger>
          {lineMenuContent}
        </Menu>

        <Menu open={pick !== null} onOpenChange={(o) => !o && setPick(null)}>
          <MenuTrigger asChild>
            <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: pick?.x ?? 0, top: pick?.y ?? 0 }} />
          </MenuTrigger>
          <MenuContent label="Choose a value" className="max-h-[50vh] overflow-auto">
            {pick?.options.map((o) => (
              <MenuItem key={o} icon={display(rows[pick.r]?.[pick.c] ?? null).toLowerCase() === o.toLowerCase() ? <Check size={14} aria-hidden /> : undefined} onSelect={() => commitRows(setCell(rows, pick.r, pick.c, parseInput(o, rows[pick.r]?.[pick.c] ?? null, book.source)))}>
                {o}
              </MenuItem>
            ))}
            {pick && !pick.options.length ? (
              <MenuItem disabled onSelect={() => undefined}>
                No choices found
              </MenuItem>
            ) : null}
            <MenuSeparator />
            <MenuItem onSelect={() => pick && commitRows(setCell(rows, pick.r, pick.c, parseInput("", rows[pick.r]?.[pick.c] ?? null, book.source)))}>Clear</MenuItem>
          </MenuContent>
        </Menu>

        {dialog === "rules" ? <RulesDialog rules={sheet.cf ?? []} selection={blockRects(block())} onChange={(cf: CfRule[]) => commitSheet({ cf })} onClose={() => setDialog(null)} /> : null}
        {dialog === "validation" ? <ValidationDialog rules={sheet.dv ?? []} selection={blockRects(block())} suggest={suggestions} onChange={(dv: Validation[]) => commitSheet({ dv })} onClose={() => setDialog(null)} /> : null}
        {dialog === "pivot" ? <PivotDialog headers={headers} onCreate={makePivot} onClose={() => setDialog(null)} /> : null}

        <Menu open={sheetMenu !== null} onOpenChange={(o) => !o && setSheetMenu(null)}>
          <MenuTrigger asChild>
            <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: sheetMenu?.x ?? 0, top: sheetMenu?.y ?? 0 }} />
          </MenuTrigger>
          <MenuContent label="Sheet">
            <MenuItem onSelect={() => sheetMenu && setRenaming({ index: sheetMenu.index, name: book.sheets[sheetMenu.index]!.name })}>Rename…</MenuItem>
            <MenuItem onSelect={() => sheetMenu && duplicateSheet(sheetMenu.index)}>Duplicate</MenuItem>
            <MenuItem disabled={!sheetMenu || sheetMenu.index === 0} onSelect={() => sheetMenu && moveSheet(sheetMenu.index, -1)}>
              Move left
            </MenuItem>
            <MenuItem disabled={!sheetMenu || sheetMenu.index >= book.sheets.length - 1} onSelect={() => sheetMenu && moveSheet(sheetMenu.index, 1)}>
              Move right
            </MenuItem>
            <MenuItem onSelect={addSheet}>Add a sheet</MenuItem>
            <MenuSeparator />
            <MenuItem danger disabled={book.sheets.length < 2} onSelect={() => sheetMenu && deleteSheet(sheetMenu.index)}>
              Delete sheet
            </MenuItem>
          </MenuContent>
        </Menu>

        {charting && chart ? (
          <ChartDialog
            data={chart}
            open
            onOpenChange={(o) => !o && setCharting(false)}
            sheetName={sheet.name}
            onAddToBook={
              editable && book.source === "xlsx" && chart.src?.contiguous
                ? (kind, title) => {
                    const src = chart.src!;
                    const series = chart.series.map((x) => ({ ...x, col: x.col ?? 0 }));
                    const c2 = Math.max(...series.map((x) => x.col), src.labelCol ?? 0);
                    const made: NewChart = { kind, title, ...src, series, labels: chart.labels, colours: CHART_COLOURS, at: { r: src.headerRow ?? src.r1, c: c2 + 2 } };
                    commitSheet({ charts: [...(sheet.charts ?? []), made] });
                    setCharting(false);
                    toast.show({ message: "Chart added. It's saved into the spreadsheet as an Excel chart, beside the data, and updates when the numbers change." });
                  }
                : undefined
            }
            onSaveImage={async (name, png) => {
              const made = await createFile(uniqueName(name, takenNames(snapshot, file.folderId)), file.folderId, png);
              setCharting(false);
              toast.show({ message: `Saved “${made.name}” beside this spreadsheet.` });
            }}
          />
        ) : null}
        {charting && !chart ? <NoChart onClose={() => setCharting(false)} /> : null}
        {macros ? (
          <MacroDialog
            rows={rows}
            sheet={sheet.name}
            active={{ r: activeRow, c: active.c }}
            readOnly={!editable || !!sheet.merges}
            onApply={(next, summary) => {
              commitRows(next);
              toast.show({ message: summary, action: { label: "Undo", onClick: () => travel("undo") } });
            }}
            onClose={() => setMacros(false)}
          />
        ) : null}
        {splitting ? (
          <SplitDialog
            column={columnName(active.c)}
            onClose={() => setSplitting(false)}
            onSplit={(sep) => {
              setSplitting(false);
              splitCol(sep);
            }}
          />
        ) : null}
        {noteFor ? (
          <NoteDialog
            cell={`${columnName(noteFor.c)}${noteFor.r + 1}`}
            initial={noteFor.text}
            onClose={() => setNoteFor(null)}
            onSave={(t) => {
              saveNote(noteFor.r, noteFor.c, t);
              setNoteFor(null);
            }}
          />
        ) : null}
        {renaming ? (
          <RenameSheetDialog
            initial={renaming.name}
            others={book.sheets.filter((_, i) => i !== renaming.index).map((s) => s.name)}
            onClose={() => setRenaming(null)}
            onSave={(n) => {
              renameSheet(renaming.index, n);
              setRenaming(null);
            }}
          />
        ) : null}
      </div>
    </ViewerFrame>
  );
}

function NoteDialog({ cell, initial, onSave, onClose }: { cell: string; initial: string; onSave: (t: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={initial ? `Note on ${cell}` : `Add a note to ${cell}`}
      description="Saved in the workbook as a cell note, so Excel and other spreadsheet apps show it too."
      footer={
        <>
          {initial ? (
            <Button variant="ghost" onClick={() => onSave("")}>
              Delete note
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(text)}>
            Save note
          </Button>
        </>
      }
    >
      <textarea
        autoFocus
        aria-label="Note text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSave(text);
          }
        }}
        rows={5}
        className="w-full resize-y rounded-sm border border-line bg-surface px-2.5 py-2 text-sm text-ink outline-none focus:shadow-focus"
      />
    </Dialog>
  );
}

function RenameSheetDialog({ initial, others, onSave, onClose }: { initial: string; others: string[]; onSave: (n: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = sheetNameProblem(name, others);
    if (problem) return setError(problem);
    onSave(name);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Rename sheet"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="sheet-name-form">
            Rename
          </Button>
        </>
      }
    >
      <form id="sheet-name-form" onSubmit={submit}>
        <TextField
          label="Sheet name"
          value={name}
          autoFocus
          error={error ?? undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
      </form>
    </Dialog>
  );
}

function NoChart({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Nothing to chart"
      description="Select cells that include numbers. A first row of names becomes the legend and a first column of text becomes the labels."
      footer={<Button onClick={onClose}>OK</Button>}
    />
  );
}

function SplitDialog({ column, onSplit, onClose }: { column: string; onSplit: (sep: string) => void; onClose: () => void }) {
  const [sep, setSep] = useState(",");
  const [custom, setCustom] = useState("");
  const value = sep === "custom" ? custom : sep;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Split column ${column} to columns`}
      description="Each piece goes into its own column; the columns to the right move over to make room."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!value} onClick={() => onSplit(value)}>
            Split
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-wrap gap-3 text-sm">
        <legend className="mb-2 text-ink-2">Separator</legend>
        {[
          [",", "Comma"],
          [";", "Semicolon"],
          [" ", "Space"],
          ["|", "Pipe"],
          ["custom", "Custom"],
        ].map(([v, label]) => (
          <label key={v} className="flex items-center gap-1.5">
            <input type="radio" name="sep" checked={sep === v} onChange={() => setSep(v!)} className="accent-[var(--accent)]" />
            {label}
          </label>
        ))}
        {sep === "custom" ? <input autoFocus aria-label="Custom separator" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={5} className="h-7 w-20 rounded-sm border border-line bg-surface px-2 outline-none focus:shadow-focus" /> : null}
      </fieldset>
    </Dialog>
  );
}
