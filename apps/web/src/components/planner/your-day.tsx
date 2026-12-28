"use client";

import { Button, cx, useToast } from "@crate/ui";
import { Bell, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAccount } from "@/components/account/account-context";
import { useT } from "@/lib/i18n";
import { dayKey, isDone, newTask, overdue, parseDay, parseQuickAdd, tasksOn, toggleDone, type Task } from "@/lib/planner/model";
import { PLANNER_CHANGED, plannerStore } from "@/lib/planner/store";

const SHOWN = 6;
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};
const shortDay = (key: string) => parseDay(key).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Home's list for today, from the Planner: tick things off or add one without leaving Home. */
export function YourDay({ className }: { className?: string }) {
  const t = useT();
  const toast = useToast();
  const { requireAccount } = useAccount();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [today, setToday] = useState("");
  const [text, setText] = useState("");

  // Read after hydration, and again on coming back to the window: the day may have changed, or the Planner been used in another tab.
  useEffect(() => {
    let live = true;
    const read = () => {
      if (document.visibilityState === "hidden") return;
      void plannerStore.allTasks().then(
        (all) => {
          if (!live) return;
          setToday(dayKey(new Date()));
          setTasks(all);
        },
        () => undefined, // Storage blocked: Home does without.
      );
    };
    read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    window.addEventListener(PLANNER_CHANGED, read);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
      window.removeEventListener(PLANNER_CHANGED, read);
    };
  }, []);

  const { list, late, done } = useMemo(() => {
    const day = tasks ? tasksOn(tasks, today) : [];
    return { list: day, late: tasks ? overdue(tasks, today) : [], done: day.filter((x) => isDone(x, today)).length };
  }, [tasks, today]);
  if (!tasks) return <div className={cx("min-h-[260px]", className)} aria-hidden />;

  const save = async (next: Task) => {
    const before = tasks;
    setTasks(before.some((x) => x.id === next.id) ? before.map((x) => (x.id === next.id ? next : x)) : [...before, next]);
    try {
      await plannerStore.putTask(next);
    } catch {
      setTasks(before);
      toast.show({ message: "That couldn't be saved on this device.", tone: "danger" });
    }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !requireAccount("planner")) return;
    const read = parseQuickAdd(text, today);
    const task = newTask({ ...read, title: read.title || text.trim(), date: read.date ?? today });
    setText("");
    void save(task);
    if (task.date !== today) toast.show({ message: `Added for ${shortDay(task.date!)}.` });
  };

  const row = (x: Task, day: string) => {
    const ticked = isDone(x, day);
    return (
      <li key={`${x.id}:${day}`} className="flex items-center gap-2.5 py-1">
        <button
          type="button"
          role="checkbox"
          aria-checked={ticked}
          aria-label={x.title}
          onClick={() => void save(toggleDone(x, day))}
          className={cx("relative grid size-[18px] shrink-0 place-items-center rounded-xs border-[1.5px] outline-none after:absolute after:-inset-2.5 focus-visible:shadow-focus", ticked ? "border-accent bg-accent text-accent-ink" : "border-line-strong bg-surface hover:border-accent")}
        >
          {ticked ? <Check size={12} strokeWidth={3} aria-hidden /> : null}
        </button>
        <span className={cx("min-w-0 flex-1 truncate text-sm", ticked ? "text-ink-3 line-through" : "text-ink")} title={x.title}>
          {x.title}
        </span>
        {day !== today ? <span className="shrink-0 text-xs text-danger">{shortDay(day)}</span> : null}
        {x.remindBefore !== null && !ticked ? <Bell size={12} aria-label={t("Reminder on")} className="shrink-0 text-ink-3" /> : null}
        {x.time ? <span className="shrink-0 text-xs tabular-nums text-ink-3">{clock(x.time)}</span> : null}
      </li>
    );
  };
  const rows = [...late.map((x) => ({ x, day: x.date! })), ...list.map((x) => ({ x, day: today }))];
  const more = rows.length - SHOWN;

  return (
    <section aria-labelledby="day-heading" className={className}>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 id="day-heading" className="text-md font-semibold tracking-[-0.01em] text-ink">
          {t("Your day")}
          {list.length ? <span className="ml-2 text-xs font-normal tabular-nums text-ink-3">{t("{done} of {all} done", { done, all: list.length })}</span> : null}
        </h3>
        <Link href="/app/planner/" className="text-xs font-medium text-ink-3 hover:text-ink">
          {t("Open Planner")}
        </Link>
      </div>
      <div className="flex flex-col rounded-xl bg-surface p-4 shadow-1">
        {rows.length ? (
          <ul>{rows.slice(0, SHOWN).map((r) => row(r.x, r.day))}</ul>
        ) : (
          <p className="py-1 text-sm text-ink-2">{t("Nothing planned for today. Add the first thing below.")}</p>
        )}
        {more > 0 ? (
          <Link href="/app/planner/" className="py-1 text-xs font-medium text-accent hover:underline">
            {t("{n} more in the Planner", { n: more })}
          </Link>
        ) : null}
        <form onSubmit={add} className="mt-2 flex items-center gap-2 border-t border-line-subtle pt-2.5">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
            aria-label={t("Add a task for today")}
            placeholder={t("Add a task, like “Call Sam 3pm”")}
            className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-surface px-2.5 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent focus-visible:shadow-focus"
          />
          <Button type="submit" size="sm" variant="primary" disabled={!text.trim()} icon={<Plus size={14} aria-hidden />}>
            {t("Add")}
          </Button>
        </form>
      </div>
    </section>
  );
}
