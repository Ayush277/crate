"use client";

import { splitName, uniqueName, type FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownAZ, ArrowUpZA, ChevronDown, Copy, Download, Filter, Redo2, Rows3, Search, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { columnName } from "@/components/viewers/csv-viewer";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { downloadBlob } from "@/lib/download";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import {
  columnCount,
  deleteColumn,
  deleteRow,
  display,
  editText,
  insertColumn,
  insertRow,
  KEPT,
  mimeFor,
  parseInput,
  readBook,
  setCell,
  SHEET_FORMATS,
  sortRows,
  writeBook,
  type BookModel,
  type LoadedBook,
  type Row,
} from "@/lib/sheets/book";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession, type Session } from "./session";

const ROW_H = 28;
const HEAD_H = 28;
const NUM_W = 56;
const COL_W = 120;
const EXTRA_ROWS = 50;
const EXTRA_COLS = 8;
const HISTORY = 100;

type Props = ViewerProps & { editable: boolean; onReload: () => void };

/**
 * Spreadsheet Studio. CSV/TSV and workbooks Crate made are edited in place. Imported workbooks
 * open read-only with an explicit "Edit a copy", because saving through SheetJS CE drops styling,
 * charts and more; the banner lists what this file would lose.
 */
export default function SheetEditor({ file, blob, editable, onReload }: Props) {
  const source = SHEET_FORMATS[file.formatId] ?? "csv";
  const [loaded, setLoaded] = useState<LoadedBook | { error: string } | null>(null);
  const baseRef = useRef<LoadedBook["base"]>(null);
  const session = useEditorSession<BookModel>({ file, kind: "sheet", serialize: (m) => new Blob([writeBook(m, baseRef.current)], { type: mimeFor[m.source] }) });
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
  useEffect(() => {
    if (ready && initial === null && (!editable || session.recovery === null)) setInitial(ready.model); // eslint-disable-line react-hooks/set-state-in-effect
  }, [ready, initial, editable, session.recovery]);

  if (loaded === null || (editable && session.recovery === undefined)) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in loaded) {
    return (
      <ViewerError file={file} title="This spreadsheet couldn't be read">
        It may be damaged, password-protected, or a variant SheetJS can&apos;t read. ({loaded.error})
      </ViewerError>
    );
  }
  if (editable && session.recovery) {
    return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setInitial(v ?? loaded.model))} />;
  }
  if (!initial) return null;
  return <Workspace file={file} loaded={loaded} initial={initial} editable={editable} session={session} onReload={onReload} />;
}

interface Active {
  /** Index into the visible rows. */
  vr: number;
  c: number;
}

function Workspace({ file, loaded, initial, editable, session, onReload }: { file: FileRecord; loaded: LoadedBook; initial: BookModel; editable: boolean; session: Session<BookModel>; onReload: () => void }) {
  const [book, setBook] = useState(initial);
  const [past, setPast] = useState<BookModel[]>([]);
  const [future, setFuture] = useState<BookModel[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [active, setActive] = useState<Active>({ vr: 0, c: 0 });
  const [editing, setEditingState] = useState<string | null>(null);
  // Mirrors `editing` synchronously so a blur right after a commit can't commit twice.
  const editingRef = useRef<string | null>(null);
  const setEditing = (v: string | null) => {
    editingRef.current = v;
    setEditingState(v);
  };
  const [header, setHeader] = useState(true);
  const [filter, setFilter] = useState("");
  const [find, setFind] = useState("");
  const [found, setFound] = useState<string | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const { createFile, snapshot, getBytes } = useLibrary();
  const router = useRouter();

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

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual manages its own memoisation
  const rv = useVirtualizer({ count: rowCount, getScrollElement: () => scroller.current, estimateSize: () => ROW_H, overscan: 12 });
  const cv = useVirtualizer({ horizontal: true, count: cols, getScrollElement: () => scroller.current, estimateSize: width, overscan: 4 });
  useEffect(() => cv.measure(), [widths, cv]);

  const structural = editable && sheet.merges === 0;
  const lockReason = sheet.merges ? "Off because this sheet has merged cells" : undefined;

  /** Applies a change to the current sheet as one undo step. */
  const commitRows = (next: Row[]) => {
    const nextBook: BookModel = { ...book, sheets: book.sheets.map((s, i) => (i === sheetIndex ? { ...s, rows: next } : s)) };
    setPast((p) => [...p.slice(-HISTORY + 1), book]);
    setFuture([]);
    setBook(nextBook);
    session.change(nextBook);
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
  };

  const move = (vr: number, c: number) => {
    const next = { vr: Math.max(0, Math.min(rowCount - 1, vr)), c: Math.max(0, Math.min(cols - 1, c)) };
    setActive(next);
    rv.scrollToIndex(next.vr, { align: "auto" });
    cv.scrollToIndex(next.c, { align: "auto" });
  };

  const commitEdit = (text: string, then?: [number, number]) => {
    if (editingRef.current === null) return;
    editingRef.current = null;
    const r = rowAt(active.vr);
    const prev = rows[r]?.[active.c] ?? null;
    if (text !== editText(prev)) commitRows(setCell(rows, r, active.c, parseInput(text, prev, book.source)));
    setEditing(null);
    if (then) move(active.vr + then[0], active.c + then[1]);
    scroller.current?.focus();
  };

  const runFind = (backwards = false) => {
    const q = find.trim().toLowerCase();
    if (!q) return;
    const total = visible.length * cols;
    const start = active.vr * cols + active.c;
    for (let step = 1; step <= total; step++) {
      const i = (((backwards ? start - step : start + step) % total) + total) % total;
      const vr = Math.floor(i / cols);
      const c = i % cols;
      if (display(rows[visible[vr]!]?.[c] ?? null).toLowerCase().includes(q)) {
        move(vr, c);
        setFound(`Found in ${columnName(c)}${visible[vr]! + 1}`);
        return;
      }
    }
    setFound("No matches");
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing !== null) return;
    const mod = e.metaKey || e.ctrlKey;
    const page = Math.max(1, Math.floor((scroller.current?.clientHeight ?? 300) / ROW_H) - 2);
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(active.vr + 1, active.c),
      ArrowUp: () => move(active.vr - 1, active.c),
      ArrowRight: () => move(active.vr, active.c + 1),
      ArrowLeft: () => move(active.vr, active.c - 1),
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
    if (!editable) return;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      travel(e.shiftKey ? "redo" : "undo");
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      travel("redo");
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      setEditing(editText(rows[rowAt(active.vr)]?.[active.c] ?? null));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const r = rowAt(active.vr);
      if (rows[r]?.[active.c]) commitRows(setCell(rows, r, active.c, parseInput("", rows[r]![active.c]!, book.source)));
    } else if (e.key.length === 1 && !mod && !e.altKey) {
      e.preventDefault();
      setEditing(e.key);
    }
  };

  const onCopy = (e: ClipboardEvent) => {
    if (editing !== null) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", display(rows[rowAt(active.vr)]?.[active.c] ?? null));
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
      downloadBlob(`${base}.xlsx`, new Blob([writeBook({ ...book, source: "xlsx" }, loaded.base, "xlsx")], { type: mimeFor.xlsx }));
    }
  };

  const fetchOriginal = async () => {
    const b = await getBytes(file);
    if (!b) throw new Error("The original's contents are missing.");
    return b;
  };

  const editCopy = async () => {
    try {
      const { base } = splitName(file.name);
      const ext = book.source === "xls" ? "xlsx" : book.source;
      const bytes = book.source === "xls" ? writeBook({ ...book, source: "xlsx" }, loaded.base, "xlsx") : new Uint8Array(await (await fetchOriginal()).arrayBuffer());
      const name = uniqueName(`${base} (edited).${ext}`, takenNames(snapshot, file.folderId));
      const copy = await createFile(name, file.folderId, new Blob([bytes], { type: mimeFor[ext] }));
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };
  const activeRow = rowAt(active.vr);
  const activeCell = rows[activeRow]?.[active.c] ?? null;
  const address = `${columnName(active.c)}${activeRow + 1}`;
  const workbook = book.source !== "csv" && book.source !== "tsv";
  const lost = loaded.fidelity.lost;

  return (
    <ViewerFrame
      toolbar={
        <>
          {editable ? (
            <>
              <SaveStatus session={session} />
              <Sep />
              <IconButton label="Undo" size="sm" disabled={!past.length} onClick={() => travel("undo")}>
                <Undo2 size={14} aria-hidden />
              </IconButton>
              <IconButton label="Redo" size="sm" disabled={!future.length} onClick={() => travel("redo")}>
                <Redo2 size={14} aria-hidden />
              </IconButton>
              <Sep />
              <IconButton label={lockReason ?? `Sort column ${columnName(active.c)} A to Z`} size="sm" disabled={!structural} onClick={() => sort(1)}>
                <ArrowDownAZ size={14} aria-hidden />
              </IconButton>
              <IconButton label={lockReason ?? `Sort column ${columnName(active.c)} Z to A`} size="sm" disabled={!structural} onClick={() => sort(-1)}>
                <ArrowUpZA size={14} aria-hidden />
              </IconButton>
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" icon={<Rows3 size={14} aria-hidden />} disabled={!structural} title={lockReason}>
                    Rows &amp; columns <ChevronDown size={12} aria-hidden />
                  </Button>
                </MenuTrigger>
                <MenuContent label="Rows and columns">
                  <MenuItem onSelect={() => commitRows(insertRow(rows, activeRow))}>Insert row above</MenuItem>
                  <MenuItem onSelect={() => commitRows(insertRow(rows, activeRow + 1))}>Insert row below</MenuItem>
                  <MenuItem danger disabled={activeRow >= rows.length} onSelect={() => commitRows(deleteRow(rows, activeRow))}>
                    Delete row {activeRow + 1}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem onSelect={() => commitRows(insertColumn(rows, active.c))}>Insert column left</MenuItem>
                  <MenuItem onSelect={() => commitRows(insertColumn(rows, active.c + 1))}>Insert column right</MenuItem>
                  <MenuItem danger onSelect={() => commitRows(deleteColumn(rows, active.c))}>
                    Delete column {columnName(active.c)}
                  </MenuItem>
                </MenuContent>
              </Menu>
              <Sep />
            </>
          ) : null}
          <label className="flex h-7 items-center gap-1 rounded-sm border border-line bg-surface px-1.5 focus-within:shadow-focus">
            <Search size={13} aria-hidden className="text-ink-3" />
            <span className="sr-only">Find in sheet</span>
            <input
              value={find}
              onChange={(e) => {
                setFind(e.target.value);
                setFound(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runFind(e.shiftKey);
                }
              }}
              placeholder="Find"
              className="w-24 bg-transparent text-xs text-ink outline-none placeholder:text-ink-3"
            />
          </label>
          <label className="flex h-7 items-center gap-1 rounded-sm border border-line bg-surface px-1.5 focus-within:shadow-focus">
            <Filter size={13} aria-hidden className="text-ink-3" />
            <span className="sr-only">Filter rows</span>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter rows" className="w-24 bg-transparent text-xs text-ink outline-none placeholder:text-ink-3" />
          </label>
          <ToolbarToggle pressed={header} onClick={() => setHeader(!header)}>
            Header row
          </ToolbarToggle>
          <span className="flex-1" />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />}>
                Export <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="Export" align="end">
              <MenuItem onSelect={() => exportAs("csv")}>{book.sheets.length > 1 ? "This sheet as CSV" : "CSV (.csv)"}</MenuItem>
              <MenuItem onSelect={() => exportAs("xlsx")}>Excel workbook (.xlsx)</MenuItem>
            </MenuContent>
          </Menu>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {!editable && workbook ? (
          <div role="note" className="flex flex-wrap items-start gap-3 border-b border-line-subtle bg-sunken px-3 py-2 text-xs text-ink-2">
            <span className="min-w-[240px] flex-1">
              <span className="font-medium text-ink">Read-only.</span> Editing makes a copy. Saving the copy keeps {KEPT}.{" "}
              {lost.length ? <>Not kept from this file: {lost.join("; ")}.</> : null}
            </span>
            <Button size="xs" variant="primary" icon={<Copy size={13} aria-hidden />} onClick={() => void editCopy()}>
              Edit a copy
            </Button>
          </div>
        ) : null}
        {editable && workbook ? (
          <ViewerNotice>
            Saving keeps {KEPT}. {lost.length ? `Not kept: ${lost.join("; ")}.` : ""}
          </ViewerNotice>
        ) : null}
        {loaded.fidelity.formulas ? (
          <ViewerNotice tone="warn">
            {loaded.fidelity.formulas.toLocaleString()} {loaded.fidelity.formulas === 1 ? "cell has a formula" : "cells have formulas"}. Crate shows their last calculated results and doesn&apos;t recalculate them
            {editable ? ", so results can be out of date after edits until the file is opened in a spreadsheet app. Typing in a formula cell replaces the formula with a value" : ""}.
          </ViewerNotice>
        ) : null}
        {editable && book.reencoded ? <ViewerNotice tone="warn">This file isn&apos;t UTF-8. Saving changes converts it to UTF-8.</ViewerNotice> : null}

        <div className="flex h-8 shrink-0 items-center gap-2 border-b border-line-subtle bg-app px-2 font-mono text-xs">
          <span className="w-14 shrink-0 font-medium text-ink" aria-label="Selected cell">
            {address}
          </span>
          <span className="truncate text-ink-2" aria-label="Cell contents">
            {activeCell?.f ? `=${activeCell.f}` : editText(activeCell)}
          </span>
          <span className="flex-1" />
          {filtering ? <Meta>{`${Math.max(0, visible.length - (header ? 1 : 0)).toLocaleString()} of ${Math.max(0, rows.length - (header ? 1 : 0)).toLocaleString()} rows`}</Meta> : null}
          {found ? (
            <span role="status" className="font-sans text-ink-2">
              {found}
            </span>
          ) : null}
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
          className="relative min-h-0 flex-1 overflow-auto bg-surface text-xs outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
        >
          <div style={{ width: NUM_W + cv.getTotalSize(), height: HEAD_H + rv.getTotalSize(), position: "relative" }}>
            <div role="row" aria-rowindex={1} className="sticky top-0 z-20 flex" style={{ height: HEAD_H, width: NUM_W + cv.getTotalSize() }}>
              <div className="sticky left-0 z-30 border-b border-r border-line bg-app" style={{ width: NUM_W }} />
              {cv.getVirtualItems().map((c) => (
                <div
                  key={c.key}
                  role="columnheader"
                  aria-colindex={c.index + 2}
                  className={cx("absolute top-0 flex items-center justify-center border-b border-r border-line bg-app font-medium text-ink-2", c.index === active.c && "bg-selected text-ink")}
                  style={{ left: NUM_W + c.start, width: c.size, height: HEAD_H }}
                >
                  {columnName(c.index)}
                  <span
                    aria-hidden
                    className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-accent/40"
                    onPointerDown={(e) => {
                      e.preventDefault();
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
            {rv.getVirtualItems().map((v) => {
              const r = rowAt(v.index);
              const row = rows[r];
              const isHead = header && r === 0;
              return (
                <div key={v.key} role="row" aria-rowindex={v.index + 2} className="absolute left-0 flex" style={{ top: HEAD_H + v.start, height: ROW_H, width: NUM_W + cv.getTotalSize() }}>
                  <div role="rowheader" className={cx("sticky left-0 z-10 flex items-center justify-end border-b border-r border-line bg-app pr-2 text-ink-3", v.index === active.vr && "bg-selected text-ink")} style={{ width: NUM_W }}>
                    {r + 1}
                  </div>
                  {cv.getVirtualItems().map((c) => {
                    const cell = row?.[c.index] ?? null;
                    const on = v.index === active.vr && c.index === active.c;
                    const text = display(cell);
                    return (
                      <div
                        key={c.key}
                        id={`cell-${v.index}-${c.index}`}
                        role="gridcell"
                        aria-colindex={c.index + 2}
                        aria-selected={on}
                        onMouseDown={() => {
                          if (on) return;
                          if (editingRef.current !== null) commitEdit(editingRef.current);
                          setActive({ vr: v.index, c: c.index });
                        }}
                        onDoubleClick={() => editable && setEditing(editText(cell))}
                        title={text.length > 18 ? text : undefined}
                        className={cx(
                          "absolute top-0 truncate border-b border-r border-line-subtle px-1.5 leading-[27px] text-ink",
                          typeof cell?.v === "number" && "text-right tabular-nums",
                          isHead && "font-semibold",
                          cell?.f && "text-[color:var(--syntax-property)]",
                          on && "z-10 shadow-[inset_0_0_0_2px_var(--accent)]",
                        )}
                        style={{ left: NUM_W + c.start, width: c.size, height: ROW_H }}
                      >
                        {on && editing !== null ? (
                          <input
                            autoFocus
                            aria-label={`Edit cell ${address}`}
                            value={editing}
                            onChange={(e) => setEditing(e.target.value)}
                            onBlur={() => editingRef.current !== null && commitEdit(editingRef.current)}
                            onKeyDown={(e) => {
                              e.stopPropagation();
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
                            className="absolute inset-0 bg-surface px-1.5 text-left text-ink outline-none"
                          />
                        ) : (
                          text
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {book.sheets.length > 1 ? (
          <div role="group" aria-label="Sheets" className="flex shrink-0 gap-0.5 overflow-x-auto border-t border-line-subtle bg-app px-2 py-1">
            {book.sheets.map((s, i) => (
              <ToolbarToggle
                key={s.name}
                pressed={i === sheetIndex}
                onClick={() => {
                  setSheetIndex(i);
                  setActive({ vr: 0, c: 0 });
                  setEditing(null);
                }}
              >
                {s.name}
              </ToolbarToggle>
            ))}
          </div>
        ) : null}
      </div>
    </ViewerFrame>
  );
}
