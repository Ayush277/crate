/** What a team holds: people, folders, tasks and approvals. Each is a row in the team's shared document. */
import { z } from "zod";
import type * as Y from "yjs";
import { addDays } from "@/lib/planner/model";
import { pubSchema, roomSchema } from "./keys";

const day = z.string().regex(/^\d{4}-\d\d-\d\d$/);

export const personSchema = z.object({ id: z.string(), name: z.string().max(60), color: z.string().catch("#5c6370"), phone: z.string().max(20).catch(""), pub: pubSchema, joined: z.number(), left: z.boolean().catch(false) });
export type Person = z.infer<typeof personSchema>;

export const teamTaskSchema = z.object({
  id: z.string(),
  title: z.string().max(300),
  who: z.string().nullable().catch(null),
  date: day.nullable().catch(null),
  note: z.string().max(2000).catch(""),
  by: z.string(),
  at: z.number(),
  /** When it was finished, and by whom. */
  done: z.number().nullable().catch(null),
  doneBy: z.string().nullable().catch(null),
});
export type TeamTask = z.infer<typeof teamTaskSchema>;

export const newTeamTask = (x: Pick<TeamTask, "title" | "who" | "date" | "by">): TeamTask => ({ id: crypto.randomUUID(), note: "", at: Date.now(), done: null, doneBy: null, ...x });

/** A folder's key: in the open for everyone in the team, or locked for each person who may see it. */
export const teamFolderSchema = z.object({
  id: z.string(),
  at: z.number(),
  by: z.string(),
  open: roomSchema.nullable().catch(null),
  locked: z.record(z.string(), z.string()).catch({}),
  gone: z.boolean().catch(false),
});
export type TeamFolder = z.infer<typeof teamFolderSchema>;

export const answerSchema = z.object({ yes: z.boolean(), note: z.string().max(1000).catch(""), at: z.number(), sha: z.string(), sig: z.string() });
export type Answer = z.infer<typeof answerSchema>;
export const approvalSchema = z.object({
  id: z.string(),
  title: z.string().max(200),
  note: z.string().max(2000).catch(""),
  by: z.string(),
  at: z.number(),
  due: day.nullable().catch(null),
  /** Everyone here has to say Yes. */
  to: z.array(z.string()),
  folder: z.string(),
  file: z.object({ key: z.string(), name: z.string(), sha: z.string() }),
  /** What checking it found before it went out. Null when it wasn't checked. */
  check: z.object({ at: z.number(), by: z.enum(["crate", "ai"]), wrong: z.number(), look: z.number(), lines: z.array(z.string().max(300)).max(6) }).nullable().catch(null),
  answers: z.record(z.string(), answerSchema).catch({}),
  closed: z.boolean().catch(false),
});
export type Approval = z.infer<typeof approvalSchema>;

export const reportSchema = z.object({ id: z.string(), from: day, text: z.string().max(60_000), by: z.string(), at: z.number() });
export type Report = z.infer<typeof reportSchema>;

/** Every version of the clock a component needs, kept out of its render. */
export const timeNow = (): number => Date.now();

export interface TeamData {
  name: string;
  owner: string;
  people: Person[];
  tasks: TeamTask[];
  folders: TeamFolder[];
  approvals: Approval[];
  reports: Report[];
}

const rows = <S extends z.ZodType>(map: Y.Map<unknown>, schema: S): z.infer<S>[] =>
  [...map.values()].flatMap((v) => {
    const p = schema.safeParse(v);
    return p.success ? [p.data] : [];
  });

export function readTeam(doc: Y.Doc, owner: string): TeamData {
  const name = doc.getMap("info").get("name");
  return {
    name: typeof name === "string" && name.trim() ? name.slice(0, 80) : "Team",
    owner,
    people: rows(doc.getMap("people"), personSchema).sort((a, b) => Number(b.id === owner) - Number(a.id === owner) || a.joined - b.joined),
    tasks: rows(doc.getMap("tasks"), teamTaskSchema).sort((a, b) => (a.date ?? "9") .localeCompare(b.date ?? "9") || a.at - b.at),
    folders: rows(doc.getMap("folders"), teamFolderSchema).filter((f) => !f.gone).sort((a, b) => a.at - b.at),
    approvals: rows(doc.getMap("approvals"), approvalSchema).sort((a, b) => b.at - a.at),
    reports: rows(doc.getMap("reports"), reportSchema).sort((a, b) => b.from.localeCompare(a.from) || b.at - a.at),
  };
}

export const here = (t: Pick<TeamData, "people">): Person[] => t.people.filter((p) => !p.left);
export const nameOf = (t: Pick<TeamData, "people">, id: string | null): string => t.people.find((p) => p.id === id)?.name || "Someone";

/* ---------- who does what ---------- */

export interface Load {
  person: Person | null;
  open: TeamTask[];
  late: number;
  week: number;
  done: number;
  /** Clearly more than the others have. */
  heavy: boolean;
}

/** Everyone's open tasks, most urgent first, then the ones nobody has. `done` counts the last seven days. */
export function loads(t: TeamData, today: string, now = Date.now()): Load[] {
  const people = here(t);
  const ids = new Set(people.map((p) => p.id));
  const soon = addDays(today, 7);
  const of = (person: Person | null): Load => {
    const mine = t.tasks.filter((x) => (person ? x.who === person.id : !x.who || !ids.has(x.who)));
    const open = mine.filter((x) => x.done === null);
    return { person, open, late: open.filter((x) => x.date && x.date < today).length, week: open.filter((x) => x.date && x.date >= today && x.date < soon).length, done: t.tasks.filter((x) => x.done !== null && x.done > now - 7 * 86_400_000 && (x.doneBy ?? x.who) === person?.id).length, heavy: false };
  };
  const list = people.map(of);
  for (const l of list) {
    const others = list.filter((x) => x !== l);
    const usual = others.length ? others.reduce((n, x) => n + x.open.length, 0) / others.length : Infinity;
    l.heavy = l.open.length >= 5 && l.open.length > usual * 1.5;
  }
  const free = of(null);
  return free.open.length ? [...list, free] : list;
}

/* ---------- approvals ---------- */

/** What a person signs. A Yes is for one version of one file, and can't be moved to another. */
export const answerWords = (a: Pick<Approval, "id">, r: Pick<Answer, "yes" | "note" | "at" | "sha">): string => JSON.stringify(["crate approval", a.id, r.sha, r.yes, r.note, r.at]);

export type ApprovalState = "waiting" | "yes" | "no" | "changed" | "closed";
/** `sha` is the file as it is now in the team folder; null when that isn't known here. */
export function approvalState(a: Approval, sha: string | null, good: ReadonlySet<string>): ApprovalState {
  if (a.closed) return "closed";
  const said = a.to.flatMap((id) => (a.answers[id] && good.has(`${a.id}:${id}`) && a.answers[id].sha === a.file.sha ? [a.answers[id]] : []));
  if (said.some((r) => !r.yes)) return "no";
  if (sha && sha !== a.file.sha) return "changed";
  return a.to.length && said.length === a.to.length ? "yes" : "waiting";
}

/* ---------- the week's report ---------- */

export const mondayOf = (d: string): string => {
  const [y, m, n] = d.split("-").map(Number);
  const w = new Date(y!, m! - 1, n!).getDay();
  return addDays(d, -((w + 6) % 7));
};

export interface ChangedFile {
  name: string;
  by: string;
  at: number;
  fresh: boolean;
}

/**
 * The week's facts as plain lines, all counted by Crate. In a week that isn't over, nothing is late before its day
 * has passed. The report, by hand or by AI, is written from these only.
 */
export function weekFacts(t: TeamData, from: string, files: readonly ChangedFile[], state: (a: Approval) => ApprovalState, today: string): { done: string[]; late: string[]; next: string[]; files: string[]; asked: string[] } {
  const [y, m, d] = from.split("-").map(Number);
  const a = new Date(y!, m! - 1, d!).getTime();
  const b = new Date(y!, m! - 1, d! + 7).getTime();
  const end = addDays(from, 7);
  // Late on the last day of the week, or today while the week is still running.
  const due = today < end ? today : end;
  const inside = (n: number | null) => n !== null && n >= a && n < b;
  const when = (x: TeamTask) => (x.date ? `, for ${nice(x.date)}` : "");
  const WORD: Record<ApprovalState, string> = { waiting: "waiting for an answer", yes: "approved", no: "not approved", changed: "changed since it was sent", closed: "closed" };
  return {
    done: t.tasks.filter((x) => inside(x.done)).map((x) => `${nameOf(t, x.doneBy ?? x.who)}: ${x.title}`),
    late: t.tasks.filter((x) => x.at < b && x.date && x.date < due && (x.done === null || x.done >= b)).map((x) => `${x.who ? nameOf(t, x.who) : "Nobody yet"}: ${x.title}${when(x)}`),
    next: t.tasks.filter((x) => x.done === null && x.date && x.date >= due && x.date < addDays(end, 7)).map((x) => `${x.who ? nameOf(t, x.who) : "Nobody yet"}: ${x.title}${when(x)}`),
    files: files.filter((f) => inside(f.at)).map((f) => `${f.name} (${f.fresh ? "added" : "changed"} by ${nameOf(t, f.by)})`),
    asked: t.approvals.filter((x) => inside(x.at) || Object.values(x.answers).some((r) => inside(r.at))).map((x) => `${x.title}: ${WORD[state(x)]}`),
  };
}
export type WeekFacts = ReturnType<typeof weekFacts>;

const nice = (d: string) => {
  const [y, m, n] = d.split("-").map(Number);
  return new Date(y!, m! - 1, n!).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/** Nothing was done in it. What's only planned for later isn't a week's work. */
export const isQuiet = (f: WeekFacts): boolean => !(f.done.length || f.late.length || f.files.length || f.asked.length);

/** A report without any AI: the facts, in order, as Markdown. */
export function plainReport(team: string, from: string, f: WeekFacts): string {
  const part = (title: string, list: string[]) => (list.length ? `## ${title}\n\n${list.map((l) => `- ${l}`).join("\n")}\n` : "");
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [
    `# ${team}, ${nice(from)} to ${nice(addDays(from, 6))}\n`,
    `${count(f.done.length, "task", "tasks")} finished, ${count(f.late.length, "task is", "tasks are")} late, ${count(f.files.length, "file", "files")} added or changed.\n`,
    part("Finished", f.done),
    part("Late", f.late),
    part("Coming up", f.next),
    part("Files", f.files),
    part("Approvals", f.asked),
  ]
    .filter(Boolean)
    .join("\n");
}
