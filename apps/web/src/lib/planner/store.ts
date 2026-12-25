import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { PlannerTemplate, Task } from "./model";

/**
 * The Planner's tasks, your planner templates and doodles, in their own IndexedDB database on
 * this device (browser and Mac app alike). Nothing is uploaded.
 */

export const PLANNER_DB = "crate-planner";
/** Sent to the window when the Planner was changed from outside this page (the Mac app's menu bar panel). */
export const PLANNER_CHANGED = "crate:planner-changed";

export interface Doodle {
  /** The day (YYYY-MM-DD) it belongs to. */
  day: string;
  /** PNG as a data URL. */
  image: string;
  updatedAt: number;
}

interface PlannerDB extends DBSchema {
  tasks: { key: string; value: Task };
  templates: { key: string; value: PlannerTemplate };
  doodles: { key: string; value: Doodle };
}

const hearers = new Set<() => void>();
const changed = () => hearers.forEach((f) => f());
/** Runs after tasks change here, or in the Mac app's menu bar panel. */
export function onPlannerChange(fn: () => void): () => void {
  hearers.add(fn);
  window.addEventListener(PLANNER_CHANGED, fn);
  return () => {
    hearers.delete(fn);
    window.removeEventListener(PLANNER_CHANGED, fn);
  };
}

let dbPromise: Promise<IDBPDatabase<PlannerDB>> | null = null;
const db = () =>
  (dbPromise ??= openDB<PlannerDB>(PLANNER_DB, 1, {
    upgrade(d) {
      d.createObjectStore("tasks", { keyPath: "id" });
      d.createObjectStore("templates", { keyPath: "id" });
      d.createObjectStore("doodles", { keyPath: "day" });
    },
  }));

export const plannerStore = {
  allTasks: async () => (await db()).getAll("tasks"),
  putTask: async (t: Task) => {
    await (await db()).put("tasks", t);
    changed();
  },
  putTasks: async (ts: Task[]) => {
    const tx = (await db()).transaction("tasks", "readwrite");
    await Promise.all([...ts.map((t) => tx.store.put(t)), tx.done]);
    changed();
  },
  deleteTask: async (id: string) => {
    await (await db()).delete("tasks", id);
    changed();
  },
  allTemplates: async () => (await db()).getAll("templates"),
  putTemplate: async (t: PlannerTemplate) => void (await (await db()).put("templates", t)),
  deleteTemplate: async (id: string) => (await db()).delete("templates", id),
  allDoodles: async () => (await db()).getAll("doodles"),
  getDoodle: async (day: string) => (await (await db()).get("doodles", day)) ?? null,
  putDoodle: async (d: Doodle) => void (await (await db()).put("doodles", d)),
  deleteDoodle: async (day: string) => (await db()).delete("doodles", day),
  async erase() {
    const d = await db();
    await Promise.all([d.clear("tasks"), d.clear("templates"), d.clear("doodles")]);
    changed();
  },
};
