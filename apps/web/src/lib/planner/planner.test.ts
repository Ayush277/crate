import { describe, expect, it } from "vitest";
import { addDays, applyTemplate, isDone, monthGrid, newTask, occursOn, overdue, parseQuickAdd, PLANNER_TEMPLATES, reminderAt, tasksOn, toggleDone, weekStart } from "./model";

const today = "2026-12-16"; // a Wednesday

describe("planner dates", () => {
  it("weeks start on Monday and month grids are 6 weeks", () => {
    expect(weekStart(today)).toBe("2026-12-14");
    const g = monthGrid(today);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("repeats", () => {
  it("daily, weekdays, weekly and monthly", () => {
    const base = { title: "x", date: today };
    expect(occursOn(newTask({ ...base, repeat: "daily" }), "2026-12-20")).toBe(true);
    expect(occursOn(newTask({ ...base, repeat: "daily" }), "2026-12-15")).toBe(false);
    expect(occursOn(newTask({ ...base, repeat: "weekdays" }), "2026-12-19")).toBe(false);
    expect(occursOn(newTask({ ...base, repeat: "weekly" }), "2026-12-23")).toBe(true);
    expect(occursOn(newTask({ ...base, repeat: "weekly" }), "2026-12-24")).toBe(false);
    const eom = newTask({ title: "rent", date: "2026-01-31", repeat: "monthly" });
    expect(occursOn(eom, "2026-02-28")).toBe(true);
    expect(occursOn(eom, "2026-03-31")).toBe(true);
  });

  it("repeating tasks are done per date", () => {
    const t = toggleDone(newTask({ title: "gym", date: today, repeat: "daily" }), today);
    expect(isDone(t, today)).toBe(true);
    expect(isDone(t, addDays(today, 1))).toBe(false);
  });

  it("orders a day: timed first, done last; finds overdue", () => {
    const a = newTask({ title: "a", date: today, priority: "high" }, 1);
    const b = newTask({ title: "b", date: today, time: "09:00" }, 2);
    const c = toggleDone(newTask({ title: "c", date: today, time: "08:00" }, 3), today);
    expect(tasksOn([a, b, c], today).map((t) => t.title)).toEqual(["b", "a", "c"]);
    expect(overdue([newTask({ title: "old", date: "2026-12-01" })], today)).toHaveLength(1);
  });

  it("reminders are relative to the start time", () => {
    const t = newTask({ title: "call", date: today, time: "15:00", remindBefore: 10 });
    expect(new Date(reminderAt(t, today)!).getHours()).toBe(14);
    expect(new Date(reminderAt(t, today)!).getMinutes()).toBe(50);
    expect(reminderAt({ ...t, remindBefore: null }, today)).toBeNull();
  });
});

describe("quick add", () => {
  it("reads dates, times, priority and repeats out of the title", () => {
    expect(parseQuickAdd("Call Sam tomorrow 3pm !high", today)).toEqual({ title: "Call Sam", date: "2026-12-17", time: "15:00", priority: "high", repeat: "none" });
    expect(parseQuickAdd("Gym every weekday 7:00", today)).toMatchObject({ title: "Gym", date: today, time: "07:00", repeat: "weekdays" });
    expect(parseQuickAdd("Team sync friday 10:30am", today)).toMatchObject({ title: "Team sync", date: "2026-12-18", time: "10:30" });
    expect(parseQuickAdd("Piano every monday", today)).toMatchObject({ title: "Piano", date: "2026-12-21", repeat: "weekly" });
    expect(parseQuickAdd("Send the return by 11 Jan", today)).toMatchObject({ title: "Send the return", date: "2027-01-11" });
    expect(parseQuickAdd("Pay the bill on 5th january 2028", today)).toMatchObject({ title: "Pay the bill", date: "2028-01-05" });
    expect(parseQuickAdd("Rent March 1", today)).toMatchObject({ title: "Rent", date: "2027-03-01" });
    expect(parseQuickAdd("Plan 31 Feb", today)).toMatchObject({ title: "Plan 31 Feb", date: null });
    expect(parseQuickAdd("Buy milk", today)).toMatchObject({ title: "Buy milk", date: null, time: null });
    expect(parseQuickAdd("Wedding plans", today)).toMatchObject({ title: "Wedding plans", date: null });
  });

  it("templates add their tasks to a day", () => {
    const ts = applyTemplate(PLANNER_TEMPLATES[0]!, today);
    expect(ts.length).toBeGreaterThan(3);
    expect(ts.every((t) => t.date === today)).toBe(true);
  });
});

describe("status chips", () => {
  it("counts each day's occurrences, with repeating tasks done per day", async () => {
    const { newTask, statusCounts, toggleDone } = await import("./model");
    const gym = newTask({ title: "Gym", date: "2026-12-14", repeat: "daily" });
    const report = newTask({ title: "Report", date: "2026-12-14", status: "doing" });
    const read = newTask({ title: "Read", date: null });
    const tasks = [toggleDone(gym, "2026-12-14"), report, read];
    expect(statusCounts(tasks, ["2026-12-14"], true)).toEqual({ all: 3, todo: 1, doing: 1, done: 1 });
    expect(statusCounts(tasks, ["2026-12-14", "2026-12-15"], false)).toEqual({ all: 3, todo: 1, doing: 1, done: 1 });
  });
});
