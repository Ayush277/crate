"use client";

import { Button, cx, IconButton, Segmented, Tooltip, useToast, NameText } from "@crate/ui";
import { CalendarCheck2, CalendarPlus, Download, EyeOff, Loader2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DayTile } from "@/components/dates/coming-up";
import { dateTitle, inDays, useFileDates, type FileDate } from "@/components/dates/use-file-dates";
import { useShell } from "@/components/shell/shell-context";
import { calendarFile } from "@/lib/dates/ics";
import { hideDate } from "@/lib/dates/kept";
import { downloadBlob } from "@/lib/download";
import { fileHref } from "@/lib/places";
import { newTask, parseDay, type Task } from "@/lib/planner/model";
import { PLANNER_CHANGED, plannerStore } from "@/lib/planner/store";
import { panel } from "./common";

const GROUPS = [
  { title: "In the next week", from: 0, to: 7 },
  { title: "In the next month", from: 8, to: 31 },
  { title: "Later", from: 32, to: Infinity },
];
const full = (day: string) => parseDay(day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" });

/** Every date still to come that Crate found in your files, and ways to be reminded of it. */
export default function DatesTool() {
  const dates = useFileDates();
  const { prefs, setPrefs } = useShell();
  const toast = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [showHidden, setShowHidden] = useState(false);

  const refresh = useCallback(() => plannerStore.allTasks().then(setTasks, () => undefined), []);
  useEffect(() => {
    void refresh();
    window.addEventListener(PLANNER_CHANGED, refresh);
    return () => window.removeEventListener(PLANNER_CHANGED, refresh);
  }, [refresh]);

  const on = prefs.fileDates && prefs.readText;
  const list = dates?.filter((d) => d.hidden === showHidden) ?? [];
  const hidden = dates?.filter((d) => d.hidden).length ?? 0;
  const planned = (d: FileDate) => tasks.some((t) => t.date === d.day && t.fileIds.includes(d.file.id));

  const plan = async (d: FileDate) => {
    const task = newTask({ title: dateTitle(d), notes: d.line, date: d.day, fileIds: [d.file.id], priority: "high", remindBefore: 0 });
    try {
      await plannerStore.putTask(task);
      window.dispatchEvent(new Event(PLANNER_CHANGED));
      toast.show({
        message: `In the Planner for ${full(d.day)}.`,
        action: { label: "Undo", onClick: () => void plannerStore.deleteTask(task.id).then(() => window.dispatchEvent(new Event(PLANNER_CHANGED))) },
      });
    } catch {
      toast.show({ message: "That couldn't be saved on this device.", tone: "danger" });
    }
  };
  const calendar = (some: FileDate[], name: string) => downloadBlob(name, calendarFile(some.map((d) => ({ key: d.key, day: d.day, title: dateTitle(d), note: d.line }))));

  return (
    <div className="space-y-4">
      <div className={cx(panel, "flex flex-wrap items-center gap-3")}>
        <div className="min-w-[220px] flex-1">
          <p className="text-sm font-semibold">Look for dates in my files</p>
          <p className="mt-0.5 max-w-[62ch] text-xs text-ink-2">
            Due dates, last dates and expiry dates, read on this device. Crate says so the day before and on the day while it&apos;s open. For an alert when it&apos;s closed, save them to your calendar.
          </p>
        </div>
        {list.length && !showHidden ? (
          <Button icon={<Download size={14} aria-hidden />} onClick={() => calendar(list, "Dates from Crate.ics")}>
            Save all to calendar
          </Button>
        ) : null}
        <Segmented<"on" | "off">
          label="Look for dates in my files"
          value={on ? "on" : "off"}
          onValueChange={(v) => setPrefs(v === "on" ? { fileDates: true, readText: true } : { fileDates: false })}
          options={[
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
        />
      </div>

      {!on ? null : !dates ? (
        <Loader2 size={18} aria-label="Looking" className="m-8 animate-spin text-ink-3 motion-reduce:animate-none" />
      ) : list.length ? (
        GROUPS.map((g) => {
          const some = list.filter((d) => d.left >= g.from && d.left <= g.to);
          if (!some.length) return null;
          return (
            <section key={g.title} aria-label={g.title}>
              <h3 className="mb-2 mt-6 text-sm font-semibold text-ink">{g.title}</h3>
              <ul className={cx(panel, "divide-y divide-line-subtle p-0")}>
                {some.map((d) => (
                  <li key={d.key} className="flex items-center gap-3 px-4 py-3">
                    <DayTile day={d.day} soon={d.left <= 1} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">
                        <span className="font-medium">{d.what}</span>
                        <span className="text-ink-3">
                          {" "}
                          · {inDays(d.left).toLowerCase()}, {full(d.day)}
                        </span>
                      </p>
                      <Link href={fileHref(d.file.id)} className="block rounded-xs text-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
                        <NameText name={d.file.name} />
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-ink-3" title={d.line}>
                        “{d.line}”
                      </p>
                    </div>
                    {showHidden ? (
                      <Button size="sm" icon={<Undo2 size={14} aria-hidden />} onClick={() => hideDate(d.key, false)}>
                        Show again
                      </Button>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1">
                        {planned(d) ? (
                          <span className="flex items-center gap-1.5 px-2 text-xs text-ink-2">
                            <CalendarCheck2 size={14} aria-hidden className="text-ok" /> In Planner
                          </span>
                        ) : (
                          <Button size="sm" icon={<CalendarPlus size={14} aria-hidden />} onClick={() => void plan(d)}>
                            Planner
                          </Button>
                        )}
                        <Tooltip content="Save to your calendar">
                          <IconButton label={`Save ${dateTitle(d)} to your calendar`} size="sm" onClick={() => calendar([d], `${dateTitle(d).replace(/[/\\:]/g, " -")}.ics`)}>
                            <Download size={14} aria-hidden />
                          </IconButton>
                        </Tooltip>
                        <Tooltip content="Hide this date">
                          <IconButton label={`Hide ${dateTitle(d)}`} size="sm" onClick={() => hideDate(d.key)}>
                            <EyeOff size={14} aria-hidden />
                          </IconButton>
                        </Tooltip>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <div className={cx(panel, "flex items-center gap-3")}>
          <CalendarCheck2 size={20} aria-hidden className="shrink-0 text-ok" />
          <div>
            <p className="text-sm font-semibold">{showHidden ? "Nothing hidden" : "No dates to come"}</p>
            <p className="text-xs text-ink-2">Crate takes a date only when the words beside it say what it&apos;s for, such as “Due date” or “Valid until”. Dates in spreadsheets aren&apos;t looked at.</p>
          </div>
        </div>
      )}
      {on && (hidden || showHidden) ? (
        <button type="button" onClick={() => setShowHidden(!showHidden)} className="rounded-xs text-xs font-medium text-ink-3 outline-none hover:text-ink focus-visible:shadow-focus">
          {showHidden ? "Back to dates to come" : `${hidden} hidden`}
        </button>
      ) : null}
    </div>
  );
}
