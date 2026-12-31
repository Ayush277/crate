/**
 * The way an Edit link's changes travel. It speaks the relay's language (join, update, ack, compact), so
 * the editors and the merging are the same as in live editing, but behind it the account service keeps
 * the encrypted changes (supabase/migrations/20270101000000_edit_links.sql). Nobody else has to be there:
 * what one person changes today is there when the next one opens the link.
 *
 * It looks for the others' changes every few seconds while the tab is on screen, more often when
 * somebody else is at it too, and at once on coming back to the tab.
 */
import { accountConfig } from "@/lib/account/config";

const SOON_MS = 2000;
const LATER_MS = 8000;
const BUSY_MS = 60_000;
/** The most changes, and the most text, in one request. */
const BATCH = 40;
const BATCH_CHARS = 5 * 1024 * 1024;

export class EditLinkError extends Error {
  constructor(readonly why: string) {
    super(why);
  }
}

type Change = [n: number, data: string];
export interface EditLinkState {
  meta: string | null;
  /** When the link ends, sent along with the name. */
  ends?: string | null;
  n: number;
  changes: Change[];
}

/** Asks the account service, as anyone holding a link may. Throws EditLinkError when it says no, and a plain error when it can't be reached. */
export async function ask<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!accountConfig) throw new EditLinkError("no accounts");
  const body = JSON.stringify(args);
  // Small ones still arrive when the tab is closed as they're sent.
  const res = await fetch(`${accountConfig.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: accountConfig.key, "content-type": "application/json" }, body, keepalive: body.length < 50_000, credentials: "omit" });
  if (res.ok) return (await res.json()) as T;
  if (res.status >= 500 || res.status === 429) throw new Error(`HTTP ${res.status}`);
  const why = ((await res.json().catch(() => null)) as { message?: unknown } | null)?.message;
  throw new EditLinkError(typeof why === "string" ? why : `HTTP ${res.status}`);
}

const seenKey = (id: string) => `crate.edit-seen.${id}`;
/** The latest change this device has had on screen, so the bell can say when there are newer ones. */
export function seenEdits(id: string): number {
  try {
    return Number(localStorage.getItem(seenKey(id))) || 0;
  } catch {
    return Infinity; // storage blocked: never news
  }
}
export function sawEdits(id: string, n: number | null): void {
  try {
    if (n === null) localStorage.removeItem(seenKey(id));
    else localStorage.setItem(seenKey(id), String(n));
  } catch {
    /* not remembered */
  }
}

const cameInKey = (id: string) => `crate.came-in.${id}`;
/** Whether changes came in while the file was closed, and aren't in the file itself yet. */
export function cameIn(id: string): boolean {
  try {
    return localStorage.getItem(cameInKey(id)) !== null;
  } catch {
    return false;
  }
}
export function setCameIn(id: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(cameInKey(id), "1");
    else localStorage.removeItem(cameInKey(id));
  } catch {
    /* not remembered */
  }
}

export const readEditLink = (id: string, after = 0) => ask<EditLinkState | null>("read_edit_link", { p_id: id, p_after: after });

export const EDIT_LINK_ENDED = "This link has ended, or the person who made it has stopped sharing.";
const FULL = "There's no room for more changes to this shared file. Your copy here is safe. Its owner can stop sharing older files, or send a new link.";

export class EditSocket {
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  /** The latest change received. */
  private last = 0;
  /** The number of each change in the list as this copy knows it, for tidying. */
  private at: number[] = [];
  private queue: string[] = [];
  private busy = false;
  private closing = false;
  private misses = 0;
  private lookedAt = 0;
  private busyUntil = Date.now() + BUSY_MS;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly id: string,
    private readonly code: string | null,
  ) {
    document.addEventListener("visibilitychange", this.back);
    window.addEventListener("focus", this.back);
    window.addEventListener("offline", this.end);
    queueMicrotask(() => {
      if (this.closing) return;
      if (!navigator.onLine) return this.end();
      this.readyState = 1;
      this.onopen?.();
    });
  }

  send(text: string): void {
    const m = JSON.parse(text) as { t: string; data?: string; upto?: number; epoch?: number };
    if (m.t === "join") void this.join();
    else if (m.t === "update" && m.data) {
      this.queue.push(m.data);
      void this.push();
    } else if (m.t === "compact" && m.data && m.upto) void this.tidy(m.upto, m.epoch ?? 0, m.data);
  }

  /** Stops looking. What's already on its way still goes. */
  close(): void {
    this.closing = true;
    this.readyState = 2;
    this.stop();
  }

  private stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    document.removeEventListener("visibilitychange", this.back);
    window.removeEventListener("focus", this.back);
    window.removeEventListener("offline", this.end);
  }
  private end = () => {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.stop();
    if (!this.closing) this.onclose?.();
  };
  private say(msg: object) {
    if (this.readyState === 1 || (msg as { t: string }).t === "ack") this.onmessage?.({ data: JSON.stringify(msg) });
  }

  private async join() {
    try {
      const got = await readEditLink(this.id);
      if (!got) return this.ended();
      this.reached(got.n);
      this.at = got.changes.map((c) => c[0]);
      this.say({ t: "joined", meta: got.meta, epoch: 0, log: got.changes.map((c) => ({ data: c[1] })), n: this.at.length });
      this.lookedAt = Date.now();
      this.again();
    } catch {
      this.end();
    }
  }
  private ended() {
    this.say({ t: "error", code: "gone", message: EDIT_LINK_ENDED });
    this.stop();
  }

  private reached(n: number) {
    if (n !== this.last) sawEdits(this.id, n);
    this.last = n;
  }
  private take(changes: Change[]) {
    for (const [n, data] of changes) {
      this.at.push(n);
      this.say({ t: "update", data, n: this.at.length });
    }
    if (changes.length) this.busyUntil = Date.now() + BUSY_MS;
  }

  private again() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.readyState !== 1 || document.visibilityState === "hidden") return;
    this.timer = setTimeout(() => void this.look(), Date.now() < this.busyUntil ? SOON_MS : LATER_MS);
  }
  private back = () => {
    if (document.visibilityState === "visible" && this.readyState === 1 && this.lookedAt && Date.now() - this.lookedAt > 1000) void this.look();
  };
  private async look() {
    if (this.busy || this.readyState !== 1) return;
    this.busy = true;
    try {
      const got = await readEditLink(this.id, this.last);
      if (!got) return this.ended();
      this.misses = 0;
      this.lookedAt = Date.now();
      this.take(got.changes);
      this.reached(got.n);
    } catch {
      if (++this.misses > 1) return this.end();
    } finally {
      this.busy = false;
    }
    if (this.queue.length) void this.push();
    else this.again();
  }

  private async push() {
    if (this.busy || this.readyState === 3 || !this.code) return;
    this.busy = true;
    try {
      while (this.queue.length) {
        const batch: string[] = [];
        for (let chars = 0; this.queue.length && batch.length < BATCH && (!batch.length || chars + this.queue[0]!.length < BATCH_CHARS); ) {
          chars += this.queue[0]!.length;
          batch.push(this.queue.shift()!);
        }
        const got = await ask<{ n: number; changes: Change[] } | null>("add_edits", { p_id: this.id, p_code: this.code, p_after: this.last, p_data: batch });
        if (!got) return this.ended();
        this.misses = 0;
        this.lookedAt = Date.now();
        this.take(got.changes);
        batch.forEach((_, i) => {
          this.at.push(got.n - batch.length + 1 + i);
          this.say({ t: "ack", n: this.at.length });
        });
        this.reached(got.n);
      }
    } catch (e) {
      // The provider remembers what wasn't confirmed, and sends it on joining again.
      if (!(e instanceof EditLinkError)) return this.end();
      this.queue = [];
      this.say(e.why === "denied" ? { t: "error", code: "denied", message: "This link can't change the file." } : { t: "error", code: "full", message: FULL });
    } finally {
      this.busy = false;
    }
    this.again();
  }

  private async tidy(upto: number, epoch: number, data: string) {
    const n = this.at[upto - 1];
    if (n === undefined || !this.code) return;
    const done = await ask<boolean>("tidy_edits", { p_id: this.id, p_code: this.code, p_upto: n, p_data: data }).catch(() => false);
    if (!done) return;
    this.at = this.at.slice(upto - 1);
    this.say({ t: "compacted", upto, epoch: epoch + 1 });
  }
}
