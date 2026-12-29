"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, NameText, Segmented, Tooltip, useToast } from "@crate/ui";
import { ExternalLink, FileSpreadsheet, Loader2, Plus, ReceiptText, RotateCcw, Square, Trash2, TriangleAlert, WalletCards } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { readableByAi } from "@/lib/ai/readable";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { entryOf, useMoney } from "@/components/money/use-money";
import { useShell } from "@/components/shell/shell-context";
import { AiError, aiReady, seesPictures } from "@/lib/ai/ai";
import { billByCrate, billsBook, BILL_COLUMNS, dateOf, markTwice, moneyOf, ownColumns, PRESETS, rowsByAi, toCheck, type BillCell, type BillRow, type Column } from "@/lib/ai/bills";
import type { Proof } from "@/lib/canvas/model";
import { sortInto } from "@/lib/money/groups";
import { statementLines } from "@/lib/money/read-file";
import { readStatement, type Paid } from "@/lib/money/statement";
import { fileHref } from "@/lib/places";
import { dayKey } from "@/lib/planner/model";
import { SITE_URL } from "@/lib/seo";
import { makeStore } from "@/lib/store";
import { AiNote, DropFiles, Progress, useProof, useStartFiles } from "./parts";

interface Paper {
  id: string;
  name: string;
  state: "waiting" | "reading" | "done" | "error";
  note?: string;
}
interface Work {
  preset: string;
  own: string;
  columns: readonly Column[];
  papers: Paper[];
  rows: BillRow[];
  statement: (Paid & { file: string; fileId: string })[];
  busy: boolean;
  /** The free messages ran out, or the key stopped working. */
  problem: string | null;
}
const EMPTY: Work = { preset: "bills", own: "", columns: BILL_COLUMNS, papers: [], rows: [], statement: [], busy: false, problem: null };
/** Kept outside the page, so reading goes on while you look at something else. */
const work = makeStore<Work>(EMPTY);
let stopper: AbortController | null = null;

const canUse = (f: FileRecord) => f.formatId !== "canvas" && readableByAi(f);
const proofOf = (r: BillRow, c: BillCell): Proof | null => (c.spot ? { id: r.file.id, name: r.file.name, ...(c.spot.page ? { page: c.spot.page } : {}), ...(c.spot.text ? { text: c.spot.text } : {}), quote: c.quote ?? c.text } : null);
/** In the Mac app and in test copies, links still lead to the real site. */
const linkTo = (id: string) => `${/^https:/.test(location.origin) && !location.origin.includes("localhost") ? location.origin : SITE_URL}${fileHref(id)}`;

/** The total stays in view while the rest of the row scrolls. */
const END = "sticky right-0 z-[1] bg-raised shadow-[-1px_0_0_var(--border-subtle)]";

export default function BillsJob() {
  const w = work.use();
  const { createFile, getBytes, snapshot } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const toast = useToast();
  const ai = useAi();
  const read = useReadings();
  const money = useMoney();
  const { proof, show, close, pane } = useProof();
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const start = useStartFiles();
  const files = useRef(snapshot.files);
  useEffect(() => {
    files.current = snapshot.files;
  });
  const bills = w.preset === "bills";

  const go = async (more: readonly FileRecord[] = []) => {
    if (work.get().busy || !requireAccount("extract")) return;
    const settings = ai.settings;
    const withAi = aiReady(settings).ok;
    if (!withAi && !bills && !(await ai.start())) return;
    const have = new Set(work.get().papers.map((p) => p.id));
    work.set((x) => ({ ...x, busy: true, problem: null, papers: [...x.papers.map((p) => (p.state === "error" ? { ...p, state: "waiting" as const, note: undefined } : p)), ...more.filter((f) => !have.has(f.id)).map((f) => ({ id: f.id, name: f.name, state: "waiting" as const }))] }));
    const mine = new AbortController();
    stopper = mine;
    const today = dayKey(new Date());
    const put = (id: string, p: Partial<Paper>) => work.set((x) => ({ ...x, papers: x.papers.map((q) => (q.id === id ? { ...q, ...p } : q)) }));
    try {
      for (;;) {
        const next = work.get().papers.find((p) => p.state === "waiting");
        if (!next || mine.signal.aborted) break;
        put(next.id, { state: "reading" });
        const { preset, columns } = work.get();
        try {
          const file = files.current.find((f) => f.id === next.id);
          if (!file) throw new Error("This file isn't in Crate any more.");
          // A bank statement is read by Crate itself, line by line, and gets a page of its own.
          if (preset === "bills" && ["pdf", "csv", "xlsx", "xls"].includes(file.formatId)) {
            const blob = await getBytes(file);
            const s = blob ? await statementLines(file.name, blob).then((l) => readStatement(l, today), () => null) : null;
            const isOne = s && s.list.length >= 3 && (file.formatId !== "pdf" || /statement|passbook|account/i.test(`${file.name} ${(await read(file.id)).lines.slice(0, 30).map((l) => l.text).join(" ")}`));
            if (isOne) {
              work.set((x) => ({ ...x, statement: [...x.statement.filter((p) => p.fileId !== file.id), ...s.list.map((p) => ({ ...p, file: file.name, fileId: file.id }))] }));
              put(next.id, { state: "done", note: `A statement: ${s.list.length} payments, on a sheet of their own.` });
              continue;
            }
          }
          const r = await read(file.id);
          mine.signal.throwIfAborted();
          const seen = seesPictures(settings) ? r : { ...r, picture: undefined };
          const reading = r.kind === "sheet" ? { ...seen, lines: r.book!.sheets.flatMap((s) => s.rows.map((row, i) => ({ n: i + 1, text: row.flatMap((c) => (c && c.v !== null ? [String(c.v)] : [])).join("  ") }))).filter((l) => l.text), kind: "lines" as const } : seen;
          if (!reading.lines.length && !(withAi && reading.picture)) throw new Error("No words found in it. If it's a scan, turn on OCR in Settings, AI.");
          const got = withAi ? await rowsByAi(settings, reading, columns, today, mine.signal) : { rows: billByCrate(reading, today) };
          work.set((x) => ({ ...x, rows: markTwice([...x.rows.filter((b) => b.file.id !== file.id), ...got.rows]) }));
          put(next.id, got.rows.length ? { state: "done" } : { state: "error", note: "Nothing for this table was found in it." });
        } catch (e) {
          if (mine.signal.aborted) {
            put(next.id, { state: "waiting" });
            break;
          }
          put(next.id, { state: "error", note: e instanceof Error ? e.message : String(e) });
          // No use trying the rest until this is settled.
          if (e instanceof AiError && (e.kind === "limit" || e.kind === "setup")) {
            work.set((x) => ({ ...x, problem: e.message }));
            break;
          }
        }
      }
    } finally {
      if (stopper === mine) stopper = null;
      work.set((x) => ({ ...x, busy: false }));
    }
  };

  // Started from a file or a selection: those are the bills.
  const began = useRef("");
  const run = useRef(go);
  useEffect(() => {
    run.current = go;
  });
  useEffect(() => {
    const key = start.map((f) => f.id).join();
    if (!key || began.current === key) return;
    began.current = key;
    const t = window.setTimeout(() => {
      if (!work.get().busy && !start.every((f) => work.get().papers.some((p) => p.id === f.id))) void run.current(start.filter(canUse));
    }, 0);
    return () => window.clearTimeout(t);
  }, [start]);

  const edit = (id: string, col: Column, text: string) =>
    work.set((x) => ({ ...x, rows: markTwice(x.rows.map((r) => (r.id === id ? { ...r, cells: { ...r.cells, [col.id]: { ...r.cells[col.id], text, state: text.trim() ? "mine" : "none", why: undefined } } } : r))) }));
  const fine = (id: string, col: string) => work.set((x) => ({ ...x, rows: x.rows.map((r) => (r.id === id ? { ...r, cells: { ...r.cells, [col]: { ...r.cells[col]!, state: "mine", why: undefined } } } : r)) }));

  const save = async () => {
    setSaving(true);
    try {
      const { writeBook, mimeFor } = await import("@/lib/sheets/book");
      const book = billsBook(w.columns, w.rows, { bills, link: linkTo, statement: w.statement });
      const first = files.current.find((f) => f.id === w.papers[0]?.id);
      const made = await createFile(`${bills ? "Bills" : "Papers"} ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.xlsx`, first?.folderId ?? null, new Blob([writeBook(book, null, "xlsx")], { type: mimeFor.xlsx }));
      navigate(fileHref(made.id));
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't save the sheet.", tone: "danger" });
    } finally {
      setSaving(false);
    }
  };
  const toMoney = async () => {
    const list = w.rows.flatMap((r) => {
      const amount = moneyOf(r.cells.total?.text ?? "");
      const d = dateOf(r.cells.date?.text ?? "");
      if (!amount || amount <= 0 || r.notes.some((n) => n.startsWith("Looks like the same"))) return [];
      const shop = r.cells.seller?.text ?? "";
      const place = sortInto(`${shop} ${r.cells.what?.text ?? ""}`, shop);
      const day = d === null ? dayKey(new Date()) : new Date(Date.UTC(1899, 11, 30) + d * 86_400_000).toISOString().slice(0, 10);
      return [entryOf({ date: day, type: "Spent", category: place.category, sub: place.sub, shop, amount: Math.round(amount * 100), note: r.cells.what?.text ?? "" }, "Bill", r.file.name)];
    });
    const already = list.filter((n) => money.entries.some((e) => e.date === n.date && e.amount === n.amount && (e.shop === n.shop || e.bill === n.bill)));
    const fresh = list.filter((n) => !already.includes(n));
    if (!fresh.length) return toast.show({ message: already.length ? "These are in Money already." : "No bill here has a total yet." });
    await money.add(...fresh);
    toast.show({ message: `${fresh.length} added to Money${already.length ? `, ${already.length} were there already` : ""}.`, action: { label: "Undo", onClick: () => void money.takeBack(fresh) } });
  };

  const check = toCheck(w.rows);
  const done = w.papers.filter((p) => p.state === "done" || p.state === "error").length;
  const left = w.papers.filter((p) => p.state === "waiting" || p.state === "error").length;
  const failed = w.papers.filter((p) => p.state === "error");
  const totalOf = (c: Column) => w.rows.reduce((n, r) => n + (moneyOf(r.cells[c.id]?.text ?? "") ?? 0), 0);

  if (!w.papers.length)
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="What are they?"
            value={w.preset}
            onValueChange={(preset) => work.set((x) => ({ ...x, preset, columns: PRESETS.find((p) => p.id === preset)?.columns ?? ownColumns(x.own.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20)) }))}
            options={[...PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: "own", label: "My own columns" }]}
          />
        </div>
        {w.preset === "own" ? (
          <label className="block max-w-[640px]">
            <span className="mb-1 block text-xs font-medium text-ink-2">Columns, with commas between them</span>
            <input className={inputClass} value={w.own} placeholder="Student name, Roll no., Marks, Date" onChange={(e) => work.set((x) => ({ ...x, own: e.target.value, columns: ownColumns(e.target.value.split(",").map((s) => s.trim()).filter((s, i, all) => s && all.indexOf(s) === i).slice(0, 20)) }))} />
          </label>
        ) : (
          <p className="text-xs text-ink-3">Columns: {w.columns.map((c) => c.label).join(", ")}</p>
        )}
        {w.columns.length ? (
          <DropFiles many accept={canUse} icon={<ReceiptText size={22} aria-hidden />} title={bills ? "Drop your bills here" : "Drop the papers here"} note={bills ? "PDFs, photos, scans and bank statements, all at once. Each becomes a row, and every value opens the bill at the place it came from." : "Each paper becomes a row, and every value opens the paper at the place it came from."} action={bills ? "Choose bills" : "Choose papers"} onFiles={(f) => void go(f)} />
        ) : null}
        <AiNote without={bills ? "Crate reads the seller, date, tax and total by itself. An AI reads messy bills better." : "This one needs an AI to read the papers."} />
      </div>
    );

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="min-w-0 flex-1 text-sm text-ink">
            {w.busy ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" />
                Reading {Math.min(done + 1, w.papers.length)} of {w.papers.length}
              </span>
            ) : (
              <>
                <strong className="font-semibold">
                  {w.rows.length} {bills ? (w.rows.length === 1 ? "bill" : "bills") : w.rows.length === 1 ? "row" : "rows"}
                </strong>
                {w.statement.length ? `, ${w.statement.length} payments from statements` : ""}
                {check ? <span className="text-warn"> · {check} to check</span> : w.rows.length ? <span className="text-ok"> · all found in the papers</span> : null}
              </>
            )}
          </p>
          {w.busy ? (
            <Button size="sm" icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={() => stopper?.abort()}>
              Stop
            </Button>
          ) : (
            <>
              {left ? (
                <Button size="sm" icon={<RotateCcw size={13} aria-hidden />} onClick={() => void go()}>
                  {failed.length === left ? "Try again" : `Read ${left} more`}
                </Button>
              ) : null}
              <Button size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => setAdding(true)}>
                Add more
              </Button>
              {bills && w.rows.length ? (
                <Button size="sm" icon={<WalletCards size={14} aria-hidden />} onClick={() => void toMoney()}>
                  Add to Money
                </Button>
              ) : null}
              <Button size="sm" variant="primary" disabled={saving || !(w.rows.length || w.statement.length)} icon={saving ? <Loader2 size={13} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FileSpreadsheet size={14} aria-hidden />} onClick={() => void save()}>
                Make the Excel sheet
              </Button>
            </>
          )}
        </div>
        {w.busy ? <Progress done={done} of={w.papers.length} label="Papers read" /> : null}
        {w.problem ? (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
            <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" />
            {w.problem} What&apos;s read so far is kept.
          </p>
        ) : null}

        {w.rows.length ? (
          <div className="crate-solid overflow-x-auto rounded-xl border border-line-subtle bg-raised">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-ink-2">
                  <th scope="col" className="sticky left-0 z-[1] bg-raised px-3 py-2 font-medium">
                    {bills ? "Bill" : "File"}
                  </th>
                  {w.columns.map((c) => (
                    <th key={c.id} scope="col" className={cx("whitespace-nowrap px-1 py-2 font-medium", c.kind === "money" && "pr-3 text-right", c.id === "total" && END)}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {w.rows.map((r) => (
                  <tr key={r.id} className="group border-b border-line-subtle last:border-b-0">
                    <th scope="row" className="sticky left-0 z-[1] max-w-[190px] bg-raised px-3 py-1 text-left font-normal">
                      <span className="flex items-center gap-1">
                        <button type="button" onClick={() => show({ id: r.file.id, name: r.file.name, quote: r.notes[0] ?? "The whole bill", page: 1 })} className="flex min-w-0 items-center rounded-xs text-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
                          <NameText name={r.file.name} className="max-w-[140px]" />
                        </button>
                        <IconButton label={`Remove this row (${r.file.name})`} size="xs" className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" onClick={() => work.set((x) => ({ ...x, rows: markTwice(x.rows.filter((y) => y.id !== r.id)) }))}>
                          <Trash2 size={12} aria-hidden />
                        </IconButton>
                      </span>
                      {r.notes.map((n) => (
                        <p key={n} className="mt-0.5 max-w-[180px] text-2xs leading-[1.4] text-warn">
                          {n}
                        </p>
                      ))}
                    </th>
                    {w.columns.map((c) => {
                      const x = r.cells[c.id] ?? { text: "", state: "none" as const };
                      const p = proofOf(r, x);
                      const input = (
                        <input
                          aria-label={`${c.label}, ${r.file.name}${x.state === "look" ? `. Check: ${x.why}` : ""}`}
                          value={x.text}
                          placeholder="–"
                          onChange={(e) => edit(r.id, c, e.target.value)}
                          onFocus={() => p && show(p)}
                          onKeyDown={(e) => e.key === "Enter" && x.state === "look" && fine(r.id, c.id)}
                          style={{ width: `${Math.max(c.kind === "text" ? 8 : 9, Math.min(28, x.text.length + 2))}ch` }}
                          className={cx("h-8 min-w-full rounded-sm border bg-transparent px-2 text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-accent", c.kind === "money" && "text-right tabular-nums", x.state === "look" ? "border-warn/50 bg-warn/10" : "border-transparent hover:border-line")}
                        />
                      );
                      return (
                        <td key={c.id} className={cx("px-0.5 py-1", c.id === "total" && END)}>
                          {x.state === "look" ? <Tooltip content={`${x.why} Press Enter if it's right.`}>{input}</Tooltip> : input}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              {w.columns.some((c) => c.kind === "money") && w.rows.length > 1 ? (
                <tfoot>
                  <tr className="border-t border-line text-ink">
                    <th scope="row" className="sticky left-0 z-[1] bg-raised px-3 py-2 text-left text-xs font-medium text-ink-2">
                      Added up by Crate
                    </th>
                    {w.columns.map((c) => (
                      <td key={c.id} className={cx("px-2.5 py-2 text-right font-semibold tabular-nums", c.id === "total" && END)}>
                        {c.kind === "money" ? totalOf(c).toLocaleString("en-IN", { minimumFractionDigits: 2 }) : ""}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        ) : null}

        <ul className="space-y-1 text-xs">
          {w.papers
            .filter((p) => p.state === "error" || p.note)
            .map((p) => (
              <li key={p.id} className={p.state === "error" ? "text-warn" : "text-ink-2"}>
                <button type="button" onClick={() => navigate(fileHref(p.id))} className="inline-flex items-center gap-1 rounded-xs font-medium outline-none hover:underline focus-visible:shadow-focus">
                  {p.name} <ExternalLink size={10} aria-hidden />
                </button>{" "}
                {p.note}
              </li>
            ))}
        </ul>
        {!w.busy ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-3">Press a value to see it on the bill. Type over it to correct it.</p>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                close();
                began.current = start.map((f) => f.id).join();
                work.set((x) => ({ ...EMPTY, preset: x.preset, own: x.own, columns: x.columns }));
                if (start.length) navigate("/app/tools/?t=bills");
              }}
            >
              Start again
            </Button>
          </div>
        ) : null}
        <AiNote without="Read by Crate alone. An AI reads messy bills better." />
      </div>
      {proof ? pane : null}
      {adding ? <PickFiles title={bills ? "Add bills" : "Add papers"} many accept={canUse} action="Add" onPick={(f) => void go(f)} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
