"use client";

import { useToast } from "@crate/ui";
import { useEffect } from "react";
import { say } from "@/lib/notices";
import { addDays, dayKey, reminderAt, type Task } from "@/lib/planner/model";
import { plannerStore } from "@/lib/planner/store";

const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

// ---- Reminders ----------------------------------------------------------------------------

const FIRED_KEY = "crate.planner.fired.v1";

/**
 * Shows due planner reminders anywhere in Crate while it's open: a toast, and a system
 * notification if allowed. Mounted once in the app shell; reads the tasks every 30 seconds.
 */
export function PlannerReminders() {
  const toast = useToast();
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      let tasks: Task[];
      try {
        tasks = await plannerStore.allTasks();
      } catch {
        return;
      }
      if (stopped || !tasks.length) return;
      const now = Date.now();
      let fired: string[] = [];
      try {
        fired = JSON.parse(localStorage.getItem(FIRED_KEY) ?? "[]") as string[];
      } catch {
        /* ignore */
      }
      const days = [dayKey(new Date()), addDays(dayKey(new Date()), 1)];
      let changed = false;
      for (const t of tasks) {
        for (const d of days) {
          const at = reminderAt(t, d);
          const key = `${t.id}:${d}`;
          if (at === null || now < at || now - at > 10 * 60_000 || fired.includes(key)) continue;
          fired.push(key);
          changed = true;
          const when = t.time ? ` at ${timeLabel(t.time)}` : "";
          toast.show({ message: `Reminder: ${t.title}${when}`, duration: 15_000 });
          say({ id: `remind:${key}`, tone: "soon", about: "reminder", title: t.title, ...(t.time ? { note: timeLabel(t.time) } : {}), href: "/app/planner/", quiet: true });
          if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Crate reminder", { body: `${t.title}${when}` });
        }
      }
      if (changed) localStorage.setItem(FIRED_KEY, JSON.stringify(fired.slice(-200)));
    };
    void check();
    const id = window.setInterval(() => void check(), 30_000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [toast]);
  return null;
}
