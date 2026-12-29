"use client";

import { NotebookPen } from "lucide-react";
import { openMeetingNotes } from "@/components/meetings/meeting-notes";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Segmented, TextField, useToast } from "@crate/ui";
import { Bell, ChevronLeft, ChevronRight, ImageDown, LayoutTemplate, Paperclip, Plus, Repeat as RepeatIcon, Save, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FormEvent, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { AppPage } from "@/components/shell/page";
import { fileActive, folderMap, takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import {
  addDays,
  applyTemplate,
  dayKey,
  inbox,
  isDone,
  monthGrid,
  newTask,
  occurrenceStatus,
  overdue,
  parseDay,
  parseQuickAdd,
  PLANNER_TEMPLATES,
  sameMonth,
  statusCounts,
  tasksOn,
  templateFromDay,
  toggleDone,
  weekDays,
  type PlannerTemplate,
  type Priority,
  type Repeat,
  type Status,
  type Task,
} from "@/lib/planner/model";
import { PLANNER_CHANGED, plannerStore } from "@/lib/planner/store";
import { uniqueName } from "@crate/file-core";
import { DoodlePad } from "./doodle-pad";
import { ResizeGrip, useBoxSize, useSavedSize } from "@/components/resize-grip";

type View = "day" | "week" | "month";

const PRIORITY_COLOUR: Record<Priority, string> = { high: "bg-danger", medium: "bg-warn", low: "bg-[color:var(--icon-accent)]", none: "bg-line-strong" };
const PRIORITY_LABEL: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low", none: "None" };
const REPEAT_LABEL: Record<Repeat, string> = { none: "Doesn't repeat", daily: "Every day", weekdays: "Every weekday", weekly: "Every week", monthly: "Every month" };
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6:00–23:00
const HOUR_PX = 52;

const longDate = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthTitle = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const shortDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

const todayKey = () => dayKey(new Date());
const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

/** The Planner: tasks by day, week or month, with time blocks, repeats, reminders and a doodle per day. */
export function PlannerView() {
  const toast = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [mine, setMine] = useState<PlannerTemplate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("day");
  const [day, setDay] = useState(todayKey);
  const [editing, setEditing] = useState<{ task: Task; day: string | null } | null>(null);
  const [naming, setNaming] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Status | "all">("all");
  const today = todayKey();
  const keep: Keep = (t, d) => statusFilter === "all" || occurrenceStatus(t, d) === statusFilter;

  useEffect(() => {
    let live = true;
    Promise.all([plannerStore.allTasks(), plannerStore.allTemplates()])
      .then(([t, tpl]) => {
        if (!live) return;
        setTasks(t);
        setMine(tpl);
      })
      .catch(() => toast.show({ message: "Couldn't open the planner's storage on this device.", tone: "danger" }))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [toast]);
  useEffect(() => {
    const again = () => void plannerStore.allTasks().then(setTasks, () => undefined);
    window.addEventListener(PLANNER_CHANGED, again);
    return () => window.removeEventListener(PLANNER_CHANGED, again);
  }, []);

  const save = useCallback(
    (t: Task | Task[]) => {
      const list = Array.isArray(t) ? t : [t];
      setTasks((prev) => {
        const map = new Map(prev.map((x) => [x.id, x]));
        for (const x of list) map.set(x.id, x);
        return [...map.values()];
      });
      plannerStore.putTasks(list).catch(() => toast.show({ message: "Couldn't save that change.", tone: "danger" }));
    },
    [toast],
  );

  const remove = useCallback(
    (t: Task) => {
      setTasks((prev) => prev.filter((x) => x.id !== t.id));
      void plannerStore.deleteTask(t.id);
      toast.show({ message: `Deleted “${t.title}”.`, action: { label: "Undo", onClick: () => save(t) } });
    },
    [save, toast],
  );

  const move = (dir: 1 | -1) => {
    if (view === "day") setDay(addDays(day, dir));
    else if (view === "week") setDay(addDays(day, dir * 7));
    else {
      const d = parseDay(day);
      setDay(dayKey(new Date(d.getFullYear(), d.getMonth() + dir, 1)));
    }
  };

  const title = view === "month" ? monthTitle.format(parseDay(day)) : view === "week" ? `${shortDate.format(parseDay(weekDays(day)[0]!))} – ${shortDate.format(parseDay(weekDays(day)[6]!))}` : longDate.format(parseDay(day));

  const addTemplate = (tpl: PlannerTemplate) => {
    const added = applyTemplate(tpl, day);
    save(added);
    toast.show({
      message: `Added ${added.length} tasks from “${tpl.name}” to ${shortDate.format(parseDay(day))}.`,
      action: {
        label: "Undo",
        onClick: () => {
          setTasks((prev) => prev.filter((t) => !added.some((a) => a.id === t.id)));
          for (const a of added) void plannerStore.deleteTask(a.id);
        },
      },
    });
  };

  // Drag a task onto a day, an hour, "any time" or "someday". Buttons in the editor do the same without dragging.
  const drop = (patch: Partial<Task>) => (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/x-crate-task");
    const t = tasks.find((x) => x.id === id);
    if (t) save({ ...t, ...patch });
  };

  const open = (task: Task, on: string | null) => setEditing({ task, day: on });

  return (
    <AppPage
      title="Planner"
      description="Plan your days with tasks, time blocks, repeats and reminders. Everything stays on this device."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" icon={<NotebookPen size={14} aria-hidden />} onClick={openMeetingNotes}>
            Meeting notes
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<LayoutTemplate size={14} aria-hidden />}>
                Planner templates
              </Button>
            </MenuTrigger>
            <MenuContent align="end" label="Planner templates">
              <MenuLabel>Add to {shortDate.format(parseDay(day))}</MenuLabel>
              {[...PLANNER_TEMPLATES, ...mine].map((tpl) => (
                <MenuItem key={tpl.id} onSelect={() => addTemplate(tpl)}>
                  <span className="flex flex-col">
                    <span>{tpl.name}</span>
                    <span className="text-2xs text-ink-3">{tpl.description}</span>
                  </span>
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem icon={<Save size={14} aria-hidden />} disabled={!tasksOn(tasks, day).length} onSelect={() => setNaming(true)}>
                Save this day as a template
              </MenuItem>
              {mine.length ? (
                <>
                  <MenuSeparator />
                  <MenuLabel>Remove your templates</MenuLabel>
                  {mine.map((tpl) => (
                    <MenuItem
                      key={tpl.id}
                      danger
                      icon={<Trash2 size={14} aria-hidden />}
                      onSelect={() => {
                        setMine((m) => m.filter((x) => x.id !== tpl.id));
                        void plannerStore.deleteTemplate(tpl.id);
                      }}
                    >
                      {tpl.name}
                    </MenuItem>
                  ))}
                </>
              ) : null}
            </MenuContent>
          </Menu>
          <Segmented<View>
            label="Planner view"
            value={view}
            onValueChange={setView}
            options={[
              { value: "day", label: "Day" },
              { value: "week", label: "Week" },
              { value: "month", label: "Month" },
            ]}
          />
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <IconButton label={`Previous ${view}`} size="sm" onClick={() => move(-1)}>
          <ChevronLeft size={16} aria-hidden />
        </IconButton>
        <Button size="sm" variant="ghost" disabled={day === today} onClick={() => setDay(today)}>
          Today
        </Button>
        <IconButton label={`Next ${view}`} size="sm" onClick={() => move(1)}>
          <ChevronRight size={16} aria-hidden />
        </IconButton>
        <h3 className="ml-1 text-md font-semibold" aria-live="polite">
          {title}
        </h3>
        <label className="ml-auto">
          <span className="sr-only">Go to date</span>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus" />
        </label>
      </div>

      <QuickAdd
        day={day}
        today={today}
        onAdd={(t) => {
          save(t);
          if (t.date && t.date !== day && view === "day") toast.show({ message: `Added “${t.title}” to ${shortDate.format(parseDay(t.date))}.`, action: { label: "Go there", onClick: () => setDay(t.date!) } });
        }}
      />

      {loaded ? (
        <StatusChips
          counts={statusCounts(tasks, view === "day" ? [day] : view === "week" ? weekDays(day) : monthGrid(day).filter((d) => sameMonth(d, day)), view === "day")}
          value={statusFilter}
          onChange={setStatusFilter}
          period={view === "day" ? "this day and someday" : `this ${view}`}
        />
      ) : null}

      {!loaded ? (
        <p className="mt-6 text-sm text-ink-3">Loading…</p>
      ) : view === "day" ? (
        <DayView tasks={tasks} day={day} today={today} onOpen={open} onSave={save} drop={drop} keep={keep} />
      ) : view === "week" ? (
        <WeekView
          tasks={tasks}
          day={day}
          today={today}
          onOpen={open}
          onSave={save}
          drop={drop}
          keep={keep}
          onPickDay={(d) => {
            setDay(d);
            setView("day");
          }}
        />
      ) : (
        <MonthView
          tasks={tasks}
          day={day}
          today={today}
          drop={drop}
          keep={keep}
          onPickDay={(d) => {
            setDay(d);
            setView("day");
          }}
        />
      )}

      {editing ? (
        <TaskEditor
          task={editing.task}
          day={editing.day}
          onClose={() => setEditing(null)}
          onSave={(t) => {
            save(t);
            setEditing(null);
          }}
          onDelete={(t) => {
            remove(t);
            setEditing(null);
          }}
        />
      ) : null}

      {naming ? (
        <NameTemplate
          onClose={() => setNaming(false)}
          onSave={(name) => {
            const tpl = templateFromDay(name, tasksOn(tasks, day));
            setMine((m) => [...m, tpl]);
            void plannerStore.putTemplate(tpl);
            setNaming(false);
            toast.show({ message: `Saved “${name}”. Find it under Planner templates.` });
          }}
        />
      ) : null}
    </AppPage>
  );
}

// ---- Quick add ----------------------------------------------------------------------------

function QuickAdd({ day, today, onAdd }: { day: string; today: string; onAdd: (t: Task) => void }) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const raw = text.trim();
    if (!raw) return;
    const someday = /\bsomeday\b/i.test(raw);
    const parsed = parseQuickAdd(raw.replace(/\bsomeday\b/i, ""), today);
    onAdd(newTask({ ...parsed, date: someday ? null : (parsed.date ?? day) }));
    setText("");
  };
  const addRef = useRef<HTMLInputElement>(null);
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <label className="relative flex-1">
        <span className="sr-only">Add a task</span>
        <Plus size={15} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
        <input
          ref={addRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task: try “Call Sam tomorrow 3pm !high”, “Gym every weekday 7:00” or “Read someday”"
          className="h-10 w-full rounded-md border border-line bg-surface pl-8 pr-2 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:shadow-focus"
        />
      </label>
      <MicButton onText={(t) => dictateInto(addRef, text, setText, t)} label="Add a task by voice" />
      <Button type="submit" variant="primary" disabled={!text.trim()}>
        Add
      </Button>
    </form>
  );
}

// ---- Task chip ----------------------------------------------------------------------------

function TaskChip({ task, day, onOpen, onSave, compact = false }: { task: Task; day: string | null; onOpen: (t: Task, d: string | null) => void; onSave: (t: Task) => void; compact?: boolean }) {
  const done = isDone(task, day);
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/x-crate-task", task.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cx("group flex min-h-9 items-center gap-2 rounded-md border border-line-subtle bg-surface px-2 text-sm shadow-0 transition-shadow hover:shadow-1", done && "opacity-60")}
    >
      <input
        type="checkbox"
        checked={done}
        onChange={() => onSave(toggleDone(task, day))}
        aria-label={`${done ? "Mark not done" : "Mark done"}: ${task.title}`}
        className="size-4 shrink-0 cursor-pointer accent-[var(--ok)]"
      />
      <button type="button" onClick={() => onOpen(task, day)} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left outline-none focus-visible:shadow-focus">
        {task.priority !== "none" ? <span aria-label={`${PRIORITY_LABEL[task.priority]} priority`} className={cx("size-2 shrink-0 rounded-full", PRIORITY_COLOUR[task.priority])} /> : null}
        <span className={cx("min-w-0 flex-1 truncate", done && "line-through")}>{task.title}</span>
        {task.who ? <span className="max-w-24 shrink-0 truncate rounded-full bg-sunken px-1.5 text-xs text-ink-2">{task.who}</span> : null}
        {!compact && task.time ? <span className="shrink-0 text-xs text-ink-3">{timeLabel(task.time)}</span> : null}
        {task.repeat !== "none" ? <RepeatIcon size={12} aria-label={REPEAT_LABEL[task.repeat]} className="shrink-0 text-ink-3" /> : null}
        {task.remindBefore !== null ? <Bell size={12} aria-label="Has a reminder" className="shrink-0 text-ink-3" /> : null}
        {task.fileIds.length ? <Paperclip size={12} aria-label={`${task.fileIds.length} linked files`} className="shrink-0 text-ink-3" /> : null}
      </button>
    </div>
  );
}

function DropZone({ onDrop, className, children, label, style }: { onDrop: (e: DragEvent) => void; className?: string; children: ReactNode; label?: string; style?: CSSProperties }) {
  const [over, setOver] = useState(false);
  return (
    <div
      aria-label={label}
      style={style}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("text/x-crate-task")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        onDrop(e);
      }}
      className={cx(className, over && "bg-selected")}
    >
      {children}
    </div>
  );
}

type Drop = (patch: Partial<Task>) => (e: DragEvent) => void;

// ---- Day ----------------------------------------------------------------------------------

type Keep = (t: Task, day: string | null) => boolean;

const STATUS_CHIPS: { value: Status | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "todo", label: "To do" },
  { value: "doing", label: "In progress" },
  { value: "done", label: "Done" },
];

/** Status chips with live counts; filtering happens at once, on tasks already loaded. */
function StatusChips({ counts, value, onChange, period }: { counts: Record<Status | "all", number>; value: Status | "all"; onChange: (v: Status | "all") => void; period: string }) {
  return (
    <div role="group" aria-label={`Filter by status, counts for ${period}`} className="mt-3 flex flex-wrap gap-1.5">
      {STATUS_CHIPS.map((c) => {
        const on = value === c.value;
        return (
          <button
            key={c.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on && c.value !== "all" ? "all" : c.value)}
            className={cx("h-7 rounded-full border px-3 text-xs outline-none transition-colors focus-visible:shadow-focus", on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-ink-2 hover:bg-sunken")}
          >
            {c.label} <span className={cx("tabular-nums", on ? "opacity-80" : "text-ink-3")}>{counts[c.value]}</span>
          </button>
        );
      })}
    </div>
  );
}

function DayView({ tasks, day, today, onOpen, onSave, drop, keep }: { tasks: Task[]; day: string; today: string; onOpen: (t: Task, d: string | null) => void; onSave: (t: Task) => void; drop: Drop; keep: Keep }) {
  const list = tasksOn(tasks, day).filter((t) => keep(t, day));
  const timed = list.filter((t) => t.time);
  const anytime = list.filter((t) => !t.time);
  const late = day === today ? overdue(tasks, today).filter((t) => keep(t, t.date)) : [];
  const someday = inbox(tasks).filter((t) => keep(t, null));
  const done = list.filter((t) => isDone(t, day)).length;
  const timelineRef = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const [saved, saveSize] = useSavedSize("planner:schedule");
  const { size, resizing, grip } = useBoxSize({ box: frame, saved, cols: 12, minW: 5, maxW: 9, normalW: 8, onSave: saveSize });
  const w = size.w ?? 8;

  // Start the timeline near now (or 8:00) instead of at 6:00.
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const h = day === today ? new Date().getHours() : 8;
    el.scrollTop = Math.max(0, (h - 6 - 1) * HOUR_PX);
  }, [day, today]);

  return (
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-12">
      <section ref={frame} aria-label="Schedule" className={cx("relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-line-subtle bg-surface lg:[grid-column:span_var(--w)]", resizing && "select-none border-accent")} style={{ "--w": w, height: size.h } as CSSProperties}>
        <div className="flex shrink-0 items-center justify-between border-b border-line-subtle px-3 py-2">
          <h4 className="text-sm font-semibold">Schedule</h4>
          <span className="text-xs text-ink-3">{list.length ? `${done} of ${list.length} done` : "Drag a task onto an hour to block time"}</span>
        </div>
        <div ref={timelineRef} className={cx("relative min-h-0 flex-1 overflow-auto", !size.h && "max-h-[560px]")}>
          <div className="relative" style={{ height: HOURS.length * HOUR_PX }}>
            {HOURS.map((h, i) => {
              const hh = `${String(h).padStart(2, "0")}:00`;
              return (
                <DropZone key={h} label={timeLabel(hh)} style={{ top: i * HOUR_PX, height: HOUR_PX }} onDrop={drop({ date: day, time: hh })} className="absolute inset-x-0 flex border-t border-line-subtle transition-colors">
                  <span aria-hidden className="w-14 shrink-0 px-2 pt-1 text-right text-2xs text-ink-3" >
                    {timeLabel(hh)}
                  </span>
                </DropZone>
              );
            })}
            {day === today ? <NowLine /> : null}
            {timed.map((t, i) => {
              const [h, m] = t.time!.split(":").map(Number);
              const top = Math.max(0, (h! - 6 + m! / 60) * HOUR_PX);
              const height = Math.max(36, (t.minutes / 60) * HOUR_PX - 4);
              const overlapping = timed.filter((o) => o.time === t.time);
              const col = overlapping.indexOf(t);
              const width = `calc((100% - 4.5rem) / ${overlapping.length})`;
              return (
                <div key={`${t.id}-${i}`} className="absolute px-0.5" style={{ top: top + 2, height, left: `calc(4rem + ${col} * (100% - 4.5rem) / ${overlapping.length})`, width }}>
                  <div className="h-full overflow-hidden rounded-md border-l-4 border-accent bg-selected">
                    <TaskChip task={t} day={day} onOpen={onOpen} onSave={onSave} />
                    {height > 60 ? <p className="px-2 text-2xs text-ink-3">{t.minutes} min</p> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <ResizeGrip bothWays label="Resize the schedule: arrow keys change the size" grip={grip} />
      </section>

      <div className="flex min-w-0 flex-col gap-4 lg:[grid-column:span_var(--w)]" style={{ "--w": 12 - w } as CSSProperties}>
        <TaskList title="Any time today" empty="Tasks without a time show here." tasks={anytime} day={day} onOpen={onOpen} onSave={onSave} onDrop={drop({ date: day, time: null })} />
        {late.length ? <TaskList title="Overdue" tasks={late} day={null} onOpen={onOpen} onSave={onSave} tone="danger" /> : null}
        <TaskList title="Someday" empty="Tasks with no date. Add “someday” to a task, or drag one here." tasks={someday} day={null} onOpen={onOpen} onSave={onSave} onDrop={drop({ date: null, time: null, repeat: "none" })} />
        <DayDoodle day={day} />
      </div>
    </div>
  );
}

function NowLine() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < 6 || h > 24) return null;
  return <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: (h - 6) * HOUR_PX, left: "3.5rem" }} />;
}

function TaskList({ title, empty, tasks, day, onOpen, onSave, onDrop, tone }: { title: string; empty?: string; tasks: Task[]; day: string | null; onOpen: (t: Task, d: string | null) => void; onSave: (t: Task) => void; onDrop?: (e: DragEvent) => void; tone?: "danger" }) {
  const frame = useRef<HTMLDivElement>(null);
  const [saved, keep] = useSavedSize(`planner:${title}`);
  const { size, resizing, grip } = useBoxSize({ box: frame, saved, onSave: keep });
  const body = (
    <>
      <h4 className={cx("mb-2 text-sm font-semibold", tone === "danger" && "text-danger")}>
        {title} {tasks.length ? <span className="font-normal text-ink-3">· {tasks.length}</span> : null}
      </h4>
      {tasks.length ? (
        <ul className="flex flex-col gap-1.5">
          {tasks.map((t) => (
            <li key={t.id}>
              <TaskChip task={t} day={day ?? t.date} onOpen={onOpen} onSave={onSave} />
            </li>
          ))}
        </ul>
      ) : empty ? (
        <p className="text-xs text-ink-3">{empty}</p>
      ) : null}
    </>
  );
  return (
    <div ref={frame} className={cx("relative overflow-hidden rounded-lg border bg-app", resizing ? "select-none border-accent" : "border-line-subtle")} style={{ height: size.h }}>
      {onDrop ? (
        <DropZone onDrop={onDrop} label={title} className="h-full overflow-y-auto p-3 pb-5 transition-colors">
          {body}
        </DropZone>
      ) : (
        <section className="h-full overflow-y-auto p-3 pb-5">{body}</section>
      )}
      <ResizeGrip label={`Resize ${title}: arrow keys change the height`} grip={grip} />
    </div>
  );
}

// ---- Week ---------------------------------------------------------------------------------

function WeekView({ tasks, day, today, onOpen, onSave, drop, onPickDay, keep }: { tasks: Task[]; day: string; today: string; onOpen: (t: Task, d: string | null) => void; onSave: (t: Task) => void; drop: Drop; onPickDay: (d: string) => void; keep: Keep }) {
  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
      {weekDays(day).map((d) => {
        const list = tasksOn(tasks, d).filter((t) => keep(t, d));
        return (
          <DropZone key={d} label={longDate.format(parseDay(d))} onDrop={drop({ date: d })} className={cx("flex min-h-40 flex-col gap-1.5 rounded-lg border p-2 transition-colors", d === today ? "border-accent bg-selected/40" : "border-line-subtle bg-app")}>
            <button type="button" onClick={() => onPickDay(d)} className="mb-1 flex items-baseline gap-1.5 rounded-sm text-left outline-none hover:text-accent focus-visible:shadow-focus">
              <span className="text-xs font-medium text-ink-3">{shortDay.format(parseDay(d))}</span>
              <span className={cx("text-md font-semibold", d === today && "text-accent")}>{parseDay(d).getDate()}</span>
            </button>
            {list.map((t) => (
              <TaskChip key={t.id} task={t} day={d} onOpen={onOpen} onSave={onSave} />
            ))}
          </DropZone>
        );
      })}
    </div>
  );
}

// ---- Month --------------------------------------------------------------------------------

function MonthView({ tasks, day, today, drop, onPickDay, keep }: { tasks: Task[]; day: string; today: string; drop: Drop; onPickDay: (d: string) => void; keep: Keep }) {
  const grid = monthGrid(day);
  return (
    <div className="mt-4 overflow-x-auto">
      <div className="grid min-w-[640px] grid-cols-7 gap-px overflow-hidden rounded-lg border border-line-subtle bg-line-subtle">
        {grid.slice(0, 7).map((d) => (
          <div key={`h-${d}`} className="bg-app px-2 py-1 text-2xs font-medium text-ink-3">
            {shortDay.format(parseDay(d))}
          </div>
        ))}
        {grid.map((d) => {
          const list = tasksOn(tasks, d).filter((t) => keep(t, d));
          const done = list.filter((t) => isDone(t, d)).length;
          return (
            <DropZone key={d} onDrop={drop({ date: d })} className={cx("min-h-24 bg-surface p-1.5 transition-colors", !sameMonth(d, day) && "bg-app text-ink-3")}>
              <button type="button" onClick={() => onPickDay(d)} aria-label={`${longDate.format(parseDay(d))}, ${list.length} tasks`} className="flex w-full flex-col items-stretch gap-0.5 rounded-sm text-left outline-none focus-visible:shadow-focus">
                <span className={cx("grid size-6 place-items-center rounded-full text-xs font-medium", d === today && "bg-accent text-accent-ink")}>{parseDay(d).getDate()}</span>
                {list.slice(0, 3).map((t) => (
                  <span key={t.id} className={cx("flex items-center gap-1 truncate rounded px-1 text-2xs", isDone(t, d) ? "text-ink-3 line-through" : "bg-selected text-ink")}>
                    {t.time ? <span className="shrink-0 text-ink-3">{timeLabel(t.time)}</span> : null}
                    <span className="truncate">{t.title}</span>
                  </span>
                ))}
                {list.length > 3 ? <span className="px-1 text-2xs text-ink-3">+{list.length - 3} more</span> : null}
                {list.length && done === list.length ? <span className="px-1 text-2xs text-ok">All done</span> : null}
              </button>
            </DropZone>
          );
        })}
      </div>
    </div>
  );
}

// ---- Doodle per day -----------------------------------------------------------------------

function DayDoodle({ day }: { day: string }) {
  const { createFile, snapshot } = useLibrary();
  const toast = useToast();
  const [state, setState] = useState<{ day: string; image: string | null } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let live = true;
    plannerStore
      .getDoodle(day)
      .then((d) => live && setState({ day, image: d?.image ?? null }))
      .catch(() => live && setState({ day, image: null }));
    return () => {
      live = false;
    };
  }, [day]);

  const change = (png: string | null) => {
    setState({ day, image: png });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (png) void plannerStore.putDoodle({ day, image: png, updatedAt: Date.now() });
      else void plannerStore.deleteDoodle(day);
    }, 400);
  };

  const saveToLibrary = async () => {
    if (!state?.image) return;
    try {
      const blob = await (await fetch(state.image)).blob();
      const name = uniqueName(`Doodle ${day}.png`, takenNames(snapshot, null));
      await createFile(name, null, new Blob([blob], { type: "image/png" }));
      toast.show({ message: `Saved “${name}” to your Library.` });
    } catch {
      toast.show({ message: "Couldn't save the doodle.", tone: "danger" });
    }
  };

  return (
    <section aria-label="Doodle" className="rounded-lg border border-line-subtle bg-app p-3">
      <h4 className="mb-2 text-sm font-semibold">Doodle</h4>
      {state && state.day === day ? (
        <DoodlePad
          key={day}
          image={state.image}
          onChange={change}
          height={200}
          actions={
            <IconButton label="Save the doodle to your Library as a picture" size="sm" disabled={!state.image} onClick={() => void saveToLibrary()}>
              <ImageDown size={14} aria-hidden />
            </IconButton>
          }
        />
      ) : (
        <div className="h-[200px] rounded-md bg-surface" />
      )}
    </section>
  );
}

// ---- Editor -------------------------------------------------------------------------------

const REMINDERS: { label: string; value: number | null }[] = [
  { label: "No reminder", value: null },
  { label: "At the start", value: 0 },
  { label: "5 minutes before", value: 5 },
  { label: "15 minutes before", value: 15 },
  { label: "30 minutes before", value: 30 },
  { label: "1 hour before", value: 60 },
  { label: "1 day before", value: 1440 },
];
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const selectClass = "h-9 w-full rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus";

function TaskEditor({ task, day, onClose, onSave, onDelete }: { task: Task; day: string | null; onClose: () => void; onSave: (t: Task) => void; onDelete: (t: Task) => void }) {
  const { snapshot } = useLibrary();
  const router = useRouter();
  const [t, setT] = useState(task);
  const set = (p: Partial<Task>) => setT((x) => ({ ...x, ...p }));
  const files = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files.filter((f) => fileActive(fm, f)).sort((a, b) => a.name.localeCompare(b.name));
  }, [snapshot]);
  const linked = t.fileIds.map((id) => files.find((f) => f.id === id)).filter((f): f is FileRecord => !!f);
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Task"
      width={520}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-danger hover:text-danger" icon={<Trash2 size={14} aria-hidden />} onClick={() => onDelete(task)}>
            Delete
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!t.title.trim()} onClick={() => onSave({ ...t, title: t.title.trim() })}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="Title" value={t.title} onChange={(e) => set({ title: e.target.value })} autoFocus />
        <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
          Notes
          <textarea value={t.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} className="rounded-sm border border-line bg-surface p-2 text-sm text-ink outline-none focus-visible:shadow-focus" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
            Date
            <span className="flex gap-1">
              <input type="date" value={t.date ?? ""} onChange={(e) => set({ date: e.target.value || null })} className={selectClass} />
              {t.date ? (
                <IconButton label="No date (Someday)" size="sm" onClick={() => set({ date: null, time: null, repeat: "none" })}>
                  <X size={14} aria-hidden />
                </IconButton>
              ) : null}
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
            Time
            <span className="flex gap-1">
              <input type="time" value={t.time ?? ""} disabled={!t.date} onChange={(e) => set({ time: e.target.value || null })} className={selectClass} />
              {t.time ? (
                <IconButton label="Any time" size="sm" onClick={() => set({ time: null })}>
                  <X size={14} aria-hidden />
                </IconButton>
              ) : null}
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
            Length
            <select value={t.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })} className={selectClass}>
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60} h${m % 60 ? ` ${m % 60} min` : ""}`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
            Repeats
            <select value={t.repeat} disabled={!t.date} onChange={(e) => set({ repeat: e.target.value as Repeat })} className={selectClass}>
              {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => (
                <option key={r} value={r}>
                  {REPEAT_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
            Status
            <select
              value={t.repeat !== "none" ? (isDone(t, day) ? "done" : "todo") : t.status}
              onChange={(e) => {
                const v = e.target.value as Task["status"];
                if (t.repeat !== "none" && day) setT((x) => (isDone(x, day) === (v === "done") ? x : toggleDone(x, day)));
                else set({ status: v });
              }}
              className={selectClass}
            >
              <option value="todo">To do</option>
              {t.repeat === "none" ? <option value="doing">In progress</option> : null}
              <option value="done">{t.repeat !== "none" && day ? `Done on ${shortDate.format(parseDay(day))}` : "Done"}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
            Reminder
            <select value={t.remindBefore ?? ""} disabled={!t.date} onChange={(e) => set({ remindBefore: e.target.value === "" ? null : Number(e.target.value) })} className={selectClass}>
              {REMINDERS.map((r) => (
                <option key={r.label} value={r.value ?? ""}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Segmented<Priority>
          label="Priority"
          value={t.priority}
          onValueChange={(priority) => set({ priority })}
          options={(["none", "low", "medium", "high"] as Priority[]).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
        />
        {t.remindBefore !== null ? (
          <p className="text-xs text-ink-3">
            {perm === "granted"
              ? "Crate will notify you while it's open in a tab or the Mac app."
              : perm === "unsupported"
                ? "Reminders show inside Crate while it's open."
                : "Reminders show inside Crate while it's open. "}
            {perm === "default" ? (
              <button type="button" className="font-medium text-accent hover:underline" onClick={() => void Notification.requestPermission().then(setPerm)}>
                Also show system notifications
              </button>
            ) : null}
          </p>
        ) : null}
        <div>
          <div className="mb-1 text-xs font-medium text-ink-2">Linked files</div>
          {linked.length ? (
            <ul className="mb-2 flex flex-col gap-1">
              {linked.map((f) => (
                <li key={f.id} className="flex items-center gap-2 text-sm">
                  <Paperclip size={13} aria-hidden className="text-ink-3" />
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-accent hover:underline" onClick={() => router.push(fileHref(f.id))}>
                    {f.name}
                  </button>
                  <IconButton label={`Unlink ${f.name}`} size="sm" onClick={() => set({ fileIds: t.fileIds.filter((id) => id !== f.id) })}>
                    <X size={13} aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          ) : null}
          <select
            aria-label="Link a file from your library"
            value=""
            onChange={(e) => e.target.value && set({ fileIds: [...t.fileIds, e.target.value] })}
            className={selectClass}
          >
            <option value="">{files.length ? "Link a file…" : "No files in your library yet"}</option>
            {files
              .filter((f) => !t.fileIds.includes(f.id))
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
        </div>
      </div>
    </Dialog>
  );
}

function NameTemplate({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState("My day");
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Save this day as a template"
      description="Its tasks and times are saved. Add them to any day from Planner templates."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="planner-template-form" disabled={!name.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form
        id="planner-template-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} />
      </form>
    </Dialog>
  );
}

