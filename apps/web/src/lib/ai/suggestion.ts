import { z } from "zod";
import { cardText, newId, parseCanvas, placeNew, serializeCanvas } from "../canvas/model.ts";
import { readOffer, showOffer, type Offer, type OfferRow } from "./assistant";
import type { Reading } from "./reading";

export { isSuggestion, suggestionName } from "./suggestion-name";

/**
 * A change another app (Claude Code, Codex) would like to make. It waits in the "Crate data" folder as a
 * small file, and nothing happens to the person's file until they press Accept in Crate.
 */
export const suggestionSchema = z.object({
  crate: z.literal("suggestion"),
  fileId: z.string().max(64),
  fileName: z.string().max(400),
  /** The version of the file it was written for. */
  modifiedAt: z.number(),
  /** Who asked, as the app named itself. */
  from: z.string().max(60),
  why: z.string().max(600).catch(""),
  at: z.number(),
  /** Changes to lines or cells, in the same form the chat box uses. */
  changes: z.array(z.unknown()).max(2000).optional(),
  /** Or cards for a board. */
  cards: z.array(z.object({ title: z.string().min(1).max(300), body: z.string().max(4000).catch("") })).max(60).optional(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export function readSuggestion(text: string): Suggestion | null {
  try {
    return suggestionSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

/** The changes as an offer the person can look over, or why they can't be used. */
export const offerOf = (s: Suggestion, r: Reading): Offer | { problem: string } => readOffer(JSON.stringify({ file: 1, changes: s.changes ?? [] }), [r]);

export const cardRows = (s: Suggestion): OfferRow[] => (s.cards ?? []).map((c, i) => ({ i, label: "New card", after: [c.title, c.body].filter(Boolean).join("\n") }));
export const rowsOf = (s: Suggestion, r: Reading): OfferRow[] | { problem: string } => ((o) => ("problem" in o ? o : showOffer(o, r)))(offerOf(s, r));

/** The board with the chosen cards on it, in a tidy block beside what's there. */
export function boardWith(text: string, s: Suggestion, picked: ReadonlySet<number>): string {
  const read = parseCanvas(text);
  if (!read.ok) throw new Error(read.message);
  const cards = (s.cards ?? []).filter((_, i) => picked.has(i));
  const [w, h, gap] = [260, 130, 24];
  const across = Math.min(4, Math.ceil(Math.sqrt(cards.length)));
  const at = placeNew(read.doc, w, h);
  const nodes = cards.map((c, i) => ({ id: newId(), type: "text" as const, text: cardText(c.title, c.body), x: at.x + (i % across) * (w + gap), y: at.y + Math.floor(i / across) * (h + gap), width: w, height: h }));
  return serializeCanvas({ ...read.doc, nodes: [...read.doc.nodes, ...nodes] });
}
