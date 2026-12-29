"use client";

import { Button, cx, IconButton, inputClass, Tooltip, useToast } from "@crate/ui";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Code2, Eye, FileSpreadsheet, Loader2, Search, Sparkles, Square, Table2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useStopper } from "@/components/jobs/parts";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { askDatabase, Database, justAsks, pageSql, quoted, rowsSheet, type Rows, type Table, type Value } from "@/lib/database/database";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { mimeFor, writeBook } from "@/lib/sheets/book";
import { makeBook } from "@/lib/sheets/make";
import { ViewerError, type ViewerProps } from "./frame";
import { ViewerSkeleton } from "./skeleton";

const PAGE = 100;
const MOST = 100_000;

interface Shown {
  title: string;
  note: string;
  sql: string;
  rows: Rows;
}

/** A SQLite database: its tables, page by page, and questions worked out by running a query on this device. */
export default function DatabaseViewer({ file, blob }: ViewerProps) {
  const [db, setDb] = useState<Database | { error: string } | null>(null);
  useEffect(() => {
    let gone = false;
    let mine: Database | null = null;
    Database.open(blob).then(
      (d) => {
        mine = d;
        if (gone) d.close();
        else setDb(d);
      },
      (e: unknown) => !gone && setDb({ error: describeError(e) }),
    );
    return () => {
      gone = true;
      mine?.close();
    };
  }, [blob]);
  if (!db) return <ViewerSkeleton label="Opening the database…" />;
  if ("error" in db) return <ViewerError file={file} title="This database couldn't be opened">{db.error}</ViewerError>;
  if (!db.tables.length) return <ViewerError file={file} title="This database is empty">There are no tables in it.</ViewerError>;
  return <Inside db={db} file={file} />;
}

function Inside({ db, file }: { db: Database; file: ViewerProps["file"] }) {
  const { createFile } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const toast = useToast();
  const ai = useAi();
  const { busy, run, stop } = useStopper();
  const [at, setAt] = useState(() => db.tables.find((t) => t.count > 0)?.name ?? db.tables[0]!.name);
  const [asked, setAsked] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const table = db.tables.find((t) => t.name === at)!;

  const ask = () =>
    run(async (signal) => {
      if (!asked.trim() || !requireAccount("ask")) return;
      const s = await ai.start();
      if (!s) return;
      setProblem(null);
      try {
        const got = await askDatabase(s, db, asked, signal);
        setShown(got);
        setCode(null);
      } catch (e) {
        if (!signal.aborted) setProblem(describeError(e));
      }
    });
  const runCode = () =>
    run(async () => {
      const sql = justAsks(code ?? "");
      setProblem(null);
      try {
        if (!sql) throw new Error("Write one SELECT. The database can be read here, not changed.");
        setShown({ title: "Your query", note: "", sql, rows: await db.run(sql, 5000) });
      } catch (e) {
        setProblem(describeError(e));
      }
    });
  const save = async (name: string, get: () => Promise<Rows>) => {
    if (!requireAccount("create")) return;
    setSaving(true);
    try {
      const rows = await get();
      const made = await createFile(`${file.name.replace(/\.[^.]+$/, "")} – ${name.replace(/[/\\:]/g, " ").slice(0, 60)}.xlsx`, file.folderId, new Blob([writeBook(makeBook(rowsSheet(name, rows)), null, "xlsx") as BlobPart], { type: mimeFor.xlsx }));
      if (rows.more) toast.show({ message: `It's a long table, so the first ${MOST.toLocaleString()} rows were saved.` });
      navigate(fileHref(made.id));
    } catch (e) {
      toast.show({ message: `It couldn't be saved. ${describeError(e)}`, tone: "danger" });
    }
    setSaving(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <form
        className="flex shrink-0 items-center gap-2 border-b border-line-subtle bg-raised px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void ask();
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Sparkles size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-accent" />
          <input aria-label="Ask about these tables" value={asked} maxLength={1000} onChange={(e) => setAsked(e.target.value)} placeholder="Ask, like “total sales for each city this year”" className={cx(inputClass, "pl-8")} />
        </div>
        {busy ? (
          <Button icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="primary" disabled={!asked.trim()}>
            Ask
          </Button>
        )}
        <Tooltip content="Write the query yourself">
          <IconButton label="Write SQL" aria-pressed={code !== null} onClick={() => setCode(code === null ? (shown?.sql ?? `SELECT * FROM ${quoted(at)} LIMIT 100`) : null)}>
            <Code2 size={15} aria-hidden />
          </IconButton>
        </Tooltip>
      </form>
      {code !== null ? (
        <div className="flex shrink-0 items-start gap-2 border-b border-line-subtle bg-sunken px-3 py-2">
          <textarea
            aria-label="SQL query"
            autoFocus
            spellCheck={false}
            rows={Math.min(8, Math.max(2, code.split("\n").length))}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void runCode();
              }
            }}
            className={cx(inputClass, "h-auto flex-1 resize-y py-2 font-mono text-xs")}
          />
          <Button size="sm" disabled={busy} onClick={() => void runCode()}>
            Run
          </Button>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="shrink-0 border-b border-line-subtle bg-warn/10 px-3 py-2 text-sm text-ink">
          {problem}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <nav aria-label="Tables" className="w-[200px] shrink-0 overflow-y-auto border-r border-line-subtle p-2 max-md:flex max-md:w-full max-md:gap-1 max-md:overflow-x-auto max-md:border-b max-md:border-r-0">
          {db.tables.map((t) => (
            <button
              key={t.name}
              type="button"
              aria-current={!shown && t.name === at ? "true" : undefined}
              onClick={() => {
                setAt(t.name);
                setShown(null);
              }}
              className={cx("flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none focus-visible:shadow-focus max-md:w-auto max-md:shrink-0", !shown && t.name === at ? "bg-accent/12 font-medium text-accent" : "text-ink hover:bg-hover")}
            >
              {t.view ? <Eye size={13} aria-hidden className="shrink-0 text-ink-3" /> : <Table2 size={13} aria-hidden className="shrink-0 text-ink-3" />}
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="text-xs tabular-nums text-ink-3">{t.count.toLocaleString()}</span>
            </button>
          ))}
        </nav>
        {shown ? (
          <section aria-label="Answer" className="flex min-w-0 flex-1 flex-col">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle px-3 py-2">
              <div className="min-w-0 flex-1">
                <h3 className="text-md font-semibold tracking-[-0.01em] text-ink">{shown.title}</h3>
                {shown.note ? <p className="text-xs text-ink-2">{shown.note}</p> : null}
              </div>
              {code === null ? (
                <Button size="sm" variant="ghost" icon={<Code2 size={13} aria-hidden />} onClick={() => setCode(shown.sql)}>
                  How it was worked out
                </Button>
              ) : null}
              <Button size="sm" disabled={saving || !shown.rows.rows.length} icon={<FileSpreadsheet size={13} aria-hidden />} onClick={() => void save(shown.title, () => Promise.resolve(shown.rows))}>
                Save as Excel
              </Button>
              <IconButton label="Back to the table" size="sm" onClick={() => setShown(null)}>
                <X size={14} aria-hidden />
              </IconButton>
            </header>
            <Grid rows={shown.rows} />
            <p className="shrink-0 border-t border-line-subtle px-3 py-2 text-xs text-ink-2">
              {shown.rows.rows.length.toLocaleString()} {shown.rows.rows.length === 1 ? "row" : "rows"}
              {shown.rows.more ? ", and there are more" : ""}. Worked out on this device from the whole database.
            </p>
          </section>
        ) : (
          <TableView key={table.name} db={db} table={table} saving={saving} onSave={() => void save(table.name, () => db.run(`SELECT * FROM ${quoted(table.name)}`, MOST))} />
        )}
      </div>
    </div>
  );
}

function TableView({ db, table, saving, onSave }: { db: Database; table: Table; saving: boolean; onSave: () => void }) {
  const [find, setFind] = useState("");
  const [look, setLook] = useState({ find: "", by: null as string | null, down: false, from: 0 });
  const [got, setGot] = useState<Rows | { error: string } | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setLook((l) => (l.find === find ? l : { ...l, find, from: 0 })), 250);
    return () => window.clearTimeout(t);
  }, [find]);
  useEffect(() => {
    let gone = false;
    const { sql, params } = pageSql(table, { ...look, size: PAGE + 1 });
    db.run(sql, PAGE, params).then(
      (r) => !gone && setGot(r),
      (e: unknown) => !gone && setGot({ error: describeError(e) }),
    );
    return () => {
      gone = true;
    };
  }, [db, table, look]);
  const rows = got && "rows" in got ? got : null;
  return (
    <section aria-label={table.name} className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-line-subtle px-3 py-2">
        <h3 className="min-w-0 flex-1 truncate text-md font-semibold tracking-[-0.01em] text-ink">{table.name}</h3>
        <div className="relative w-[200px] max-md:w-[140px]">
          <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input aria-label={`Search in ${table.name}`} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search this table" className={cx(inputClass, "h-8 pl-7 text-sm")} />
        </div>
        <Button size="sm" disabled={saving || !table.count} icon={saving ? <Loader2 size={13} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FileSpreadsheet size={13} aria-hidden />} onClick={onSave}>
          Save as Excel
        </Button>
      </header>
      {got && "error" in got ? <p className="p-4 text-sm text-warn">{table.problem ?? got.error}</p> : rows ? <Grid rows={rows} from={look.from} by={look.by} down={look.down} onSort={(c) => setLook((l) => ({ ...l, from: 0, by: l.by === c && l.down ? null : c, down: l.by === c ? !l.down : false }))} /> : <div className="flex-1" />}
      <footer className="flex shrink-0 items-center gap-2 border-t border-line-subtle px-3 py-1.5 text-xs text-ink-2">
        <span className="flex-1 tabular-nums">{rows?.rows.length ? `Rows ${(look.from + 1).toLocaleString()} to ${(look.from + rows.rows.length).toLocaleString()}${look.find.trim() ? "" : ` of ${table.count.toLocaleString()}`}` : rows ? (look.find.trim() ? "Nothing matches" : "No rows") : ""}</span>
        <IconButton label="Rows before" size="sm" disabled={!look.from} onClick={() => setLook((l) => ({ ...l, from: Math.max(0, l.from - PAGE) }))}>
          <ChevronLeft size={14} aria-hidden />
        </IconButton>
        <IconButton label="Rows after" size="sm" disabled={!rows?.more} onClick={() => setLook((l) => ({ ...l, from: l.from + PAGE }))}>
          <ChevronRight size={14} aria-hidden />
        </IconButton>
      </footer>
    </section>
  );
}

function Grid({ rows, from = 0, by, down, onSort }: { rows: Rows; from?: number; by?: string | null; down?: boolean; onSort?: (column: string) => void }) {
  // A column of numbers lines up on the right.
  const right = useMemo(() => rows.columns.map((_, i) => rows.rows.some((r) => typeof r[i] === "number") && rows.rows.every((r) => r[i] === null || typeof r[i] === "number")), [rows]);
  return (
    <div tabIndex={0} role="region" aria-label="Rows" className="min-h-0 flex-1 overflow-auto outline-none focus-visible:shadow-focus">
      <table className="border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-20 border-b border-r border-line-subtle bg-sunken px-2 py-1.5" aria-label="Row" />
            {rows.columns.map((c, i) => (
              <th key={i} aria-sort={by === c ? (down ? "descending" : "ascending") : undefined} className={cx("sticky top-0 z-10 whitespace-nowrap border-b border-r border-line-subtle bg-sunken px-3 py-1.5 font-medium text-ink", right[i] ? "text-right" : "text-left")}>
                {onSort ? (
                  <button type="button" onClick={() => onSort(c)} className="inline-flex items-center gap-1 rounded-xs outline-none hover:text-accent focus-visible:shadow-focus">
                    {c}
                    {by === c ? down ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden /> : null}
                  </button>
                ) : (
                  c
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.rows.slice(0, 1000).map((r, y) => (
            <tr key={y} className="hover:bg-hover">
              <td className="sticky left-0 border-b border-r border-line-subtle bg-sunken px-2 py-1 text-right text-xs tabular-nums text-ink-3">{(from + y + 1).toLocaleString()}</td>
              {r.map((v, x) => (
                <td key={x} title={typeof v === "string" && v.length > 60 ? v.slice(0, 1000) : undefined} className={cx("max-w-[360px] truncate border-b border-r border-line-subtle px-3 py-1", right[x] ? "text-right tabular-nums" : "", v === null ? "text-ink-3" : "text-ink")}>
                  {show(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.rows.length > 1000 ? <p className="sticky left-0 px-3 py-2 text-xs text-ink-2">The first 1,000 are shown. Save as Excel to have them all.</p> : null}
    </div>
  );
}
const show = (v: Value) => (v === null ? "empty" : typeof v === "string" ? v.slice(0, 400) : String(v));
