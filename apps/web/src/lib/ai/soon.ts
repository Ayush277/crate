import type { Ready } from "./ready";

/** A job pressed somewhere else (Home, the line above a file, Tools): the file's chat starts it as soon as it can. */
let waiting: { id: string; job: Ready } | null = null;
const hearing = new Set<() => void>();

export function jobSoon(id: string, job: Ready): void {
  waiting = { id, job };
  hearing.forEach((f) => f());
}
export function takeJob(id: string): Ready | null {
  if (waiting?.id !== id) return null;
  const { job } = waiting;
  waiting = null;
  return job;
}
export function onJob(fn: () => void): () => void {
  hearing.add(fn);
  return () => void hearing.delete(fn);
}
