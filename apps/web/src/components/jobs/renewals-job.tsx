"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { BellRing, CalendarPlus, CircleCheck, Download, FileText, Loader2, MoreHorizontal, Pencil, Plus, Quote, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { DayTile } from "@/components/dates/coming-up";
import { inDays, useFileDates } from "@/components/dates/use-file-dates";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useMoney } from "@/components/money/use-money";
import { useShell } from "@/components/shell/shell-context";
import { Field } from "@/components/tools/common";
import { useRenewals } from "@/components/work/use-renewals";
import { readableByAi } from "@/lib/ai/readable";
import { calendarFile } from "@/lib/dates/ics";
import { downloadBlob } from "@/lib/download";
import { fileHref } from "@/lib/places";
import { dayKey, newTask, parseDay } from "@/lib/planner/model";
import { plannerStore } from "@/lib/planner/store";
import { plain, toPaise } from "@/lib/tools/money";
import { daysTo, decideBy, EVERY, KINDS, nextTerm, noticeLetter, stateOf, termsByAi, termsByCrate, yearly, type Renewal, type Source, type State } from "@/lib/work/renewals";
import { AiNote, DropFiles, useProof, useStartFiles, useStopper } from "./parts";

const canRead = (f: FileRecord) => !["canvas", "sqlite", "xlsx", "csv"].includes(f.formatId) && readableByAi(f);
const full = (d: string) => parseDay(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const GROUPS: { title: string; of: State[] }[] = [
  { title: "Decide now", of: ["late", "now"] },
  { title: "In the next weeks", of: ["soon"] },
  { title: "Later", of: ["later"] },
  { title: "No date yet", of: ["unknown"] },
  { title: "Ended", of: ["passed", "over"] },
];
const PER = { month: "a month", quarter: "a quarter", year: "a year", once: "once" } as const;
const blank = (): Renewal => ({ id: crypto.randomUUID(), name: "", kind: "Rent", who: "", end: null, notice: null, amount: null, every: "month", auto: null, rise: "", fileId: null, from: {}, over: false });

export default function RenewalsJob() {
  const { list, problem, put, remove } = useRenewals();
  const { snapshot, createFile } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const money = useMoney();
  const toast = useToast();
  const read = useReadings();
  const ai = useAi();
  const { busy, run, stop } = useStopper();
  const { proof, show, pane } = useProof();
  const found = useFileDates();
  const [reading, setReading] = useState("");
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Renewal | null>(null);
  const [today] = useState(() => dayKey(new Date()));

  const failed = (e: unknown) => toast.show({ message: e instanceof Error ? e.message : "It couldn't be saved.", tone: "danger" });
  const readAll = (files: FileRecord[]) => {
    if (!requireAccount("extract")) return;
    void run(async (signal) => {
      let last: Renewal | null = null;
      for (const f of files) {
        setReading(f.name);
        try {
          const r = await read(f.id);
          signal.throwIfAborted();
          if (!r.lines.length && !(ai.ready && r.picture)) throw new Error(`No words were found in ${f.name}.`);
          last = ai.ready ? await termsByAi(ai.settings, r, today, signal) : termsByCrate(r, today);
          signal.throwIfAborted();
          await put(last);
        } catch (e) {
          if (signal.aborted) return;
          failed(e);
        }
      }
      setReading("");
      // One paper with something missing opens for you to fill in.
      if (last && files.length === 1 && (!last.end || last.amount === null)) setEditing(last);
    });
  };

  // Opened from a file: it's read once, unless it's on the list already.
  const starts = useStartFiles();
  const begun = useRef("");
  useEffect(() => {
    const f = starts[0];
    if (!f || !list || begun.current === f.id || !canRead(f)) return;
    begun.current = f.id;
    if (!list.some((r) => r.fileId === f.id)) readAll([f]);
  });

  const fresh = useMemo(() => {
    const have = new Set(list?.map((r) => r.fileId));
    const byFile = new Map((found ?? []).filter((d) => ["Ends", "Renewal", "Expires"].includes(d.what) && !d.hidden && d.file.origin !== "crate" && !have.has(d.file.id)).map((d) => [d.file.id, d]));
    return [...byFile.values()].slice(0, 6);
  }, [found, list]);

  if (!list) return problem ? <p className="text-sm text-warn">{problem}</p> : <Loader2 size={18} aria-label="Loading" className="m-8 animate-spin text-ink-3 motion-reduce:animate-none" />;

  const live = list.filter((r) => !["over", "passed"].includes(stateOf(r, today)));
  const year = live.reduce((n, r) => n + yearly(r), 0);
  const soonest = live.filter((r) => r.end).sort((a, b) => decideBy(a)!.localeCompare(decideBy(b)!))[0];

  const showSource = (r: Renewal, s: Source | undefined) => {
    const f = snapshot.files.find((x) => x.id === r.fileId);
    if (f && s) show({ id: f.id, name: f.name, ...(s.page ? { page: s.page } : {}), text: s.text, quote: s.text });
  };
  const letter = async (r: Renewal) => {
    try {
      const { convert } = await import("@/lib/convert/convert");
      const out = await convert({ name: "notice.md", formatId: "md" }, new Blob([noticeLetter(r, today)], { type: "text/markdown" }), "docx");
      const made = await createFile(`Notice - ${r.name.replace(/[/\\:*?"<>|]/g, " ")}.docx`, null, out.outputs[0]!.blob);
      navigate(fileHref(made.id));
    } catch (e) {
      failed(e);
    }
  };
  const plan = async (r: Renewal) => {
    const day = decideBy(r)! < today ? today : decideBy(r)!;
    try {
      await plannerStore.putTask(newTask({ title: `Decide: ${r.name}`, date: day, priority: "high", remindBefore: 0, notes: sentence(r).text, fileIds: r.fileId ? [r.fileId] : [] }));
      toast.show({ message: `In Plan for ${full(day)}.` });
    } catch (e) {
      failed(e);
    }
  };
  const calendar = (some: Renewal[]) => downloadBlob("Dates that cost money.ics", calendarFile(some.filter((r) => r.end).flatMap((r) => [{ key: `${r.id}:decide`, day: decideBy(r)!, title: `Decide: ${r.name}`, note: sentence(r).text }, { key: `${r.id}:end`, day: r.end!, title: `${r.name} ends`, note: "" }])));

  /** What happens if nothing is done, in one line. */
  const sentence = (r: Renewal): { text: string; warn: boolean } => {
    const s = stateOf(r, today);
    const cost = r.amount !== null ? `${money.show(r.amount)} ${PER[r.every]}` : null;
    if (s === "unknown") return { text: "Crate couldn't tell when it ends. Press Edit to say.", warn: false };
    if (s === "over") return { text: "You ended this one.", warn: false };
    if (s === "passed") return { text: `It ran out on ${full(r.end!)}.`, warn: false };
    if (s === "late") return { text: `The day to give notice was ${full(decideBy(r)!)}. ${r.auto ? `It renews on ${full(r.end!)}${cost ? ` at ${cost}` : ""}. Ask them today.` : `It runs until ${full(r.end!)}.`}`, warn: true };
    if (r.notice !== null) return { text: `Say no by ${full(decideBy(r)!)}, ${r.notice} days before it ends${r.auto ? `, or it renews${cost ? ` at ${cost}` : ""}` : ""}.`, warn: s === "now" };
    return { text: `${r.auto ? "It renews by itself" : "It ends"} on ${full(r.end!)}, ${inDays(daysTo(r.end!, today)).toLowerCase()}.`, warn: s === "now" };
  };

  const chip = (r: Renewal, key: keyof Renewal["from"], text: string) => {
    const src = r.from[key];
    return src && r.fileId ? (
      <button key={key} type="button" title={src.text} onClick={() => showSource(r, src)} className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-accent outline-none hover:bg-accent/16 focus-visible:shadow-focus">
        <Quote size={10} aria-hidden />
        {text}
      </button>
    ) : (
      <span key={key} className="rounded-full bg-sunken px-2 py-0.5 text-ink-2">
        {text}
      </span>
    );
  };
  const row = (r: Renewal) => {
    const s = stateOf(r, today);
    const say = sentence(r);
    return (
      <li key={r.id} className={cx("flex items-start gap-3 px-4 py-3", (s === "over" || s === "passed") && "opacity-70")}>
        {r.end ? <DayTile day={s === "passed" || s === "over" || r.notice === null ? r.end : decideBy(r)!} soon={s === "late" || s === "now"} /> : <span className="grid size-10 shrink-0 place-items-center rounded-md bg-sunken text-ink-3">?</span>}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">
            {r.name}
            <span className="font-normal text-ink-2">
              {" "}
              · {r.kind}
              {r.who ? `, ${r.who}` : ""}
            </span>
          </p>
          <p className={cx("mt-0.5 text-sm", say.warn ? "text-warn" : "text-ink-2")}>{say.text}</p>
          <p className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
            {r.end ? chip(r, "end", `Ends ${full(r.end)}`) : null}
            {r.notice !== null ? chip(r, "notice", `${r.notice} days' notice`) : null}
            {r.amount !== null ? chip(r, "amount", `${money.show(r.amount)} ${PER[r.every]}`) : null}
            {r.auto !== null ? chip(r, "auto", r.auto ? "Renews by itself" : "Doesn't renew by itself") : null}
            {r.rise ? chip(r, "rise", `Goes up: ${r.rise}`) : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {s === "late" || s === "now" || s === "soon" ? (
            <Button size="sm" className="max-md:hidden" icon={<FileText size={13} aria-hidden />} onClick={() => void letter(r)}>
              Write the notice
            </Button>
          ) : null}
          <IconButton label={`Edit ${r.name}`} size="sm" onClick={() => setEditing(r)}>
            <Pencil size={14} aria-hidden />
          </IconButton>
          <Menu>
            <MenuTrigger asChild>
              <IconButton label={`More for ${r.name}`} size="sm">
                <MoreHorizontal size={15} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end">
              {r.end && s !== "over" ? (
                <MenuItem icon={<RotateCcw size={14} aria-hidden />} onSelect={() => setEditing(nextTerm(r))}>
                  It was renewed…
                </MenuItem>
              ) : null}
              <MenuItem icon={<CircleCheck size={14} aria-hidden />} onSelect={() => void put({ ...r, over: !r.over }).catch(failed)}>
                {r.over ? "It still runs" : "I ended it"}
              </MenuItem>
              {r.end ? (
                <>
                  <MenuItem icon={<CalendarPlus size={14} aria-hidden />} onSelect={() => void plan(r)}>
                    Add to Plan
                  </MenuItem>
                  <MenuItem icon={<Download size={14} aria-hidden />} onSelect={() => calendar([r])}>
                    Save to your calendar
                  </MenuItem>
                  <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => void letter(r)}>
                    Write the notice
                  </MenuItem>
                </>
              ) : null}
              <MenuSeparator />
              <MenuItem icon={<Trash2 size={14} aria-hidden />} onSelect={() => void remove(r.id).then(() => toast.show({ message: `${r.name} is off the list. The paper itself is kept.`, action: { label: "Undo", onClick: () => void put(r) } }), failed)}>
                Take off the list
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </li>
    );
  };

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        {list.length ? (
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl bg-surface p-4 shadow-1">
            <div>
              <p className="text-xs text-ink-2">These cost you</p>
              <p className="text-lg font-semibold tracking-[-0.02em] text-ink tabular-nums">
                {money.show(year)} <span className="text-sm font-normal text-ink-2">a year</span>
              </p>
            </div>
            {soonest ? (
              <div className="min-w-0">
                <p className="text-xs text-ink-2">Next to decide</p>
                <p className="truncate text-lg font-semibold tracking-[-0.02em] text-ink">
                  {soonest.name} <span className="text-sm font-normal text-ink-2">{full(decideBy(soonest)!)}</span>
                </p>
              </div>
            ) : null}
            <span className="flex-1" />
            <div className="flex flex-wrap gap-2">
              {live.some((r) => r.end) ? (
                <Button icon={<Download size={14} aria-hidden />} onClick={() => calendar(live)}>
                  Save to calendar
                </Button>
              ) : null}
              <Button onClick={() => requireAccount("extract") && setEditing(blank())}>By hand</Button>
              <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setPicking(true)}>
                Add papers
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DropFiles many accept={canRead} icon={<BellRing size={22} aria-hidden />} title="Agreements, policies and contracts" note="Crate finds when each one ends, the notice it asks for and what it costs, and tells you before the day to say no goes by." action="Choose papers" onFiles={readAll} />
            <p className="text-center text-sm text-ink-2">
              <button type="button" onClick={() => requireAccount("extract") && setEditing(blank())} className="rounded-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
                Or write one by hand
              </button>
            </p>
          </>
        )}
        {busy ? (
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> Reading {reading}
            <Button size="xs" onClick={stop}>
              Stop
            </Button>
          </p>
        ) : null}
        {fresh.length ? (
          <section aria-label="Found in your files" className="rounded-xl border border-dashed border-line-strong p-4">
            <p className="text-sm font-medium text-ink">Also in your files, with a last day</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {fresh.map((d) => (
                <li key={d.file.id}>
                  <Button size="sm" disabled={busy} icon={<Plus size={13} aria-hidden />} onClick={() => readAll([d.file])}>
                    <span className="max-w-[220px] truncate">{d.file.name}</span>
                    <span className="ml-1.5 font-normal text-ink-2">{full(d.day)}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {GROUPS.map((g) => {
          const some = list.filter((r) => g.of.includes(stateOf(r, today))).sort((a, b) => (decideBy(a) ?? "9").localeCompare(decideBy(b) ?? "9"));
          return some.length ? (
            <section key={g.title} aria-label={g.title}>
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
                {g.title === "Decide now" ? <TriangleAlert size={14} aria-hidden className="text-warn" /> : null}
                {g.title}
              </h3>
              <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">{some.map(row)}</ul>
            </section>
          ) : null;
        })}
        <AiNote without="Crate reads plainly written papers by itself. An AI reads the harder ones." />
      </div>
      {proof ? pane : null}
      {picking ? <PickFiles title="Agreements, policies and contracts" many accept={canRead} action="Add" onPick={readAll} onClose={() => setPicking(false)} /> : null}
      {editing ? (
        <EditOne
          key={editing.id + (editing.end ?? "")}
          start={editing}
          fresh={!list.some((r) => r.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={(r) => {
            setEditing(null);
            void put(r).catch(failed);
          }}
        />
      ) : null}
    </div>
  );
}

function EditOne({ start, fresh, onSave, onClose }: { start: Renewal; fresh: boolean; onSave: (r: Renewal) => void; onClose: () => void }) {
  const [r, setR] = useState(start);
  const [amount, setAmount] = useState(start.amount === null ? "" : plain(start.amount));
  const [notice, setNotice] = useState(start.notice === null ? "" : String(start.notice));
  const paise = amount.trim() ? toPaise(amount) : null;
  const select = cx(inputClass, "h-9 w-full");
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={fresh ? "Add a paper" : start.name || "Edit"}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!r.name.trim() || (amount.trim() !== "" && !paise)} onClick={() => onSave({ ...r, name: r.name.trim(), who: r.who.trim(), amount: paise, notice: /^\d+$/.test(notice.trim()) ? Number(notice) : null })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} placeholder="Shop rent" className="col-span-2" />
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Kind</span>
          <select value={r.kind} onChange={(e) => setR({ ...r, kind: e.target.value as Renewal["kind"] })} className={select}>
            {KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <Field label="With whom" value={r.who} onChange={(e) => setR({ ...r, who: e.target.value })} placeholder="Owner, insurer, supplier" />
        <Field label="Last day" type="date" value={r.end ?? ""} onChange={(e) => setR({ ...r, end: e.target.value || null, from: { ...r.from, end: undefined } })} />
        <Field label="Days of notice" inputMode="numeric" value={notice} onChange={(e) => setNotice(e.target.value)} placeholder="60" />
        <Field label="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="18500" />
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Paid</span>
          <select value={r.every} onChange={(e) => setR({ ...r, every: e.target.value as Renewal["every"] })} className={select}>
            {EVERY.map((k) => (
              <option key={k} value={k}>
                {k === "once" ? "Once" : `Every ${k}`}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block text-sm">
          <span className="mb-1 block font-medium text-ink">If you do nothing</span>
          <select value={r.auto === null ? "" : r.auto ? "yes" : "no"} onChange={(e) => setR({ ...r, auto: e.target.value ? e.target.value === "yes" : null })} className={select}>
            <option value="">The paper doesn&apos;t say</option>
            <option value="yes">It renews by itself</option>
            <option value="no">It ends</option>
          </select>
        </label>
      </div>
    </Dialog>
  );
}
