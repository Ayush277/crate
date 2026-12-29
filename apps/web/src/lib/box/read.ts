/**
 * The one box on Home: works out what was typed, said or pasted, and where it belongs. It only
 * suggests; the person sees the place before pressing Enter and can choose another.
 */
import { looksLikeMessage, readMessages } from "../money/message.ts";
import type { Taught } from "../money/groups.ts";
import { readSpending, soundsLikeMoney, type Said } from "../money/say.ts";
import { parseQuickAdd, type Task } from "../planner/model.ts";

export type BoxPlace = "money" | "plan" | "saved" | "ask" | "note";
export interface BoxRead {
  best: BoxPlace | null;
  /** Places it could go, the best first. */
  places: BoxPlace[];
  money: Said[];
  task: Pick<Task, "title" | "date" | "time" | "priority" | "repeat"> | null;
  link: { url: string; words: string } | null;
}

const LINK = /\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]}]/i;
const BARE = /^(?:[a-z0-9-]+\.)+(?:com|org|net|in|io|ai|dev|app|co|me|tv|be|edu|gov|info|blog|xyz|news)(?:\/\S*)?$/i;
const QUESTION = /^(?:what|what's|whats|how|when|who|whose|why|where|which|is|are|was|were|does|do|did|can|could|should|will|would|has|have|summari[sz]e|explain|compare|list|show me|tell me|find (?:me|out|all|the)|translate|kya|kab|kaise|kitna|kitne|kitni|kaun|kahan|kyun?|क्या|कब|कैसे|कितना|कितने|कितनी|कौन|कहाँ|कहां|क्यों|बताओ)(?=\s|$)/iu;
/** Things people tell themselves to do. */
const DO = /^(?:call|phone|email|mail|text|message|meet|remind(?: me)?(?: to)?|remember to|submit|send|finish|complete|start|prepare|study|revise|practi[cs]e|book|buy|get|pick up|pay|renew|return|clean|fix|check|review|write|read|learn|apply|register|collect|order|cancel|visit|go to|attend|ask \w+ (?:to|about|for)|give|print|update|plan|wash|join)\s+\S/i;
const WHEN = /\b(?:today|tonight|tomorrow|tmrw|kal|next week|every (?:day|week|month|weekday)|daily|weekly|monthly|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}|by \d{1,2}(?:st|nd|rd|th)?)\b/i;

/** Dates people say that the Planner's own quick add leaves in the title: "on 5 jan", "by the 12th", "kal". */
function taskOf(input: string, today: string): NonNullable<BoxRead["task"]> {
  const t = parseQuickAdd(input.replace(/^(?:remind me(?: to)?|remember to|please)\s+/i, "").replace(/\bkal\b/i, "tomorrow"), today);
  const title = t.title.replace(/\s+(?:on|by|at|for|from)$/i, "");
  return { ...t, title: (title[0]?.toUpperCase() ?? "") + title.slice(1) };
}

export function readBox(input: string, today: string, taught: Taught = {}): BoxRead {
  const text = input.replace(/\s+/g, " ").trim();
  if (!text) return { best: null, places: [], money: [], task: null, link: null };
  const url = LINK.exec(text)?.[0] ?? (BARE.test(text) ? `https://${text}` : null);
  if (url) return { best: "saved", places: ["saved", "note", "ask"], money: [], task: null, link: { url, words: text.replace(url, "").replace(/\s+/g, " ").trim() === text ? "" : text.replace(url, "").replace(/\s+/g, " ").trim() } };

  const message = looksLikeMessage(input);
  const money = message ? readMessages(input, today, taught) : readSpending(text, today, taught);
  const task = taskOf(text, today);
  const asks = /\?\s*$/.test(text) || QUESTION.test(text);
  const spent = money.length > 0 && (message || soundsLikeMoney(text, today));
  const does = !asks && (DO.test(text) || WHEN.test(text)) && !(spent && !DO.test(text));
  // "Pay rent 5000 tomorrow" is still to do; "paid rent 5000" is done.
  const future = does && DO.test(text) && !/\b(?:paid|spent|bought)\b/i.test(text);
  const best: BoxPlace = asks ? "ask" : future && !message && (WHEN.test(text) || !spent) ? "plan" : spent ? "money" : does ? "plan" : text.length > 60 || /\n/.test(input.trim()) ? "note" : money.some((m) => m.category !== "Other") ? "money" : money.length ? "note" : "ask";
  const could: BoxPlace[] = [...(money.length ? (["money"] as const) : []), "plan", "note", "ask"];
  return { best, places: [best, ...could.filter((p) => p !== best)], money, task, link: null };
}
