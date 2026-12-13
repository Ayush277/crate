import { z } from "zod";

/**
 * Skills: saved AI instructions you reuse by name. Type @name in Ask or in a document to run one.
 * A skill runs only when you choose it and press Run; text that merely looks like a skill name
 * never runs anything. Skills are kept on this device and are private to you.
 */

export const SKILLS_KEY = "crate.skills.v1";
export const MAX_SKILLS = 100;
export const MAX_INSTRUCTIONS = 8000;
export const MAX_CONTEXT = 40_000;

const input = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,23}$/),
  label: z.string().min(1).max(60),
  placeholder: z.string().max(120).catch(""),
});

export const skillSchema = z.object({
  id: z.string(),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  title: z.string().min(1).max(80),
  description: z.string().max(200).catch(""),
  instructions: z.string().min(1).max(MAX_INSTRUCTIONS),
  inputs: z.array(input).max(5).catch([]),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Skill = z.infer<typeof skillSchema>;
export type SkillInput = z.infer<typeof input>;

/** A skill name from a title: lowercase letters, digits and dashes ("Meeting notes" → "meeting-notes"). */
export function slugify(title: string): string {
  return (
    title
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "skill"
  );
}

/** A name not used by another skill: adds -2, -3… when needed. */
export function uniqueName(base: string, skills: readonly Skill[], except?: string): string {
  const taken = new Set(skills.filter((s) => s.id !== except).map((s) => s.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) {
    const n = `${base.slice(0, 36)}-${i}`;
    if (!taken.has(n)) return n;
  }
}

/** Placeholders like {{language}} in the instructions; each becomes an input field when run. */
export function placeholders(instructions: string): string[] {
  return [...new Set([...instructions.matchAll(/\{\{\s*([a-z][a-z0-9_]{0,23})\s*\}\}/g)].map((m) => m[1]!))].slice(0, 5);
}

export function fillInstructions(instructions: string, values: Record<string, string>): string {
  return instructions.replace(/\{\{\s*([a-z][a-z0-9_]{0,23})\s*\}\}/g, (_, k: string) => (values[k] ?? "").trim() || `(no ${k} given)`);
}

/** @skill-name mentions in a piece of text that match saved skills, in order, each once. */
export function findMentions(text: string, skills: readonly Skill[]): Skill[] {
  const byName = new Map(skills.map((s) => [s.name, s]));
  const out: Skill[] = [];
  for (const m of text.matchAll(/(^|[\s(])@([a-z0-9][a-z0-9-]{0,39})(?=$|[\s.,;:!?)])/g)) {
    const s = byName.get(m[2]!);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** Removes @mentions of the given skills from a message, leaving the rest of what was typed. */
export function stripMentions(text: string, skills: readonly Skill[]): string {
  const names = new Set(skills.map((s) => s.name));
  return text
    .replace(/(^|[\s(])@([a-z0-9][a-z0-9-]{0,39})(?=$|[\s.,;:!?)])/g, (all, pre: string, name: string) => (names.has(name) ? pre : all))
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Skills whose name or title starts with (then contains) the query, for the @ picker. */
export function searchSkills(skills: readonly Skill[], q: string): Skill[] {
  const query = q.toLowerCase();
  const starts = skills.filter((s) => s.name.startsWith(query) || s.title.toLowerCase().startsWith(query));
  const has = skills.filter((s) => !starts.includes(s) && (s.name.includes(query) || s.title.toLowerCase().includes(query) || s.description.toLowerCase().includes(query)));
  return [...starts, ...has].slice(0, 8);
}

export const SKILL_SYSTEM = `You are running a saved "skill" for the user inside Crate, a file app. Follow the skill's instructions exactly, applied to the text the user gives you. Reply with only the result, ready to paste into their document: no preamble, no explanations, no surrounding quotes. Use Markdown only for lists and headings if the result needs them.`;

/** The prompt for running a skill on some text (a selection or a whole document). */
export function skillPrompt(skill: Skill, values: Record<string, string>, context: string, request = ""): { system: string; prompt: string; cut: boolean } {
  const cut = context.length > MAX_CONTEXT;
  const text = cut ? `${context.slice(0, MAX_CONTEXT)}\n[…the rest was cut to fit]` : context;
  const prompt = [`Skill: ${skill.title}`, `Instructions:\n${fillInstructions(skill.instructions, values)}`, request ? `The user also wrote: ${request}` : "", `Text:\n<<<\n${text}\n>>>`].filter(Boolean).join("\n\n");
  return { system: SKILL_SYSTEM, prompt, cut };
}

/** Extra instructions for Ask when the question mentions skills. */
export function askWithSkills(skills: readonly Skill[], values: Record<string, Record<string, string>>): string {
  return skills.map((s) => `\n\nThe user asked you to apply the skill "${s.title}" to your answer. Its instructions:\n${fillInstructions(s.instructions, values[s.id] ?? {})}`).join("");
}

const now = () => Date.now();
const starter = (name: string, title: string, description: string, instructions: string): Skill => ({ id: `starter-${name}`, name, title, description, instructions, inputs: [], createdAt: 0, updatedAt: 0 });

export const STARTER_SKILLS: Skill[] = [
  starter("summarise", "Summarise", "A short summary in plain language.", "Summarise the text in 3–5 short bullet points. Keep names, numbers and dates exact."),
  starter("action-items", "Action items", "Who does what, by when.", "List every action item in the text as a checklist line: '- [ ] Who: what (by when)'. Leave out 'by when' if no date is given. If there are none, reply 'No action items.'"),
  starter("friendlier", "Make it friendlier", "Same meaning, warmer tone.", "Rewrite the text in a warm, friendly, plain tone. Keep the meaning, facts and length about the same."),
  { ...starter("translate", "Translate", "Into a language you choose.", "Translate the text into {{language}}. Keep formatting, names and numbers."), inputs: [{ key: "language", label: "Language", placeholder: "Hindi" }] },
  starter("fix-grammar", "Fix spelling and grammar", "Corrections only, no rewrites.", "Correct spelling, grammar and punctuation. Change nothing else: keep wording, tone and formatting."),
];

const listSchema = z.array(skillSchema.or(z.null()).catch(null)).transform((l) => l.filter((x): x is Skill => x !== null).slice(0, MAX_SKILLS));

export function readSkills(raw: string | null): Skill[] {
  if (raw === null) return STARTER_SKILLS;
  try {
    const r = listSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : STARTER_SKILLS;
  } catch {
    return STARTER_SKILLS;
  }
}

/** A new skill from what the person typed, with inputs made from its {{placeholders}}. */
export function makeSkill(fields: { title: string; description: string; instructions: string; name?: string }, all: readonly Skill[], existing?: Skill): Skill {
  const keys = placeholders(fields.instructions);
  const prev = new Map((existing?.inputs ?? []).map((i) => [i.key, i]));
  return {
    id: existing?.id ?? crypto.randomUUID(),
    name: uniqueName(slugify(fields.name || fields.title), all, existing?.id),
    title: fields.title.trim().slice(0, 80),
    description: fields.description.trim().slice(0, 200),
    instructions: fields.instructions.trim().slice(0, MAX_INSTRUCTIONS),
    inputs: keys.map((k) => prev.get(k) ?? { key: k, label: k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), placeholder: "" }),
    createdAt: existing?.createdAt || now(),
    updatedAt: now(),
  };
}
