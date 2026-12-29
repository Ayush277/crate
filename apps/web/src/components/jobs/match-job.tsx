"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, Segmented, useToast } from "@crate/ui";
import { ArrowLeftRight, Check, CircleHelp, FileSpreadsheet, Landmark, Link2, Loader2, MessageCircle, Plus, ReceiptText, RotateCcw, Square, TriangleAlert, Unlink, WalletCards } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useMoney } from "@/components/money/use-money";
import { useShell } from "@/components/shell/shell-context";
import { AiError } from "@/lib/ai/ai";
import { dateOf, moneyOf, type BillRow } from "@/lib/ai/bills";
import { readableByAi } from "@/lib/ai/readable";
import type { Proof } from "@/lib/canvas/model";
import { sortInto } from "@/lib/money/groups";
import { matchBills, type MatchBill, type Pair } from "@/lib/money/match";
import { fileHref } from "@/lib/places";
import { addDays, dayKey, parseDay } from "@/lib/planner/model";
import type { Cell } from "@/lib/sheets/book";
import { makeBook, makeSheet, rupees } from "@/lib/sheets/make";
import { plainDate } from "@/lib/sheets/table";
import { makeStore } from "@/lib/store";
import { AiNote, DropFiles, Progress, useProof } from "./parts";
import { useReadBill, type StatementRow } from "./use-read-bill";

interface Paper {
  id: string;
  name: string;
  is: "bank" | "bill";
  state: "waiting" | "reading" | "done" | "error";
  note?: string;
}
interface Work {
  way: "pay" | "send";
  papers: Paper[];
  rows: BillRow[];
  statement: (StatementRow & { id: string })[];
  /** Pairs the person made, and ones they took apart. */
  made: { bill: string; pay: string }[];
  apart: string[];
  /** Pairs they looked at, and payments that need no bill. */
  fine: string[];
  noNeed: string[];
  busy: boolean;
  problem: string | null;
}
const EMPTY: Work = { way: "pay", papers: [], rows: [], statement: [], made: [], apart: [], fine: [], noNeed: [], busy: false, problem: null };
/** Kept outside the page, so reading goes on while you look at something else. */
const work = makeStore<Work>(EMPTY);
const stopper = makeStore<AbortController | null>(null);

const canBill = (f: FileRecord) => f.formatId !== "canvas" && readableByAi(f);
const canBank = (f: FileRecord) => ["pdf", "csv", "xlsx", "xls"].includes(f.formatId);
const isoOf = (text: string) => ((d) => (d === null ? null : new Date(Date.UTC(1899, 11, 30) + d * 86_400_000).toISOString().slice(0, 10)))(dateOf(text));
const billOf = (r: BillRow): MatchBill => {
  const at = (k: string) => r.cells[k]?.text ?? "";
  const paise = (k: string) => ((n) => (n === null ? null : Math.round(n * 100)))(moneyOf(at(k)));
  return { id: r.id, seller: at("seller"), number: at("number"), date: at("date") ? isoOf(at("date")) : null, amount: paise("total") ?? 0, before: paise("before") };
};
const rs = (paise: number) => (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
const day = (d: string | null) => (d ? parseDay(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" }) : "No date");
const keyOf = (p: Pick<Pair, "bills" | "pays">) => `${p.bills.join("+")}=${p.pays.join("+")}`;

function Choose({ label, from, onPick }: { label: string; from: { id: string; name: string; amount: number }[]; onPick: (id: string) => void }) {
  return (
  <Menu>
    <MenuTrigger asChild>
      <Button size="sm" variant="ghost" disabled={!from.length} icon={<Link2 size={13} aria-hidden />}>
        {label}
      </Button>
    </MenuTrigger>
    <MenuContent align="end" className="max-h-[320px] overflow-y-auto">
      {from.slice(0, 40).map((x) => (
        <MenuItem key={x.id} onSelect={() => onPick(x.id)}>
          <span className="flex w-[260px] gap-3">
            <span className="min-w-0 flex-1 truncate">{x.name}</span>
            <span className="tabular-nums text-ink-2">{rs(x.amount)}</span>
          </span>
        </MenuItem>
      ))}
    </MenuContent>
  </Menu>
);
}

type View = "look" | "paired" | "nobill" | "unpaid";

export default function MatchJob() {
  const w = work.use();
  const { createFile, snapshot } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const toast = useToast();
  const ai = useAi();
  const readBill = useReadBill();
  const money = useMoney();
  const { proof, show, close, pane } = useProof();
  const [view, setView] = useState<View | null>(null);
  const [adding, setAdding] = useState<Paper["is"] | null>(null);
  const [saving, setSaving] = useState(false);
  const files = useRef(snapshot.files);
  useEffect(() => {
    files.current = snapshot.files;
  });

  const go = async (is: Paper["is"], more: readonly FileRecord[]) => {
    if (!requireAccount("extract")) return;
    const have = new Set(work.get().papers.map((p) => p.id));
    work.set((x) => ({ ...x, problem: null, papers: [...x.papers.map((p) => (p.state === "error" && !more.length ? { ...p, state: "waiting" as const, note: undefined } : p)), ...more.filter((f) => !have.has(f.id)).map((f) => ({ id: f.id, name: f.name, is, state: "waiting" as const }))] }));
    if (work.get().busy) return;
    work.set((x) => ({ ...x, busy: true }));
    const mine = new AbortController();
    stopper.set(() => mine);
    const settings = ai.settings;
    const today = dayKey(new Date());
    const put = (id: string, p: Partial<Paper>) => work.set((x) => ({ ...x, papers: x.papers.map((q) => (q.id === id ? { ...q, ...p } : q)) }));
    try {
      for (;;) {
        const next = work.get().papers.find((p) => p.state === "waiting");
        if (!next || mine.signal.aborted) break;
        put(next.id, { state: "reading" });
        try {
          const file = files.current.find((f) => f.id === next.id);
          if (!file) throw new Error("This file isn't in Crate any more.");
          const got = await readBill(file, settings, today, mine.signal, { statements: true, surely: next.is === "bank" });
          if ("statement" in got) {
            work.set((x) => ({ ...x, statement: [...x.statement.filter((p) => p.fileId !== file.id), ...got.statement.map((p, i) => ({ ...p, id: `${file.id}:${i}` }))] }));
            put(next.id, { state: "done", is: "bank", ...(got.unsure ? { note: `${got.unsure} payments didn't say whether money went out or came in. They count as money out.` } : {}) });
          } else {
            const rows = got.rows.filter((r) => billOf(r).amount > 0);
            work.set((x) => ({ ...x, rows: [...x.rows.filter((b) => b.file.id !== file.id), ...rows] }));
            put(next.id, rows.length ? { state: "done" } : { state: "error", note: "No total was found on it." });
          }
        } catch (e) {
          if (mine.signal.aborted) {
            put(next.id, { state: "waiting" });
            break;
          }
          put(next.id, { state: "error", note: e instanceof Error ? e.message : String(e) });
          if (e instanceof AiError && (e.kind === "limit" || e.kind === "setup")) {
            work.set((x) => ({ ...x, problem: e.message }));
            break;
          }
        }
      }
    } finally {
      if (stopper.get() === mine) stopper.set(() => null);
      work.set((x) => ({ ...x, busy: false }));
    }
  };

  const bills = useMemo(() => new Map(w.rows.map((r) => [r.id, { row: r, ...billOf(r) }])), [w.rows]);
  const pays = useMemo(() => new Map(w.statement.filter((p) => (p.type === "Spent") === (w.way === "pay")).map((p) => [p.id, p])), [w.statement, w.way]);
  const m = useMemo(() => {
    const made = w.made.filter((x) => bills.has(x.bill) && pays.has(x.pay));
    const own = { bills: new Set(made.map((x) => x.bill)), pays: new Set(made.map((x) => x.pay)) };
    const left = { bills: [...bills.values()].filter((b) => !own.bills.has(b.id)), pays: [...pays.values()].filter((p) => !own.pays.has(p.id)) };
    let got = matchBills(left.bills, left.pays);
    // One that was taken apart stays apart, and what was in it is looked at again without the other.
    const apart = got.pairs.filter((p) => w.apart.includes(keyOf(p)));
    if (apart.length) got = { pairs: got.pairs.filter((p) => !apart.includes(p)), noBill: [...got.noBill, ...apart.flatMap((p) => p.pays.map((id) => ({ id })))], unpaid: [...got.unpaid, ...apart.flatMap((p) => p.bills)] };
    return { ...got, pairs: [...made.map((x): Pair => ({ bills: [x.bill], pays: [x.pay], sure: true, why: "You paired these." })), ...got.pairs], noBill: got.noBill.filter((x) => !w.noNeed.includes(x.id)) };
  }, [bills, pays, w.made, w.apart, w.noNeed]);
  const look = m.pairs.filter((p) => !p.sure && !w.fine.includes(keyOf(p)));
  const settled = m.pairs.filter((p) => !look.includes(p));
  const sum = (list: Iterable<{ amount: number } | undefined>) => [...list].reduce((n, x) => n + (x?.amount ?? 0), 0);
  const now: View = view ?? (look.length ? "look" : m.unpaid.length ? "unpaid" : m.noBill.length ? "nobill" : "paired");
  const both = w.rows.length > 0 && w.statement.length > 0;

  const showBill = (id: string) => {
    const r = bills.get(id)?.row;
    if (!r) return;
    const c = r.cells.total;
    show({ id: r.file.id, name: r.file.name, ...(c?.spot?.page ? { page: c.spot.page } : {}), ...(c?.spot?.text ? { text: c.spot.text } : {}), quote: c?.quote ?? r.file.name });
  };
  const showPay = (id: string) => {
    const p = pays.get(id);
    if (p) show({ id: p.fileId, name: p.file, text: p.line, quote: p.line || rs(p.amount) } satisfies Proof);
  };
  const pair = (bill: string, pay: string) => work.set((x) => ({ ...x, made: [...x.made.filter((y) => y.bill !== bill && y.pay !== pay), { bill, pay }] }));
  const split = (p: Pair) => work.set((x) => ({ ...x, made: x.made.filter((y) => !(p.bills.includes(y.bill) && p.pays.includes(y.pay))), apart: [...x.apart, keyOf(p)] }));

  const toPay = async (id: string) => {
    const b = bills.get(id)!;
    const due = isoOf(b.row.cells.due?.text ?? "") ?? addDays(dayKey(new Date()), 7);
    const name = b.seller || b.row.file.name;
    if (money.settings.bills.some((x) => x.name === name && x.amount === b.amount)) return toast.show({ message: "It's in Money, Bills to pay, already." });
    const place = sortInto(`${name} ${b.row.cells.what?.text ?? ""}`, name);
    try {
      await money.setSettings((s) => ({ ...s, bills: [...s.bills, { id: crypto.randomUUID(), name, amount: b.amount, due, on: Number(due.slice(8)), repeat: "once" as const, category: place.category, sub: place.sub }] }));
      toast.show({ message: `${name} is in Money, Bills to pay, for ${day(due)}.`, action: { label: "Open", onClick: () => navigate("/app/money/") } });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "It couldn't be added.", tone: "danger" });
    }
  };
  const remind = (id: string) => {
    const b = bills.get(id)!;
    const text = `Hello, a small reminder about ${b.number ? `bill ${b.number}` : "our bill"}${b.date ? ` of ${day(b.date)}` : ""} for ${rs(b.amount)}. We haven't seen the payment yet. Could you please check? Thank you.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const save = async () => {
    setSaving(true);
    try {
      const { writeBook, mimeFor } = await import("@/lib/sheets/book");
      const z = rupees();
      const cash = (n: number): Cell => ({ v: n / 100, z });
      const on = (d: string | null): Cell | null => (d ? { v: plainDate(d)!, z: "dd mmm yyyy" } : null);
      const billCells = (b: MatchBill & { row: BillRow }) => [b.seller, b.number, on(b.date), cash(b.amount), b.row.file.name];
      const paired = [...look, ...settled].map((p) => {
        const [bs, ps] = [p.bills.map((x) => bills.get(x)!), p.pays.map((x) => pays.get(x)!)];
        return [bs[0]!.seller, bs.map((b) => b.number).filter(Boolean).join(", "), on(bs[0]!.date), cash(sum(bs)), on(ps[0]!.date), cash(sum(ps)), ps.map((x) => x.line).join(" / "), look.includes(p) ? `Check: ${p.why}` : p.why, bs.map((b) => b.row.file.name).join(", ")];
      });
      const book = makeBook(
        makeSheet("Paired", ["Name", "Bill no.", "Bill date", "Bill amount", "Paid on", "Paid", "On the statement", "Why", "File"], paired),
        makeSheet("No bill", ["Date", "Amount", "On the statement", "Note"], m.noBill.map((x) => ((p) => [on(p.date), cash(p.amount), p.line, x.twice ? "Maybe paid twice" : ""])(pays.get(x.id)!))),
        makeSheet("Not paid", ["Name", "Bill no.", "Bill date", "Amount", "File"], m.unpaid.map((id) => billCells(bills.get(id)!))),
      );
      const made = await createFile(`Bills and bank ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.xlsx`, null, new Blob([writeBook(book, null, "xlsx")], { type: mimeFor.xlsx }));
      navigate(fileHref(made.id));
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't save the sheet.", tone: "danger" });
    }
    setSaving(false);
  };

  const done = w.papers.filter((p) => p.state === "done" || p.state === "error").length;
  const failed = w.papers.filter((p) => p.state === "error" || p.note);
  const side = (is: Paper["is"]) => {
    const list = w.papers.filter((p) => p.is === is);
    const bank = is === "bank";
    if (!list.length)
      return <DropFiles many accept={bank ? canBank : canBill} icon={bank ? <Landmark size={22} aria-hidden /> : <ReceiptText size={22} aria-hidden />} title={bank ? "Bank statement" : w.way === "pay" ? "Bills you got" : "Bills you sent"} note={bank ? "The PDF, Excel or CSV from your bank's site." : "PDFs, photos or scans, as many as you like."} action={bank ? "Choose the statement" : "Choose bills"} onFiles={(f) => void go(is, f)} />;
    return (
      <div className="flex min-h-[72px] items-center gap-3 rounded-xl bg-surface p-4 shadow-1">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">{bank ? <Landmark size={18} aria-hidden /> : <ReceiptText size={18} aria-hidden />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{bank ? `${pays.size} payments ${w.way === "pay" ? "out" : "in"}` : `${w.rows.length} ${w.rows.length === 1 ? "bill" : "bills"}`}</p>
          <p className="truncate text-xs text-ink-2">{list.map((p) => p.name).join(", ")}</p>
        </div>
        <Button size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setAdding(is)}>
          Add
        </Button>
      </div>
    );
  };

  const billSide = (ids: string[]) => (
    <div className="min-w-0 space-y-1">
      {ids.map((id) => {
        const b = bills.get(id)!;
        return (
          <button key={id} type="button" onClick={() => showBill(id)} className="flex w-full items-baseline gap-2 rounded-md text-left outline-none hover:text-accent focus-visible:shadow-focus">
            <ReceiptText size={13} aria-hidden className="shrink-0 translate-y-0.5 text-ink-3" />
            <span className="min-w-0 flex-1 truncate text-sm">{b.seller || b.row.file.name}</span>
            <span className="shrink-0 text-xs text-ink-2">{day(b.date)}</span>
            <span className="w-[92px] shrink-0 text-right text-sm font-medium tabular-nums">{rs(b.amount)}</span>
          </button>
        );
      })}
    </div>
  );
  const paySide = (ids: string[]) => (
    <div className="min-w-0 space-y-1">
      {ids.map((id) => {
        const p = pays.get(id)!;
        return (
          <button key={id} type="button" title={p.line} onClick={() => showPay(id)} className="flex w-full items-baseline gap-2 rounded-md text-left outline-none hover:text-accent focus-visible:shadow-focus">
            <Landmark size={13} aria-hidden className="shrink-0 translate-y-0.5 text-ink-3" />
            <span className="min-w-0 flex-1 truncate text-sm">{p.shop || p.line || "Payment"}</span>
            <span className="shrink-0 text-xs text-ink-2">{day(p.date)}</span>
            <span className="w-[92px] shrink-0 text-right text-sm font-medium tabular-nums">{rs(p.amount)}</span>
          </button>
        );
      })}
    </div>
  );
  /** The nearest amounts first: that's the likely one. */
  const near = <T extends { amount: number }>(list: T[], amount: number) => [...list].sort((a, b) => Math.abs(a.amount - amount) - Math.abs(b.amount - amount));
  const pairRow = (p: Pair, ask: boolean) => (
    <li key={keyOf(p)} className="px-4 py-3">
      <div className="grid items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]">
        {billSide(p.bills)}
        <ArrowLeftRight size={14} aria-hidden className="text-ink-3 max-lg:hidden" />
        {paySide(p.pays)}
        <div className="flex justify-end gap-1">
          {ask ? (
            <Button size="sm" icon={<Check size={13} aria-hidden />} onClick={() => work.set((x) => ({ ...x, fine: [...x.fine, keyOf(p)] }))}>
              Right
            </Button>
          ) : null}
          <IconButton label="Not a pair" size="sm" onClick={() => split(p)}>
            <Unlink size={14} aria-hidden />
          </IconButton>
        </div>
      </div>
      <p className={cx("mt-1 pl-[21px] text-xs", ask ? "text-warn" : "text-ink-2")}>{p.why}</p>
    </li>
  );

  const list = "divide-y divide-line-subtle rounded-xl bg-surface shadow-1";
  const none = (text: string) => <p className="rounded-xl bg-surface px-4 py-8 text-center text-sm text-ink-2 shadow-1">{text}</p>;
  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        <Segmented
          label="Whose bills?"
          value={w.way}
          onValueChange={(way) => work.set((x) => ({ ...x, way }))}
          options={[
            { value: "pay", label: "Bills I pay" },
            { value: "send", label: "Bills I send" },
          ]}
        />
        <div className="grid gap-3 md:grid-cols-2">
          {side("bank")}
          {side("bill")}
        </div>
        {w.busy ? (
          <div className="flex items-center gap-3">
            <Loader2 size={14} aria-hidden className="shrink-0 animate-spin text-accent motion-reduce:animate-none" />
            <Progress done={done} of={w.papers.length} label="Papers read" />
            <Button size="sm" icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={() => stopper.get()?.abort()}>
              Stop
            </Button>
          </div>
        ) : w.papers.some((p) => p.state === "waiting" || p.state === "error") ? (
          <Button size="sm" icon={<RotateCcw size={13} aria-hidden />} onClick={() => void go("bill", [])}>
            Read the rest
          </Button>
        ) : null}
        {w.problem ? (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
            <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" />
            {w.problem} What&apos;s read so far is kept.
          </p>
        ) : null}
        {failed.length ? (
          <ul className="space-y-1 text-xs">
            {failed.map((p) => (
              <li key={p.id} className={p.state === "error" ? "text-warn" : "text-ink-2"}>
                <span className="font-medium">{p.name}</span> {p.note}
              </li>
            ))}
          </ul>
        ) : null}

        {both ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<View>
                label="What to show"
                value={now}
                onValueChange={setView}
                options={[
                  ...(look.length || now === "look" ? [{ value: "look" as const, label: `To check ${look.length}` }] : []),
                  { value: "unpaid", label: `${w.way === "pay" ? "Not paid" : "Not paid to you"} ${m.unpaid.length}` },
                  { value: "nobill", label: `No bill ${m.noBill.length}` },
                  { value: "paired", label: `Paired ${settled.length}` },
                ]}
              />
              <span className="flex-1" />
              <Button size="sm" variant="primary" disabled={saving} icon={saving ? <Loader2 size={13} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FileSpreadsheet size={14} aria-hidden />} onClick={() => void save()}>
                Save as Excel
              </Button>
            </div>
            {now === "look" || now === "paired" ? (
              (now === "look" ? look : settled).length ? (
                <ul className={list}>
                  {(now === "look" ? look : settled).map((p) => pairRow(p, now === "look"))}
                </ul>
              ) : (
                none(now === "look" ? "Nothing left to check." : "No pairs yet.")
              )
            ) : now === "unpaid" ? (
              m.unpaid.length ? (
                <>
                  <p className="text-sm text-ink-2">
                    <strong className="font-semibold text-ink">{rs(sum(m.unpaid.map((id) => bills.get(id))))}</strong> {w.way === "pay" ? "on bills with no payment in this statement." : "you haven't been paid, going by this statement."}
                  </p>
                  <ul className={list}>
                    {m.unpaid.map((id) => (
                      <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
                        <div className="min-w-[260px] flex-1">
                          {billSide([id])}
                        </div>
                        <div className="flex gap-1">
                          <Choose label="Pair" from={near(m.noBill.map((x) => pays.get(x.id)!).map((p) => ({ id: p.id, name: p.shop || p.line, amount: p.amount })), bills.get(id)!.amount)} onPick={(pay) => pair(id, pay)} />
                          {w.way === "pay" ? (
                            <Button size="sm" icon={<WalletCards size={13} aria-hidden />} onClick={() => void toPay(id)}>
                              Bills to pay
                            </Button>
                          ) : (
                            <Button size="sm" icon={<MessageCircle size={13} aria-hidden />} onClick={() => remind(id)}>
                              Remind
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                none("Every bill has a payment.")
              )
            ) : m.noBill.length ? (
              <>
                <p className="text-sm text-ink-2">
                  <strong className="font-semibold text-ink">{rs(sum(m.noBill.map((x) => pays.get(x.id))))}</strong> {w.way === "pay" ? "went out" : "came in"} with no bill here.
                </p>
                <ul className={list}>
                  {m.noBill.map((x) => (
                    <li key={x.id} className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <div className="min-w-[260px] flex-1">
                          {paySide([x.id])}
                        </div>
                        <div className="flex gap-1">
                          <Choose label="Pair" from={near(m.unpaid.map((id) => bills.get(id)!).map((b) => ({ id: b.id, name: b.seller || b.row.file.name, amount: b.amount })), pays.get(x.id)!.amount)} onPick={(bill) => pair(bill, x.id)} />
                          <Button size="sm" variant="ghost" onClick={() => work.set((y) => ({ ...y, noNeed: [...y.noNeed, x.id] }))}>
                            Needs none
                          </Button>
                        </div>
                      </div>
                      {x.twice ? (
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-warn">
                          <CircleHelp size={13} aria-hidden /> Paid twice? The same amount went to {pays.get(x.twice)?.shop || "them"} on {day(pays.get(x.twice)?.date ?? null)}, and that one has a bill.
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              none("Every payment has a bill.")
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-2">Crate pairs them itself by amount, name, bill number and date. Press a line to see it in its paper.</p>
              <Button size="sm" variant="ghost" onClick={() => (close(), setView(null), work.set((x) => ({ ...EMPTY, way: x.way })))}>
                Start again
              </Button>
            </div>
          </>
        ) : null}
        <AiNote without="Crate reads statements and plain bills by itself. An AI reads messy bills better." />
      </div>
      {proof ? pane : null}
      {adding ? <PickFiles title={adding === "bank" ? "Add a statement" : "Add bills"} many accept={adding === "bank" ? canBank : canBill} action="Add" onPick={(f) => void go(adding, f)} onClose={() => setAdding(null)} /> : null}
    </div>
  );
}
