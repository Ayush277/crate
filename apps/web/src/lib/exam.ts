/** Turns a syllabus and an exam date into a day-by-day plan, kept as ordinary Planner tasks. */
import { addDays, parseDay } from "@/lib/planner/model";

export interface ExamSetup {
  name: string;
  /** The exam's day, YYYY-MM-DD. */
  date: string;
  /** Minutes to study a day. */
  perDay: number;
  /** Days of the week without study, 0 for Sunday. */
  off: number[];
  topics: string[];
}
export interface Step {
  kind: "learn" | "review" | "final";
  topics: string[];
  minutes: number;
}
export interface PlanDay {
  day: string;
  steps: Step[];
}
export interface ExamPlan {
  days: PlanDay[];
  /** Said beside the plan when it's tight. */
  note: string | null;
}

export const MAX_TOPICS = 150;
const tidy = (s: string) => s.replace(/[*_`#]+/g, "").replace(/\s+/g, " ").replace(/[\s:;,.–—-]+$/, "").trim();
const MARK = /^(?:(?:unit|chapter|module|topic|lesson|section|part|week)\s*[-–:.]?\s*(?:\d+|[ivxlc]+)\b\s*[-–:.)]*\s*|\(?\d{1,2}(?:\.\d{1,2})*[.):]?\s+|\(?[a-z][.)]\s+|[-•▪◦●*–]\s+|#{1,6}\s+)/i;
/** Lines a syllabus has that aren't something to study. */
const NOISE = /^(?:syllabus|contents?|index|references?|text ?books?|reference books?|course (?:code|objectives?|outcomes?)|credits?|marks?|total|semester|page|unit|chapter|module|hours?|l\s*t\s*p)\b[\s:\d.]*$/i;

/** Topics in notes or a syllabus: its headings and numbered or bulleted lines, or every short line when it has none. */
export function topicsFrom(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  const pick = (list: string[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const l of list) {
      const t = tidy(l);
      const k = t.toLowerCase();
      if (t.length < 3 || t.length > 110 || !/\p{L}{2}/u.test(t) || NOISE.test(t) || seen.has(k)) continue;
      seen.add(k);
      out.push(t);
      if (out.length >= MAX_TOPICS) break;
    }
    return out;
  };
  const marked = pick(lines.filter((l) => MARK.test(l)).map((l) => l.replace(MARK, "") || l));
  if (marked.length >= 3) return marked;
  // Syllabuses often put a unit's topics on one line, with commas or dashes between them.
  const split = lines.flatMap((l) => (l.length > 60 && /[,;]|\s[–-]\s/.test(l) ? l.split(/[,;]|\s[–-]\s/) : [l]));
  return pick(split.filter((l) => l.trim().split(/\s+/).length <= 12));
}

/** Days to study on, from `today` up to the day before the exam. */
export function studyDays(today: string, exam: string, off: readonly number[]): string[] {
  const out: string[] = [];
  for (let d = today; d < exam && out.length < 400; d = addDays(d, 1)) if (!off.includes(parseDay(d).getDay())) out.push(d);
  return out;
}

/** Splits a list into `n` runs in order, as even as they can be. */
function share<T>(list: readonly T[], n: number): T[][] {
  return Array.from({ length: n }, (_, i) => list.slice(Math.round((i * list.length) / n), Math.round(((i + 1) * list.length) / n)));
}
const five = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/**
 * New topics are spread over most of the days, in order. What was learnt comes back three study days
 * later for a short review, and the last days before the exam go over everything once more.
 */
export function planExam(e: Pick<ExamSetup, "date" | "perDay" | "off" | "topics">, today: string): ExamPlan {
  const days = studyDays(today, e.date, e.off);
  if (!days.length || !e.topics.length) return { days: [], note: null };
  const last = days.length >= 5 ? Math.max(1, Math.round(days.length * 0.2)) : days.length >= 2 ? 1 : 0;
  const learn = days.length - last;
  // Fewer topics than days: leave gaps between them, not all the free days at the end.
  const batches = share(e.topics, learn);
  const recap = share(e.topics, last || 1);
  const out: PlanDay[] = days.map((day, i) => {
    if (i >= learn) return { day, steps: recap[i - learn]!.length ? [{ kind: "final", topics: recap[i - learn]!, minutes: five(e.perDay) }] : [] };
    const fresh = batches[i]!;
    const back = i >= 3 ? batches[i - 3]! : [];
    const review = back.length ? five(fresh.length ? e.perDay * 0.25 : e.perDay * 0.5) : 0;
    const each = fresh.length ? five((e.perDay - review) / fresh.length) : 0;
    return { day, steps: [...fresh.map((t): Step => ({ kind: "learn", topics: [t], minutes: each })), ...(back.length ? [{ kind: "review" as const, topics: back, minutes: review }] : [])] };
  });
  const most = Math.max(...batches.map((b) => b.length));
  const each = Math.floor((e.perDay * 0.75) / most);
  const note = each < 15 ? `That's up to ${most} new topics a day, about ${Math.max(1, each)} minutes for each. More time a day, or fewer topics, would help.` : null;
  return { days: out.filter((d) => d.steps.length), note };
}

export const stepTitle = (s: Step) => (s.kind === "learn" ? s.topics[0]! : `${s.kind === "review" ? "Review" : "Go over"}: ${s.topics.join(", ")}`).slice(0, 200);
