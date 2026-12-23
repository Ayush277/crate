/** The last seven days in Crate, from what's already on this device. */
import type { FileRecord } from "@crate/file-core";
import type { FocusDone } from "./focus";
import { addDays, dayKey, parseDay, type Task } from "./planner/model";

export interface WeekSummary {
  from: string;
  to: string;
  /** Files changed or added. */
  worked: number;
  added: number;
  opened: number;
  tasks: number;
  focus: number;
  /** Oldest first: whether anything happened that day. */
  days: { day: string; on: boolean }[];
}

export function weekOf(files: readonly FileRecord[], tasks: readonly Task[], focus: readonly FocusDone[], now = new Date()): WeekSummary {
  const to = dayKey(now);
  const from = addDays(to, -6);
  const start = parseDay(from).getTime();
  const end = now.getTime();
  const inside = (t: number | null | undefined): t is number => typeof t === "number" && t >= start && t <= end;
  const on = new Set<string>();
  const seen = (t: number) => on.add(dayKey(new Date(t)));
  let worked = 0;
  let added = 0;
  let opened = 0;
  for (const f of files) {
    if (f.trashedAt !== null) continue;
    const isNew = inside(f.createdAt);
    const changed = inside(f.modifiedAt);
    if (isNew) added++;
    if (isNew || changed) worked++;
    if (inside(f.openedAt)) opened++;
    for (const t of [f.createdAt, f.modifiedAt, f.openedAt]) if (inside(t)) seen(t);
  }
  let done = 0;
  for (const t of tasks) {
    const days = t.repeat === "none" ? (t.status === "done" && t.date ? [t.date] : []) : t.doneOn;
    for (const d of days) if (d >= from && d <= to) {
      done++;
      on.add(d);
    }
  }
  const sessions = focus.filter((x) => inside(x.at));
  for (const x of sessions) seen(x.at);
  return {
    from,
    to,
    worked,
    added,
    opened,
    tasks: done,
    focus: sessions.reduce((n, x) => n + x.seconds, 0),
    days: Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => ({ day, on: on.has(day) })),
  };
}
export const quietWeek = (w: WeekSummary) => !w.days.some((d) => d.on);
