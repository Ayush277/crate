import type { Mark, Node as PMNode } from "@tiptap/pm/model";
import { z } from "zod";

/**
 * Comments are notes on a piece of text ("note" marks) with an author, replies, @mentions and a
 * resolved state. They live in the document itself, so they're saved with the file, travel with
 * it, and sync to everyone in a live session. Crate has no server, so a mention is highlighted
 * for the person mentioned when they open the document; nobody is sent a notification.
 */

export const MAX_REPLIES = 50;
export const MAX_COMMENT = 2000;

const reply = z.object({ by: z.string().max(60).catch(""), at: z.number().catch(0), text: z.string().max(MAX_COMMENT) });
export type Reply = z.infer<typeof reply>;
const replies = z.array(reply.or(z.null()).catch(null)).transform((l) => l.filter((r): r is Reply => r !== null).slice(0, MAX_REPLIES));

export function readReplies(raw: unknown): Reply[] {
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  const r = replies.safeParse(raw);
  return r.success ? r.data : [];
}

export interface Thread {
  id: string;
  text: string;
  by: string;
  at: number;
  resolved: boolean;
  replies: Reply[];
  /** The commented text, shortened. */
  quote: string;
  from: number;
  to: number;
  /** Every stretch of text carrying this comment, with the exact mark on it (to update or remove). */
  ranges: { from: number; to: number; mark: Mark }[];
}

/** A key for a note mark: its id, or for older notes without one, what it says. */
const keyOf = (m: Mark) => String(m.attrs.id || `text:${m.attrs.text}`);

/** Every comment in the document, in reading order. Neighbouring pieces of one comment are joined. */
export function collectThreads(doc: PMNode): Thread[] {
  const out: Thread[] = [];
  const byKey = new Map<string, Thread>();
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const m of node.marks) {
      if (m.type.name !== "note") continue;
      const key = keyOf(m);
      const from = pos;
      const to = pos + node.nodeSize;
      const t = byKey.get(key);
      // Old notes without an id: only touching pieces with the same text are one comment.
      if (t && (m.attrs.id || t.to >= from - 2)) {
        t.ranges.push({ from, to, mark: m });
        t.to = Math.max(t.to, to);
        if (t.quote.length < 80) t.quote += node.text ?? "";
        continue;
      }
      const thread: Thread = {
        id: String(m.attrs.id || `${key}@${from}`),
        text: String(m.attrs.text ?? ""),
        by: String(m.attrs.by ?? ""),
        at: Number(m.attrs.at) || 0,
        resolved: Boolean(m.attrs.resolved),
        replies: readReplies(m.attrs.replies),
        quote: node.text ?? "",
        from,
        to,
        ranges: [{ from, to, mark: m }],
      };
      byKey.set(key, thread);
      out.push(thread);
    }
  });
  for (const t of out) t.quote = t.quote.length > 80 ? `${t.quote.slice(0, 79)}…` : t.quote;
  return out;
}

export type Segment = { text: string; mention?: string };

/** Splits comment text into plain parts and @mentions of the given people (longest names first). */
export function splitMentions(text: string, names: readonly string[]): Segment[] {
  const sorted = [...new Set(names.map((n) => n.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!sorted.length) return [{ text }];
  const esc = sorted.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const re = new RegExp(`(^|[\\s(])@(${esc})(?![\\p{L}\\p{N}])`, "giu");
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index! + m[1]!.length;
    if (start > last) out.push({ text: text.slice(last, start) });
    const name = sorted.find((n) => n.toLowerCase() === m[2]!.toLowerCase())!;
    out.push({ text: `@${m[2]}`, mention: name });
    last = start + 1 + m[2]!.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** Who a comment thread mentions. */
export function mentionedIn(t: Pick<Thread, "text" | "replies">, names: readonly string[]): string[] {
  const all = [t.text, ...t.replies.map((r) => r.text)].flatMap((x) => splitMentions(x, names).map((s) => s.mention).filter((n): n is string => !!n));
  return [...new Set(all)];
}

/** Text for a Word comment: the note, then each reply with who wrote it. */
export function commentForWord(attrs: Record<string, unknown>): string {
  const text = String(attrs.text ?? "").trim();
  const rs = readReplies(attrs.replies);
  return [text, ...rs.map((r) => `${r.by || "Reply"}: ${r.text}`)].filter(Boolean).join("\n");
}
