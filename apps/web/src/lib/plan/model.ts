import { GRADIENTS } from "@/lib/docs/cover";
import type { Banner } from "@/lib/banners";

/**
 * An organizer page (.crateplan): a banner, icon and title, boxes of tick lists, and a calendar with
 * marked days. Plain JSON, so it stays readable outside Crate.
 */
export const PLAN_COLORS = ["blue", "green", "amber", "rose", "violet", "slate"] as const;
export type PlanColor = (typeof PLAN_COLORS)[number];
export const COLOR_CSS: Record<PlanColor, string> = { blue: "#3b6cf6", green: "#1f9d55", amber: "#d98a06", rose: "#e5484d", violet: "#8e4ec6", slate: "#64748b" };

export interface PlanItem {
  id: string;
  text: string;
  done: boolean;
  date?: string;
  time?: string;
}
export interface PlanBox {
  id: string;
  title: string;
  color: PlanColor;
  items: PlanItem[];
}
export interface PlanMark {
  id: string;
  date: string;
  label: string;
  color: PlanColor;
  time?: string;
}
export interface PlanDoc {
  crate: "plan";
  version: 1;
  title: string;
  icon: string | null;
  banner: Banner | null;
  notes: string;
  boxes: PlanBox[];
  marks: PlanMark[];
}

export const MAX_BOXES = 24;
export const MAX_ITEMS = 300;
export const MAX_MARKS = 2000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const color = (v: unknown): PlanColor => (PLAN_COLORS.includes(v as PlanColor) ? (v as PlanColor) : "blue");
export const newId = () => Math.random().toString(36).slice(2, 10);

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function banner(v: unknown): Banner | null {
  if (!v || typeof v !== "object") return null;
  const b = v as { kind?: unknown; id?: unknown; src?: unknown; y?: unknown };
  const y = typeof b.y === "number" && b.y >= 0 && b.y <= 100 ? b.y : 50;
  if (b.kind === "gradient" && typeof b.id === "string" && GRADIENTS.some((g) => g.id === b.id)) return { kind: "gradient", id: b.id, y };
  if (b.kind === "image" && typeof b.src === "string" && b.src.length < 4_000_000 && /^data:image\/(jpeg|png|webp);base64,/.test(b.src)) return { kind: "image", src: b.src, y };
  return null;
}

export function emptyPlan(title: string): PlanDoc {
  const item = (text: string, done = false): PlanItem => ({ id: newId(), text, done });
  return {
    crate: "plan",
    version: 1,
    title,
    icon: "🗓️",
    banner: { kind: "gradient", id: "lagoon" },
    notes: "",
    boxes: [
      { id: newId(), title: "Today", color: "blue", items: [item("Plan the day"), item("")].filter((i) => i.text) },
      { id: newId(), title: "This week", color: "green", items: [] },
      { id: newId(), title: "Ideas", color: "violet", items: [] },
      { id: newId(), title: "Errands", color: "amber", items: [] },
    ],
    marks: [],
  };
}

export function parsePlan(text: string): { ok: true; doc: PlanDoc } | { ok: false; message: string } {
  if (!text.trim()) return { ok: true, doc: emptyPlan("Organizer") };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, message: `It isn't valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!raw || typeof raw !== "object") return { ok: false, message: "It isn't an organizer page." };
  const r = raw as Record<string, unknown>;
  const boxes = (Array.isArray(r.boxes) ? r.boxes : []).slice(0, MAX_BOXES).flatMap((b): PlanBox[] => {
    if (!b || typeof b !== "object") return [];
    const x = b as Record<string, unknown>;
    const items = (Array.isArray(x.items) ? x.items : []).slice(0, MAX_ITEMS).flatMap((i): PlanItem[] => {
      if (!i || typeof i !== "object") return [];
      const y = i as Record<string, unknown>;
      const out: PlanItem = { id: str(y.id, 40) || newId(), text: str(y.text, 2000), done: y.done === true };
      if (typeof y.date === "string" && DAY.test(y.date)) out.date = y.date;
      if (typeof y.time === "string" && TIME.test(y.time)) out.time = y.time;
      return [out];
    });
    return [{ id: str(x.id, 40) || newId(), title: str(x.title, 200), color: color(x.color), items }];
  });
  const marks = (Array.isArray(r.marks) ? r.marks : []).slice(0, MAX_MARKS).flatMap((m): PlanMark[] => {
    if (!m || typeof m !== "object") return [];
    const x = m as Record<string, unknown>;
    if (typeof x.date !== "string" || !DAY.test(x.date)) return [];
    const out: PlanMark = { id: str(x.id, 40) || newId(), date: x.date, label: str(x.label, 300), color: color(x.color) };
    if (typeof x.time === "string" && TIME.test(x.time)) out.time = x.time;
    return [out];
  });
  return {
    ok: true,
    doc: { crate: "plan", version: 1, title: str(r.title, 300), icon: typeof r.icon === "string" && r.icon.length <= 16 ? r.icon : null, banner: banner(r.banner), notes: str(r.notes, 50_000), boxes, marks },
  };
}

export function serializePlan(doc: PlanDoc): string {
  return JSON.stringify(doc, null, 2) + "\n";
}

export function progress(doc: PlanDoc): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const b of doc.boxes)
    for (const i of b.items) {
      if (!i.text.trim()) continue;
      total++;
      if (i.done) done++;
    }
  return { done, total };
}

/** Six weeks of days for a month view, starting on Monday. */
export function monthDays(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

const compact = (day: string) => day.replaceAll("-", "");
function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return dayKey(new Date(y, m - 1, d + 1));
}
function timed(day: string, time: string, plusMinutes = 0): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const [h, min] = time.split(":").map(Number) as [number, number];
  const t = new Date(y, m - 1, d, h, min + plusMinutes);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}T${p(t.getHours())}${p(t.getMinutes())}00`;
}

/**
 * A link that opens Google Calendar's "new event" page with this filled in; you check it and press Save
 * there. Nothing is sent to Google until you do.
 */
export function googleCalendarLink(title: string, day: string, time?: string, details?: string): string {
  const dates = time ? `${timed(day, time)}/${timed(day, time, 60)}` : `${compact(day)}/${compact(nextDay(day))}`;
  const q = new URLSearchParams({ action: "TEMPLATE", text: title || "Untitled", dates });
  if (details) q.set("details", details);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Marked days and dated items as an .ics calendar, which Google Calendar, Apple Calendar and Outlook import. */
export function toIcs(doc: PlanDoc): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Crate//Organizer//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${icsText(doc.title || "Organizer")}`];
  const event = (uid: string, title: string, day: string, time?: string) => {
    lines.push("BEGIN:VEVENT", `UID:${uid}@crate`, `DTSTAMP:${stamp}`);
    if (time) lines.push(`DTSTART:${timed(day, time)}`, `DTEND:${timed(day, time, 60)}`);
    else lines.push(`DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(nextDay(day))}`);
    lines.push(`SUMMARY:${icsText(title || "Untitled")}`, "END:VEVENT");
  };
  for (const m of doc.marks) event(m.id, m.label, m.date, m.time);
  for (const b of doc.boxes) for (const i of b.items) if (i.date && i.text.trim()) event(i.id, i.text, i.date, i.time);
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/** Reads events from an .ics file (e.g. exported from Google Calendar) as marks: the title and the day. */
export function fromIcs(text: string, limit = 500): PlanMark[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const out: PlanMark[] = [];
  for (const block of unfolded.split("BEGIN:VEVENT").slice(1)) {
    const body = block.split("END:VEVENT")[0] ?? "";
    const summary = /^SUMMARY[^:]*:(.*)$/m.exec(body)?.[1]?.trim() ?? "";
    const start = /^DTSTART[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/m.exec(body);
    if (!start) continue;
    const mark: PlanMark = { id: newId(), date: `${start[1]}-${start[2]}-${start[3]}`, label: summary.replace(/\\([,;\\])/g, "$1").replace(/\\n/gi, " ").slice(0, 300), color: "slate" };
    if (start[4] && !/Z\s*$/m.test(body.match(/^DTSTART[^\n]*/m)?.[0] ?? "")) mark.time = `${start[4]}:${start[5]}`;
    out.push(mark);
    if (out.length >= limit) break;
  }
  return out;
}
