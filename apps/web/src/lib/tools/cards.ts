/** Flashcards made from notes, kept as a CSV file (Front, Back, Level, Due). */
import Papa from "papaparse";
import { localDay } from "./money";

export interface Card {
  front: string;
  back: string;
  /** 0 is new or forgotten; each time it's known it goes up one, to 5. */
  level: number;
  /** yyyy-mm-dd it should come up next. */
  due: string;
}

export const DECK_END = ".cards.csv";
const DAYS = [0, 1, 3, 7, 16, 35];
const HEAD = ["Front", "Back", "Level", "Due"];

const short = (s: string) => s.replace(/\s+/g, " ").trim();
const bare = (s: string) => short(s.replace(/[*_`]{1,3}/g, "").replace(/^[-•–*\d.)\s]+(?=\S)/, ""));

/** Finds question and answer pairs in notes: Q:/A: lines, "Term: meaning", and headings with the text under them. */
export function cardsFrom(text: string): { front: string; back: string }[] {
  const out: { front: string; back: string }[] = [];
  const seen = new Set<string>();
  const add = (front: string, back: string) => {
    const f = short(front).slice(0, 300);
    const b = short(back).slice(0, 600);
    if (f.length < 2 || b.length < 2 || seen.has(f.toLowerCase())) return;
    seen.add(f.toLowerCase());
    out.push({ front: f, back: b });
  };
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length && out.length < 500; i++) {
    const line = lines[i]!.trim();
    const q = /^(?:[-*\d.)\s]*)(?:q|question)\s*\d*\s*[:.)-]\s*(.+)/i.exec(line);
    if (q) {
      let question = q[1]!;
      let answer = "";
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j]!.trim();
        const a = /^(?:a|ans|answer)\s*\d*\s*[:.)-]\s*(.*)/i.exec(l);
        if (a) answer = a[1]!;
        else if (/^(?:[-*\d.)\s]*)(?:q|question)\s*\d*\s*[:.)-]/i.test(l) || (!l && answer)) break;
        else if (answer) answer += ` ${l}`;
        else question += ` ${l}`;
        i = j;
      }
      add(question, answer);
      continue;
    }
    const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      const under: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j]!.trim();
        if (/^#{1,6}\s/.test(l) || (!l && under.length)) break;
        if (l) under.push(bare(l));
      }
      // A heading over a list of "Term: meaning" lines is a title, not a question.
      if (under.length && !under.some((u) => /^[^:]{2,60}:\s+\S/.test(u))) add(bare(h[1]!), under.join(" "));
      continue;
    }
    const t = /^([^:=–—]{2,80}?)\s*(?::\s+|\s[–—=-]\s)(.{3,})$/.exec(bare(line));
    if (t && t[1]!.split(" ").length <= 9 && !/https?$/i.test(t[1]!)) add(t[1]!, t[2]!);
  }
  return out;
}

const inert = (s: string) => (/^[=+@\t]/.test(s) ? ` ${s}` : s);

export function writeCards(cards: readonly Card[]): string {
  return `${Papa.unparse([HEAD, ...cards.map((c) => [inert(c.front), inert(c.back), String(c.level), c.due])], { newline: "\n" })}\n`;
}

export function readCards(text: string): Card[] {
  const rows = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: true }).data;
  return rows.slice(1).flatMap((r) => {
    const [front = "", back = "", level = "0", due = ""] = r.map((x) => x.trim());
    return front && back ? [{ front, back, level: Math.min(5, Math.max(0, Math.round(Number(level)) || 0)), due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : localDay() }] : [];
  });
}

export function answered(c: Card, knew: boolean, today = new Date()): Card {
  const level = knew ? Math.min(5, c.level + 1) : 0;
  return { ...c, level, due: localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + DAYS[level]!)) };
}
export const isDue = (c: Card, today = localDay()) => c.due <= today;

export function shuffled<T>(list: readonly T[], random = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export interface Question {
  card: number;
  options: string[];
}
/** Whether there are enough different answers for four choices. */
export const canQuiz = (cards: readonly Card[]) => new Set(cards.map((c) => c.back.toLowerCase())).size >= 4;

export function quizOf(cards: readonly Card[], count = 20, random = Math.random): Question[] {
  return shuffled(cards.map((_, i) => i), random)
    .slice(0, count)
    .map((card) => {
      const right = cards[card]!.back;
      const wrong = new Map<string, string>();
      for (const c of shuffled(cards, random)) if (c.back.toLowerCase() !== right.toLowerCase() && wrong.size < 3) wrong.set(c.back.toLowerCase(), c.back);
      return { card, options: shuffled([right, ...wrong.values()], random) };
    });
}
