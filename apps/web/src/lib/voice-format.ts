import type { JSONContent } from "@tiptap/core";

/**
 * Turns dictated speech into tidy writing: a to-do checklist, bullet points, or paragraphs.
 * Runs on the device with plain rules (no AI): words like "to-do", "I need to" or "remind me"
 * make a checklist; "points", "first… second…", "next", "also" or a run of short sentences make
 * bullet points; anything else stays as paragraphs.
 */

export type SpokenShape = "auto" | "todo" | "points" | "text";

const TODO_CUES = /\b(to[- ]?dos?|to do list|task(s| list)?|checklist|remind me|don'?t forget|i (need|have|must|should|got) to|we (need|have|must|should) to|need to|have to|buy|pick up|call|email|book|pay|finish|submit)\b/i;
const POINT_CUES = /\b(points?|bullet(s| points?)?|list|first(ly)?|second(ly)?|third(ly)?|fourth|fifth|next|then|also|another|finally|lastly|number (one|two|three|four|five))\b/i;

/** Words that start a list rather than belong to it ("my to-do list is", "the main points are"). */
const LEAD_IN = /^(okay|ok|so|um+|uh+|right|alright|well)?[\s,]*(here (is|are)|this is|these are|the|my|our|today'?s|today)?\s*((main|key|important)\s+)?(to[- ]?do('?s)?( list)?|tasks?( list)?|checklist|list|points?|things( to do)?|notes?)\s*(for (today|tomorrow|this week|the day))?\s*(is|are|:|-)?\s*/i;
const ITEM_LEAD = /^(and|so|then|also|next|plus|after that|first(ly)?|second(ly)?|third(ly)?|fourth(ly)?|fifth|finally|lastly|another (one|point|thing) is|the (first|second|third|next|last) (one|point|thing) is|number (one|two|three|four|five|six|seven|eight|nine|ten)( is)?|point (one|two|three|four|five))\b[\s,:-]*/i;
const TODO_LEAD = /^(i|we) (need|have|must|should|got|want) to\s+|^(need|have) to\s+|^remind me to\s+|^don'?t forget to\s+|^(i|we)'?ll\s+|^(i|we) will\s+/i;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\s+([.,!?;:])/g, "$1").trim();

/** Which shape the words most likely want. */
export function guessShape(text: string): Exclude<SpokenShape, "auto"> {
  const t = text.toLowerCase();
  const todoHits = (t.match(new RegExp(TODO_CUES.source, "gi")) ?? []).length;
  if (/\b(to[- ]?dos?|to do list|checklist|task list|remind me|don'?t forget)\b/i.test(t) || todoHits >= 2 || (todoHits >= 1 && t.split(",").length >= 3)) return "todo";
  const sentences = splitSentences(text);
  const pointHits = (t.match(new RegExp(POINT_CUES.source, "gi")) ?? []).length;
  if (/\b(points?|bullets?|list)\b/i.test(t) || pointHits >= 2) return "points";
  if (sentences.length >= 3 && sentences.every((s) => s.split(" ").length <= 14)) return "points";
  return "text";
}

function splitSentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?;])\s+/)
    .map(tidy)
    .filter(Boolean);
}

/** Splits speech into list items: by line, sentence, and spoken joiners like "then", "next", "also". */
export function splitItems(text: string, todo: boolean): string[] {
  const body = text.replace(LEAD_IN, "");
  const pieces = splitSentences(body).flatMap((s) =>
    s
      .split(/\s*,?\s+\b(?:and then|then|after that|next|also|plus|another (?:one|point|thing) is|the (?:next|last) (?:one|point|thing) is|second(?:ly)?|third(?:ly)?|fourth(?:ly)?|finally|lastly|number (?:two|three|four|five|six|seven|eight|nine|ten))\b[\s,:-]*/i)
      .flatMap((p) => (todo && /,/.test(p) && p.split(",").length >= 3 ? p.split(/,\s*(?:and\s+)?|\s+and\s+(?=[^,]*$)/) : [p])),
  );
  return pieces
    .map((p) => {
      let s = tidy(p).replace(/[.;,]+$/, "");
      for (let i = 0; i < 3; i++) s = s.replace(ITEM_LEAD, "").replace(LEAD_IN, "");
      if (todo) s = s.replace(TODO_LEAD, "");
      return cap(tidy(s));
    })
    .filter((s) => s.length > 1);
}

/** Editor content for the dictated text, in the chosen shape. */
export function shapeSpeech(text: string, shape: SpokenShape): { shape: Exclude<SpokenShape, "auto">; content: JSONContent[] } {
  const clean = tidy(text.replace(/\n/g, " \n "));
  if (!clean) return { shape: "text", content: [] };
  const s = shape === "auto" ? guessShape(clean) : shape;
  if (s === "text") {
    const paras = clean.split(/\s*\n\s*\n\s*|\s*\n\s*/).map(tidy).filter(Boolean);
    return { shape: s, content: paras.map((p) => ({ type: "paragraph", content: [{ type: "text", text: cap(/[.!?]$/.test(p) ? p : `${p}.`) }] })) };
  }
  const items = splitItems(clean, s === "todo");
  if (!items.length) return { shape: "text", content: [{ type: "paragraph", content: [{ type: "text", text: cap(clean) }] }] };
  const item = (t: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: t }] });
  return s === "todo"
    ? { shape: s, content: [{ type: "taskList", content: items.map((t) => ({ type: "taskItem", attrs: { checked: false }, content: [item(t)] })) }] }
    : { shape: s, content: [{ type: "bulletList", content: items.map((t) => ({ type: "listItem", content: [item(t)] })) }] };
}
