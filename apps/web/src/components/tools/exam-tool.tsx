"use client";

import { Button, cx, IconButton, useToast } from "@crate/ui";
import { ArrowLeft, CalendarDays, FileUp, GraduationCap, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { MAX_TOPICS, planExam, stepTitle, topicsFrom, type ExamPlan, type ExamSetup } from "@/lib/exam";
import { howLong } from "@/lib/focus";
import { addDays, dayKey, newTask, parseDay, type Task } from "@/lib/planner/model";
import { PLANNER_CHANGED, plannerStore } from "@/lib/planner/store";
import { extractable, extractText } from "@/lib/search/extract";
import { Field, panel } from "./common";

const KEY = "crate.exams";
interface Exam extends ExamSetup {
  id: string;
  fileIds: string[];
  /** Its tasks in the Planner. */
  tasks: string[];
}
function read(): Exam[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Exam[];
    return Array.isArray(list) ? list.filter((e) => e && typeof e.id === "string" && Array.isArray(e.tasks) && Array.isArray(e.topics)) : [];
  } catch {
    return [];
  }
}
const store = (list: Exam[]) => localStorage.setItem(KEY, JSON.stringify(list));

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const nice = (day: string) => parseDay(day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const LEARN = "Learn";

function tasksFor(e: Exam, plan: ExamPlan, exam: boolean): Task[] {
  const now = Date.now();
  const list = plan.days.flatMap((d) =>
    d.steps.map((s) => newTask({ title: stepTitle(s), notes: `${s.kind === "learn" ? LEARN : s.kind === "review" ? "Review" : "Last look"} for ${e.name}`, date: d.day, minutes: s.minutes, fileIds: e.fileIds, priority: s.kind === "final" ? "high" : "none" })),
  );
  // The night before counts: a reminder at nine the morning before, while Crate is open.
  if (exam) list.push(newTask({ title: `Exam: ${e.name}`, date: e.date, minutes: 180, priority: "high", remindBefore: 1440, fileIds: e.fileIds }));
  return list.map((t, i) => ({ ...t, createdAt: now + i })); // In the order they're meant to be done.
}
const tellPlanner = () => window.dispatchEvent(new Event(PLANNER_CHANGED));

/** A syllabus and a date in; a plan for each day out, as tasks in the Planner. */
export default function ExamTool() {
  const { navigate } = useShell();
  const toast = useToast();
  const [exams, setExams] = useState(read);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [making, setMaking] = useState(false);
  const today = dayKey(new Date());

  const refresh = useCallback(() => plannerStore.allTasks().then(setTasks, () => setTasks([])), []);
  useEffect(() => {
    void refresh();
    window.addEventListener(PLANNER_CHANGED, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(PLANNER_CHANGED, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
  const save = (list: Exam[]) => {
    store(list);
    setExams(list);
    tellPlanner();
  };
  const failed = () => toast.show({ message: "The plan couldn't be saved on this device.", tone: "danger" });

  const add = async (setup: ExamSetup & { fileIds: string[] }, plan: ExamPlan) => {
    try {
      const e: Exam = { ...setup, id: crypto.randomUUID(), tasks: [] };
      const list = tasksFor(e, plan, true);
      await plannerStore.putTasks(list);
      save([...exams, { ...e, tasks: list.map((t) => t.id) }]);
      setMaking(false);
      toast.show({ message: `Your plan for ${e.name} is in the Planner.`, action: { label: "Open", onClick: () => navigate("/app/planner/") } });
    } catch {
      failed();
    }
  };

  /** Topics not learnt yet are spread over the days that are left. */
  const replan = async (e: Exam) => {
    const mine = (tasks ?? []).filter((t) => e.tasks.includes(t.id));
    const learnt = new Set(mine.filter((t) => t.status === "done" && t.notes.startsWith(LEARN)).map((t) => t.title));
    const left = e.topics.filter((t) => !learnt.has(t.slice(0, 200)));
    const plan = planExam({ ...e, topics: left.length ? left : e.topics }, today);
    if (!plan.days.length) return void toast.show({ message: "There are no study days left before this exam." });
    try {
      const drop = mine.filter((t) => t.status !== "done" && !t.title.startsWith("Exam: "));
      const list = tasksFor(e, plan, false);
      await plannerStore.putTasks(list);
      await Promise.all(drop.map((t) => plannerStore.deleteTask(t.id)));
      save(exams.map((x) => (x.id === e.id ? { ...x, tasks: [...x.tasks.filter((id) => !drop.some((t) => t.id === id)), ...list.map((t) => t.id)] } : x)));
      toast.show({ message: `${left.length || e.topics.length} topics spread over the days left.` });
    } catch {
      failed();
    }
  };

  const remove = async (e: Exam) => {
    const drop = (tasks ?? []).filter((t) => e.tasks.includes(t.id) && t.status !== "done");
    try {
      await Promise.all(drop.map((t) => plannerStore.deleteTask(t.id)));
      const before = exams;
      save(exams.filter((x) => x.id !== e.id));
      toast.show({
        message: `Removed the plan for ${e.name}. Tasks you finished are still in the Planner.`,
        action: { label: "Undo", onClick: () => void plannerStore.putTasks(drop).then(() => save(before), failed) },
      });
    } catch {
      failed();
    }
  };

  if (making || !exams.length) return <Make today={today} onCancel={exams.length ? () => setMaking(false) : null} onAdd={add} />;
  return (
    <div className="max-w-[720px] space-y-3">
      {[...exams]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) => {
          const mine = (tasks ?? []).filter((t) => e.tasks.includes(t.id) && !t.title.startsWith("Exam: "));
          const done = mine.filter((t) => t.status === "done").length;
          const late = mine.filter((t) => t.status !== "done" && t.date !== null && t.date < today).length;
          const next = mine.filter((t) => t.status !== "done" && t.date === today);
          const days = Math.round((parseDay(e.date).getTime() - parseDay(today).getTime()) / 86_400_000);
          return (
            <section key={e.id} className={panel} aria-label={e.name}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-md font-semibold text-ink">{e.name}</h2>
                  <p className="mt-0.5 text-xs text-ink-2">
                    {nice(e.date)} · {days > 1 ? `${days} days to go` : days === 1 ? "Tomorrow" : days === 0 ? "Today. Good luck!" : "Finished"}
                  </p>
                </div>
                <IconButton size="sm" label={`Remove ${e.name}`} onClick={() => void remove(e)}>
                  <Trash2 size={14} aria-hidden />
                </IconButton>
              </div>
              <div role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={mine.length} aria-valuenow={done} className="mt-3 h-1.5 overflow-hidden rounded-full bg-hover">
                <div className="h-full rounded-full bg-accent" style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-ink-2">
                {done} of {mine.length} steps done{late ? `, ${late} left over from earlier days` : ""}
              </p>
              {next.length ? (
                <ul className="mt-3 space-y-1 border-t border-line-subtle pt-3" aria-label="Today">
                  {next.map((t) => (
                    <li key={t.id} className="flex items-baseline justify-between gap-3 text-sm text-ink">
                      <span className="min-w-0 truncate">{t.title}</span>
                      <span className="shrink-0 text-xs text-ink-2">{t.minutes} min</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" icon={<CalendarDays size={14} aria-hidden />} onClick={() => navigate("/app/planner/")}>
                  Open the Planner
                </Button>
                {late && days > 0 ? (
                  <Button size="sm" variant="primary" icon={<RefreshCw size={14} aria-hidden />} onClick={() => void replan(e)}>
                    Catch up
                  </Button>
                ) : null}
              </div>
            </section>
          );
        })}
      <Button icon={<Plus size={14} aria-hidden />} onClick={() => setMaking(true)}>
        Another exam
      </Button>
    </div>
  );
}

function Make({ today, onCancel, onAdd }: { today: string; onCancel: (() => void) | null; onAdd: (setup: ExamSetup & { fileIds: string[] }, plan: ExamPlan) => Promise<void> }) {
  const { getBytes } = useLibrary();
  const toast = useToast();
  const areaId = useId();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [hours, setHours] = useState("2");
  const [off, setOff] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [fileIds, setFileIds] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const perDay = Math.round(Math.min(14, Math.max(0, Number(hours) || 0)) * 60);
  const topics = useMemo(() => [...new Set(text.split("\n").map((l) => l.trim()).filter(Boolean))].slice(0, MAX_TOPICS), [text]);
  const future = /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today;
  const plan = useMemo(() => (future && perDay >= 15 ? planExam({ date, perDay, off, topics }, today) : null), [future, date, perDay, off, topics, today]);
  const ready = !!name.trim() && !!plan?.days.length;

  const readFiles = async (files: Parameters<typeof getBytes>[0][]) => {
    const found: string[] = [];
    for (const f of files) {
      setReading(f.name);
      try {
        const blob = await getBytes(f);
        if (blob) found.push(...topicsFrom((await extractText(f, blob, { ocr: false })).pages.join("\n")));
      } catch {
        /* said below, if nothing was found at all */
      }
    }
    setReading(null);
    setFileIds((ids) => [...new Set([...ids, ...files.map((f) => f.id)])]);
    if (!found.length) return void toast.show({ message: "No topics could be found in there. Type them in, one on each line.", duration: 7000 });
    setText((t) => [...new Set([...t.split("\n").map((l) => l.trim()).filter(Boolean), ...found])].slice(0, MAX_TOPICS).join("\n"));
  };

  return (
    <div className="grid max-w-[1000px] gap-4 lg:grid-cols-2">
      <section className={panel}>
        {onCancel ? (
          <Button size="sm" variant="ghost" className="-ml-2 mb-2" icon={<ArrowLeft size={14} aria-hidden />} onClick={onCancel}>
            Your exams
          </Button>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Exam" placeholder="Physics" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="sm:col-span-2" />
          <Field label="Exam date" type="date" min={addDays(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} />
          <Field label="Hours a day" type="number" min={0.25} max={14} step={0.25} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
        </div>
        <fieldset className="mt-3">
          <legend className="mb-1 text-xs font-medium text-ink-2">Days off</legend>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={off.includes(d)}
                onClick={() => setOff(off.includes(d) ? off.filter((x) => x !== d) : [...off, d])}
                className={cx("h-8 rounded-md border px-2.5 text-xs font-medium outline-none focus-visible:shadow-focus", off.includes(d) ? "border-accent bg-accent/12 text-ink" : "border-line-subtle text-ink-2 hover:bg-hover")}
              >
                {WEEK[d]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="mb-1 mt-4 flex items-end justify-between gap-2">
          <label htmlFor={areaId} className="text-xs font-medium text-ink-2">
            Topics, one on each line{topics.length ? ` (${topics.length})` : ""}
          </label>
          <Button size="sm" disabled={!!reading} icon={reading ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FileUp size={14} aria-hidden />} onClick={() => setPicking(true)}>
            {reading ? "Reading…" : "From a file"}
          </Button>
        </div>
        <textarea
          id={areaId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Motion in a straight line\nLaws of motion\nWork, energy and power"}
          className="block h-56 w-full resize-y rounded-sm border border-line-subtle bg-surface p-3 text-sm leading-relaxed text-ink outline-none placeholder:text-ink-3 focus-visible:shadow-focus"
        />
        <p className="mt-1.5 text-xs text-ink-2">Choose your syllabus or notes and Crate lists the headings it finds. Take out what you don&apos;t need.</p>
      </section>

      <section className={panel} aria-label="Your plan">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <GraduationCap size={16} aria-hidden /> Your plan
        </h2>
        {plan?.days.length ? (
          <>
            <p className="mt-1 text-xs text-ink-2">
              {plan.days.length} study days, {howLong(perDay * 60)} each. Topics come back for a review after three days, and the last days go over everything.
            </p>
            {plan.note ? <p className="mt-2 text-xs text-warn">{plan.note}</p> : null}
            <ol className="mt-3 max-h-[340px] divide-y divide-line-subtle overflow-auto border-y border-line-subtle">
              {plan.days.map((d) => (
                <li key={d.day} className="grid grid-cols-[92px_1fr] gap-3 py-2.5">
                  <span className="text-xs font-medium text-ink-2">{nice(d.day)}</span>
                  <ul className="min-w-0 space-y-1">
                    {d.steps.map((s, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 text-sm">
                        <span className={cx("line-clamp-2 min-w-0", s.kind === "learn" ? "text-ink" : "text-ink-2")}>{stepTitle(s)}</span>
                        <span className="shrink-0 text-xs tabular-nums text-ink-3">{s.minutes} min</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-2">{future && topics.length ? "There are no study days before that date. Take away a day off, or check the date." : "Add the exam date and your topics, and each day's plan shows here."}</p>
        )}
        <Button
          variant="primary"
          className="mt-4"
          disabled={!ready || busy}
          onClick={() => {
            if (!plan) return;
            setBusy(true);
            void onAdd({ name: name.trim(), date, perDay, off, topics, fileIds }, plan).finally(() => setBusy(false));
          }}
        >
          Add to the Planner
        </Button>
      </section>
      {picking ? <PickFiles title="Choose your syllabus or notes" many accept={(f) => extractable(f) === "text"} onClose={() => setPicking(false)} onPick={(files) => void readFiles(files)} /> : null}
    </div>
  );
}
