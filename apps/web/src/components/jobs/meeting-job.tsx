"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Tooltip, useToast } from "@crate/ui";
import { CalendarPlus, Copy, FileText, ListTodo, Loader2, MessageCircle, MicVocal, Plus, Quote, Square, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { openMeetingNotes } from "@/components/meetings/meeting-notes";
import { useShell } from "@/components/shell/shell-context";
import { Field } from "@/components/tools/common";
import { linesOf, type Reading } from "@/lib/ai/reading";
import { readableByAi } from "@/lib/ai/readable";
import { dayKey, newTask, parseDay } from "@/lib/planner/model";
import { plannerStore } from "@/lib/planner/store";
import { makeStore } from "@/lib/store";
import { meetingDay, tasksByAi, tasksByCrate, type MeetingTask } from "@/lib/work/meeting";
import { AiNote, DropFiles, FileChip, Progress, useProof, useStartFiles, useStopper } from "./parts";

interface Row extends MeetingTask {
  on: boolean;
  added?: boolean;
}
interface Work {
  file: Pick<FileRecord, "id" | "name"> | null;
  text: string;
  day: string;
  rows: Row[] | null;
}
const EMPTY: Work = { file: null, text: "", day: "", rows: null };
const work = makeStore<Work>(EMPTY);
const canRead = (f: FileRecord) => f.formatId !== "canvas" && f.formatId !== "sqlite" && readableByAi(f);
/** A line without its bullet or tick box. */
const bare = (t: string) => t.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+(?:\[[ x]\]\s*)?/i, "").trim();
const nice = (d: string) => parseDay(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

export default function MeetingJob() {
  const w = work.use();
  const starts = useStartFiles();
  const read = useReadings();
  const ai = useAi();
  const toast = useToast();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const { busy, run, stop } = useStopper();
  const { proof, show, pane } = useProof();
  const [step, setStep] = useState<[number, number]>([0, 1]);
  const [problem, setProblem] = useState<string | null>(null);
  const begun = useRef("");

  const find = (file: Pick<FileRecord, "id" | "name"> | null, text: string, day: string) => {
    if (!requireAccount("extract")) return;
    setProblem(null);
    setStep([0, 1]);
    void run(async (signal) => {
      try {
        const r: Reading = file ? await read(file.id) : { file: { id: "", name: "Pasted notes", formatId: "txt", modifiedAt: 0 }, kind: "lines", lines: linesOf([text]) };
        signal.throwIfAborted();
        if (!r.lines.some((l) => l.text.trim())) throw new Error("No words were found in it.");
        const from = day || (meetingDay(file?.name ?? "", r.lines) ?? dayKey(new Date()));
        work.set({ file, text, day: from, rows: null });
        const got = ai.ready ? await tasksByAi(ai.settings, r, from, signal, (a, b) => setStep([a, b])) : tasksByCrate(r.lines, from);
        signal.throwIfAborted();
        work.set({ file, text, day: from, rows: got.map((t) => ({ ...t, on: true })) });
      } catch (e) {
        if (!signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
      }
    });
  };
  // Opened from a file: it starts by itself, once.
  useEffect(() => {
    const f = starts[0];
    if (!f || begun.current === f.id || !canRead(f)) return;
    begun.current = f.id;
    if (work.get().file?.id !== f.id) find(f, "", ""); // eslint-disable-line react-hooks/set-state-in-effect
  });

  const rows = w.rows ?? [];
  const put = (id: string, change: Partial<Row>) => work.set((x) => ({ ...x, rows: x.rows?.map((r) => (r.id === id ? { ...r, ...change } : r)) ?? null }));
  const chosen = rows.filter((r) => r.on && !r.added && r.title.trim());
  const people = [...new Set(rows.flatMap((r) => (r.who.trim() ? [r.who.trim()] : [])))];

  const add = async () => {
    if (!requireAccount("planner")) return;
    const from = w.file ? `From ${w.file.name}` : "From a meeting";
    const tasks = chosen.map((r) => newTask({ title: r.title.trim(), date: r.date, ...(r.who.trim() ? { who: r.who.trim() } : {}), fileIds: w.file ? [w.file.id] : [], notes: r.line ? `“${bare(r.line.text)}”\n${from}${r.line.page ? `, page ${r.line.page}` : ""}` : from }));
    try {
      await plannerStore.putTasks(tasks);
    } catch {
      toast.show({ message: "They couldn't be saved on this device.", tone: "danger" });
      return;
    }
    chosen.forEach((r) => put(r.id, { added: true }));
    toast.show({ message: `${tasks.length} ${tasks.length === 1 ? "task is" : "tasks are"} in Plan.`, action: { label: "Open", onClick: () => navigate("/app/planner/") } });
  };
  const said = (who: string | null) =>
    rows
      .filter((r) => r.on && (who === null || r.who.trim() === who))
      .map((r) => `• ${r.title}${who === null && r.who ? ` (${r.who})` : ""}${r.date ? `, by ${nice(r.date)}` : ""}`)
      .join("\n");
  const copy = () => void navigator.clipboard.writeText(said(null)).then(() => toast.show({ message: "The list is copied." }), () => toast.show({ message: "This browser didn't allow copying.", tone: "danger" }));

  if (!w.rows && !busy)
    return (
      <div className="space-y-4">
        <DropFiles accept={canRead} icon={<MicVocal size={22} aria-hidden />} title="Notes or a transcript of a meeting" note="Word, PDF, text, or a photo of your page. Each task comes with its person, its date and the line that says so." action="Choose the notes" onFiles={(f) => find(f[0]!, "", "")} />
        <div className="space-y-2 rounded-xl bg-surface p-4 shadow-1">
          <label htmlFor="meeting-text" className="text-sm font-medium text-ink">
            Or paste them
          </label>
          <textarea id="meeting-text" value={w.text} onChange={(e) => work.set((x) => ({ ...x, text: e.target.value }))} rows={6} placeholder="Asha will send the price list by Friday. Ravi to call the printer tomorrow." className="block w-full resize-y rounded-md border border-line bg-surface p-3 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent focus-visible:shadow-focus" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={w.text.trim().length < 8} icon={<ListTodo size={14} aria-hidden />} onClick={() => find(null, w.text, "")}>
              Find the tasks
            </Button>
            <Button variant="ghost" icon={<FileText size={14} aria-hidden />} onClick={() => openMeetingNotes()}>
              Take notes in a meeting now
            </Button>
          </div>
        </div>
        {problem ? (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
            <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" /> {problem}
          </p>
        ) : null}
        <AiNote without="Crate finds plain lines by itself, like “Asha will send it by Friday”. An AI finds the rest too." />
      </div>
    );

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {w.file ? <FileChip file={w.file} /> : <span className="text-sm text-ink-2">Pasted notes</span>}
          <span className="flex-1" />
          {w.rows ? (
            <>
              <Field label="Day of the meeting" type="date" value={w.day} onChange={(e) => (e.target.value ? find(w.file, w.text, e.target.value) : undefined)} className="w-[160px]" />
              <Button variant="ghost" onClick={() => work.set(EMPTY)}>
                Other notes
              </Button>
            </>
          ) : null}
        </div>
        {busy ? (
          <div className="flex items-center gap-3 rounded-xl bg-surface p-4 shadow-1">
            <Loader2 size={14} aria-hidden className="shrink-0 animate-spin text-accent motion-reduce:animate-none" />
            <span className="shrink-0 text-sm text-ink-2">Reading</span>
            <Progress done={step[0]} of={step[1]} label="Notes read" />
            <Button size="sm" icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
              Stop
            </Button>
          </div>
        ) : !rows.length ? (
          <p className="rounded-xl bg-surface px-4 py-8 text-center text-sm text-ink-2 shadow-1">No tasks were found in these notes.{ai.ready ? "" : " An AI can find ones that aren't written plainly."}</p>
        ) : (
          <>
            <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
              {rows.map((r) => (
                <li key={r.id} className={cx("px-4 py-3", (!r.on || r.added) && "opacity-60")}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <input type="checkbox" checked={r.on} disabled={r.added} onChange={(e) => put(r.id, { on: e.target.checked })} aria-label={`Use “${r.title}”`} className="size-4 shrink-0 accent-[var(--accent)]" />
                    <input value={r.title} disabled={r.added} onChange={(e) => put(r.id, { title: e.target.value })} aria-label="Task" className="h-8 min-w-[200px] flex-1 rounded-sm border border-transparent bg-transparent px-1.5 text-sm font-medium text-ink outline-none hover:border-line focus-visible:border-accent focus-visible:shadow-focus" />
                    <input value={r.who} disabled={r.added} list="meeting-people" onChange={(e) => put(r.id, { who: e.target.value })} placeholder="Who?" aria-label="Who does it" className={cx("h-8 w-[124px] rounded-sm border bg-surface px-2 text-sm text-ink outline-none placeholder:text-warn focus-visible:border-accent focus-visible:shadow-focus", r.who ? "border-line" : "border-warn/50")} />
                    <input type="date" value={r.date ?? ""} disabled={r.added} onChange={(e) => put(r.id, { date: e.target.value || null })} aria-label="By when" className="h-8 w-[136px] rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:border-accent focus-visible:shadow-focus" />
                    {r.added ? <span className="text-xs text-ok">In Plan</span> : null}
                    <IconButton label="Leave it out" size="sm" onClick={() => work.set((x) => ({ ...x, rows: x.rows?.filter((y) => y.id !== r.id) ?? null }))}>
                      <X size={13} aria-hidden />
                    </IconButton>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 pl-7 text-xs">
                    {r.line ? (
                      <button type="button" disabled={!w.file} onClick={() => w.file && show({ id: w.file.id, name: w.file.name, ...(r.line!.page ? { page: r.line!.page } : {}), text: r.line!.text, quote: bare(r.line!.text) })} className={cx("flex min-w-0 max-w-full items-center gap-1.5 rounded-xs text-left text-ink-2 outline-none focus-visible:shadow-focus", w.file && "hover:text-accent")}>
                        <Quote size={11} aria-hidden className="shrink-0" />
                        <span className="truncate">{bare(r.line.text)}</span>
                      </button>
                    ) : (
                      <span className="text-warn">Not found in the notes in these words. Check it.</span>
                    )}
                    {r.said && !r.date ? <span className="text-warn">“{r.said}” isn&apos;t a day Crate can work out.</span> : null}
                  </div>
                </li>
              ))}
            </ul>
            <datalist id="meeting-people">
              {people.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={!chosen.length} icon={<CalendarPlus size={14} aria-hidden />} onClick={() => void add()}>
                Add {chosen.length || ""} to Plan
              </Button>
              <Button icon={<Copy size={13} aria-hidden />} onClick={copy}>
                Copy the list
              </Button>
              {people.map((p) => (
                <Tooltip key={p} content={`Opens WhatsApp with ${p}'s tasks written`}>
                  <Button variant="ghost" icon={<MessageCircle size={13} aria-hidden />} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Hi ${p}, from our meeting${w.day ? ` on ${nice(w.day)}` : ""}:\n${said(p)}`)}`, "_blank", "noopener,noreferrer")}>
                    Send {p} theirs
                  </Button>
                </Tooltip>
              ))}
              <Button variant="ghost" icon={<Plus size={13} aria-hidden />} onClick={() => work.set((x) => ({ ...x, rows: [...(x.rows ?? []), { id: crypto.randomUUID(), title: "", who: "", date: null, said: "", on: true }] }))}>
                Add a line
              </Button>
            </div>
          </>
        )}
        {problem ? (
          <p role="alert" className="text-sm text-warn">
            {problem}
          </p>
        ) : null}
        <AiNote without="Found by Crate itself, from plain lines. An AI finds the rest too." />
      </div>
      {proof ? pane : null}
    </div>
  );
}
