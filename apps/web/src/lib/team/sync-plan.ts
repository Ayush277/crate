/**
 * What to do so a folder on this device and the team's list of its files say the same. Only decides;
 * nothing here touches a file. Nobody's work is ever written over: when two people changed the same
 * file, yours is kept beside theirs under your name.
 */
import { z } from "zod";

export const rowSchema = z.object({
  key: z.string(),
  name: z.string().max(255),
  sha: z.string(),
  size: z.number(),
  at: z.number(),
  by: z.string(),
  /** When it first came in, and from whom. */
  first: z.number(),
  from: z.string(),
  gone: z.boolean().catch(false),
  /** The versions this one was made from, newest last: tells an answer to your change from one made without it. */
  was: z.array(z.string()).optional().catch(undefined),
});
export type Row = z.infer<typeof rowSchema>;

/** What this device knows of one team file: its own copy, and how it was when both last agreed. */
export const linkSchema = z.object({ fileId: z.string(), sha: z.string(), name: z.string(), /** This version was made here. */ mine: z.boolean().optional() });
export type Link = z.infer<typeof linkSchema>;

export interface Local {
  id: string;
  name: string;
  sha: string | null;
  size: number;
}

/** What a row remembers when a new version takes its place. */
export const wasOf = (r: Row): string[] => [...(r.was ?? []), r.sha].slice(-20);

export const MOST = 50 * 1024 * 1024;

export type Step =
  | { do: "add"; file: Local }
  | { do: "link"; row: Row; file: Local }
  | { do: "tell"; row: Row; file: Local }
  | { do: "agree"; row: Row; file: Local }
  | { do: "renameHere"; row: Row; file: Local }
  | { do: "renameThere"; row: Row; file: Local }
  | { do: "keepMine"; row: Row; file: Local }
  | { do: "get"; row: Row; file: Local | null }
  | { do: "trash"; row: Row; file: Local }
  | { do: "forget"; key: string; skip: boolean };

export function planSync(rows: readonly Row[], links: Readonly<Record<string, Link>>, skip: readonly string[], locals: readonly Local[]): Step[] {
  const steps: Step[] = [];
  const byId = new Map(locals.map((f) => [f.id, f]));
  const linked = new Set(Object.values(links).map((l) => l.fileId));
  const taken = new Set<string>();

  for (const row of rows) {
    const l = links[row.key];
    const f = l ? (byId.get(l.fileId) ?? null) : null;
    // Changed here, and then by somebody who had not seen it (both were offline, say).
    const unseen = Boolean(l?.mine && row.sha !== l.sha && !row.was?.includes(l.sha));
    if (row.gone) {
      if (l && f && f.sha === l.sha && !unseen) steps.push({ do: "trash", row, file: f });
      // Changed here since: it stays, as a file of your own that isn't the team's any more.
      else if (l) steps.push({ do: "forget", key: row.key, skip: true });
      continue;
    }
    if (!l) {
      const same = locals.find((x) => !linked.has(x.id) && !taken.has(x.id) && x.sha === row.sha && x.name === row.name);
      if (same) {
        taken.add(same.id);
        steps.push({ do: "link", row, file: same });
      } else if (!skip.includes(row.key)) steps.push({ do: "get", row, file: null });
      continue;
    }
    if (!f) {
      // Taken off this device by its owner. The team keeps it.
      steps.push({ do: "forget", key: row.key, skip: true });
      continue;
    }
    if (f.name !== l.name) steps.push({ do: "renameThere", row, file: f });
    else if (row.name !== l.name) steps.push({ do: "renameHere", row, file: f });
    if (f.sha === null) continue; // still being read
    const mine = f.sha !== l.sha;
    const theirs = row.sha !== l.sha;
    if (mine && theirs) steps.push(f.sha === row.sha ? { do: "agree", row, file: f } : { do: "keepMine", row, file: f });
    else if (theirs && unseen) steps.push({ do: "keepMine", row, file: f });
    else if (mine) steps.push({ do: "tell", row, file: f });
    else if (theirs) steps.push({ do: "get", row, file: f });
  }
  for (const f of locals) if (!linked.has(f.id) && !taken.has(f.id) && f.sha !== null && f.size <= MOST) steps.push({ do: "add", file: f });
  return steps;
}
