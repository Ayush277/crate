/**
 * The Planner's data and rules, kept pure so they can be tested: tasks, dates, repeats,
 * quick-add parsing and planner templates. Storage is in store.ts.
 */

export type Priority = "none" | "low" | "medium" | "high";
export type Status = "todo" | "doing" | "done";
export type Repeat = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface Task {
  id: string;
  title: string;
  notes: string;
  /** Day as YYYY-MM-DD, or null for "someday" (the inbox). */
  date: string | null;
  /** Start time as HH:MM for time-blocking, or null for "any time that day". */
  time: string | null;
  /** Length of the block in minutes. */
  minutes: number;
  priority: Priority;
  /** For one-off tasks. Repeating tasks use doneOn per date. */
  status: Status;
  repeat: Repeat;
  /** Minutes before the start to remind, or null. Needs a time (or reminds at 9:00). */
  remindBefore: number | null;
  /** Library files linked to the task, by id. */
  fileIds: string[];
  /** Repeating tasks: the dates (YYYY-MM-DD) they were done on. */
  doneOn: string[];
  createdAt: number;
  /** Who does it, when it isn't you. */
  who?: string;
}

export interface PlannerTemplate {
  id: string;
  name: string;
  description: string;
  /** Tasks to add to a day; times are kept, dates are set when applied. */
  tasks: Pick<Task, "title" | "time" | "minutes" | "priority">[];
  builtIn?: boolean;
}

// ---- Dates (local time, as YYYY-MM-DD strings) ---------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}
export const addDays = (key: string, n: number) => {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
/** Monday of the week containing `key`. */
export function weekStart(key: string): string {
  const d = parseDay(key);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return addDays(key, -dow);
}
export const weekDays = (key: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(key), i));
/** The 6-week grid (Monday first) that shows the month containing `key`. */
export function monthGrid(key: string): string[] {
  const d = parseDay(key);
  const first = dayKey(new Date(d.getFullYear(), d.getMonth(), 1));
  const start = weekStart(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
export const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);

// ---- Repeats and completion -----------------------------------------------------------------

/** Whether the task shows on `day`. */
export function occursOn(t: Task, day: string): boolean {
  if (!t.date) return false;
  if (t.repeat === "none") return t.date === day;
  if (day < t.date) return false;
  const start = parseDay(t.date);
  const d = parseDay(day);
  switch (t.repeat) {
    case "daily":
      return true;
    case "weekdays":
      return d.getDay() !== 0 && d.getDay() !== 6;
    case "weekly":
      return d.getDay() === start.getDay();
    case "monthly": {
      // On the same date each month; on shorter months, on the last day.
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(start.getDate(), last);
    }
  }
}

export const isDone = (t: Task, day: string | null) => (t.repeat !== "none" && day ? t.doneOn.includes(day) : t.status === "done");

/** The task with its done state flipped for `day` (per date for repeating tasks). */
export function toggleDone(t: Task, day: string | null): Task {
  if (t.repeat !== "none" && day) return { ...t, doneOn: t.doneOn.includes(day) ? t.doneOn.filter((x) => x !== day) : [...t.doneOn, day] };
  return { ...t, status: t.status === "done" ? "todo" : "done" };
}

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2, none: 3 };

/** Tasks for one day: timed ones by time, then the rest by priority, done ones last. */
export function tasksOn(tasks: readonly Task[], day: string): Task[] {
  return tasks
    .filter((t) => occursOn(t, day))
    .sort((a, b) => Number(isDone(a, day)) - Number(isDone(b, day)) || (a.time ?? "99").localeCompare(b.time ?? "99") || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.createdAt - b.createdAt);
}

export const inbox = (tasks: readonly Task[]) => tasks.filter((t) => !t.date).sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.createdAt - b.createdAt);

/** One-off tasks from before `today` that aren't done. */
export const overdue = (tasks: readonly Task[], today: string) => tasks.filter((t) => t.repeat === "none" && t.date !== null && t.date < today && t.status !== "done");

// ---- Reminders --------------------------------------------------------------------------------

/** When a task's reminder for `day` is due (ms since epoch), or null. */
export function reminderAt(t: Task, day: string): number | null {
  if (t.remindBefore === null || !occursOn(t, day) || isDone(t, day)) return null;
  const d = parseDay(day);
  const [h, m] = (t.time ?? "09:00").split(":").map(Number);
  d.setHours(h!, m!, 0, 0);
  return d.getTime() - t.remindBefore * 60_000;
}

// ---- Quick add --------------------------------------------------------------------------------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/**
 * Reads a one-line task: "Call Sam tomorrow 3pm !high", "Gym every weekday 7:00",
 * "Rent on 1st monthly", "Send the return by 11 Jan". Words it understands are taken out of the title.
 */
export function parseQuickAdd(input: string, today: string): Pick<Task, "title" | "date" | "time" | "priority" | "repeat"> {
  let s = ` ${input.trim()} `;
  let date: string | null = null;
  let time: string | null = null;
  let priority: Priority = "none";
  let repeat: Repeat = "none";
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = s.match(re);
    if (m) {
      fn(m);
      if (m[0]) s = s.replace(m[0], " ");
    }
  };

  take(/\s!(high|h|3|medium|med|m|2|low|l|1)\b/i, (m) => {
    const v = m[1]!.toLowerCase();
    priority = v.startsWith("h") || v === "3" ? "high" : v.startsWith("m") || v === "2" ? "medium" : "low";
  });
  take(/\s(?:every\s+weekday|weekdays)\b/i, () => (repeat = "weekdays"));
  take(/\s(?:every\s+day|daily)\b/i, () => (repeat = "daily"));
  take(/\s(?:every\s+week|weekly)\b/i, () => (repeat = "weekly"));
  take(/\s(?:every\s+month|monthly)\b/i, () => (repeat = "monthly"));
  take(/\s(?:every\s+)(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i, (m) => {
    repeat = "weekly";
    date = nextWeekday(today, DAY_NAMES.indexOf(m[1]!.toLowerCase()), true);
  });
  take(/\s(today|tonight)\b/i, () => (date = today));
  take(/\s(?:(?:on|by|before)\s+)?(tomorrow|tmrw)\b/i, () => (date = addDays(today, 1)));
  take(/\s(?:(?:on|by|before)\s+)?(?:next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i, (m) => {
    const name = m[1]!.toLowerCase();
    const i = DAY_NAMES.findIndex((d) => d.startsWith(name.slice(0, 3)));
    date = nextWeekday(today, i, false);
  });
  const named = (day: string, month: string, year: string | undefined) => {
    const m = MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1;
    const [y] = today.split("-").map(Number);
    const at = (n: number) => `${n}-${pad(m)}-${pad(Number(day))}`;
    // With no year it's the coming one, unless it was only just missed.
    const it = year ? at(Number(year)) : at(y!) < addDays(today, -14) ? at(y! + 1) : at(y!);
    if (Number(day) < 1 || dayKey(parseDay(it)) !== it) return false;
    date = it;
    return true;
  };
  const before = s;
  take(new RegExp(`\\s(?:(?:on|by|before)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}\\b(?:,?\\s+(20\\d{2})\\b)?`, "i"), (m) => {
    if (!named(m[1]!, m[2]!, m[3])) m[0] = "";
  });
  if (s === before)
    take(new RegExp(`\\s(?:(?:on|by|before)\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:am|pm|:))(?:,?\\s+(20\\d{2})\\b)?`, "i"), (m) => {
      if (!named(m[2]!, m[1]!, m[3])) m[0] = "";
    });
  take(/\s(?:(?:on|by|before)\s+)?(\d{4}-\d{2}-\d{2})\b/, (m) => (date = m[1]!));
  take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i, (m) => {
    let h = Number(m[1]) % 12;
    if (m[3]!.toLowerCase() === "pm") h += 12;
    time = `${pad(h)}:${m[2] ?? "00"}`;
  });
  take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/, (m) => (time = `${pad(Number(m[1]))}:${m[2]}`));

  if (repeat !== "none" && !date) date = today;
  if (time && !date) date = today;
  const title = s.replace(/\s+/g, " ").trim() || input.trim();
  return { title, date, time, priority, repeat };
}

/** The next date on weekday `dow` (0 = Sunday) after today, or today itself if `includeToday`. */
function nextWeekday(today: string, dow: number, includeToday: boolean): string {
  const d = parseDay(today);
  let diff = (dow - d.getDay() + 7) % 7;
  if (diff === 0 && !includeToday) diff = 7;
  return addDays(today, diff);
}

export function newTask(fields: Partial<Task> & { title: string }, now = Date.now()): Task {
  return {
    id: crypto.randomUUID(),
    notes: "",
    date: null,
    time: null,
    minutes: 60,
    priority: "none",
    status: "todo",
    repeat: "none",
    remindBefore: null,
    fileIds: [],
    doneOn: [],
    createdAt: now,
    ...fields,
  };
}

/** Adds a template's tasks to `day`. */
export function applyTemplate(tpl: PlannerTemplate, day: string, now = Date.now()): Task[] {
  return tpl.tasks.map((t, i) => newTask({ ...t, date: day }, now + i));
}

/** Turns a day's tasks into a reusable template. */
export function templateFromDay(name: string, tasks: readonly Task[]): PlannerTemplate {
  return {
    id: crypto.randomUUID(),
    name,
    description: `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`,
    tasks: tasks.map((t) => ({ title: t.title, time: t.time, minutes: t.minutes, priority: t.priority })),
  };
}

export const PLANNER_TEMPLATES: PlannerTemplate[] = [
  {
    id: "workday",
    name: "Focused workday",
    description: "Plan, two deep-work blocks, email and a wrap-up.",
    builtIn: true,
    tasks: [
      { title: "Plan the day", time: "09:00", minutes: 15, priority: "medium" },
      { title: "Deep work", time: "09:30", minutes: 120, priority: "high" },
      { title: "Email and messages", time: "12:00", minutes: 30, priority: "low" },
      { title: "Lunch", time: "13:00", minutes: 45, priority: "none" },
      { title: "Deep work", time: "14:00", minutes: 120, priority: "high" },
      { title: "Wrap up and plan tomorrow", time: "17:30", minutes: 15, priority: "medium" },
    ],
  },
  {
    id: "study",
    name: "Study day",
    description: "Pomodoro-style study blocks with breaks and a review.",
    builtIn: true,
    tasks: [
      { title: "Study block 1", time: "09:00", minutes: 50, priority: "high" },
      { title: "Break", time: "09:50", minutes: 10, priority: "none" },
      { title: "Study block 2", time: "10:00", minutes: 50, priority: "high" },
      { title: "Break", time: "10:50", minutes: 10, priority: "none" },
      { title: "Practice questions", time: "14:00", minutes: 60, priority: "medium" },
      { title: "Review notes", time: "19:00", minutes: 30, priority: "medium" },
    ],
  },
  {
    id: "morning",
    name: "Morning routine",
    description: "Water, movement, a plan and a short read.",
    builtIn: true,
    tasks: [
      { title: "Glass of water", time: "07:00", minutes: 5, priority: "none" },
      { title: "Exercise", time: "07:10", minutes: 30, priority: "medium" },
      { title: "Shower and breakfast", time: "07:45", minutes: 30, priority: "none" },
      { title: "Read", time: "08:15", minutes: 20, priority: "low" },
    ],
  },
  {
    id: "weekly-reset",
    name: "Weekly reset",
    description: "Tidy up, review the week and plan the next one.",
    builtIn: true,
    tasks: [
      { title: "Clear inbox and downloads", time: null, minutes: 30, priority: "medium" },
      { title: "Review last week", time: null, minutes: 20, priority: "medium" },
      { title: "Plan next week's top 3", time: null, minutes: 20, priority: "high" },
      { title: "Groceries and errands", time: null, minutes: 60, priority: "low" },
    ],
  },
];

/** A task's status on one day: repeating tasks are done per day. */
export const occurrenceStatus = (t: Task, day: string | null): Status => (isDone(t, day) ? "done" : t.status === "doing" ? "doing" : "todo");

/** Live counts for the status chips: task occurrences on the given days, plus undated tasks when asked. */
export function statusCounts(tasks: readonly Task[], days: readonly string[], undated: boolean): Record<Status | "all", number> {
  const out = { all: 0, todo: 0, doing: 0, done: 0 };
  const add = (t: Task, d: string | null) => {
    out.all++;
    out[occurrenceStatus(t, d)]++;
  };
  for (const d of days) for (const t of tasksOn(tasks, d)) add(t, d);
  if (undated) for (const t of tasks) if (!t.date) add(t, null);
  return out;
}
