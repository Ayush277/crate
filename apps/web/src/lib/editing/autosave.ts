/**
 * Autosave for every editor. Each change is written to a draft at once (crash recovery), then
 * saved to the file after a short pause. The state is always one of: saved, unsaved, saving, or
 * failed, and the UI shows it. A failed save keeps the draft and can be retried.
 */

export type SaveState =
  | { state: "saved"; at: number | null }
  | { state: "dirty" }
  | { state: "saving" }
  | { state: "failed"; message: string; conflict: boolean };

export interface AutosaveOptions<T> {
  /** Writes the value to the file. Throws on failure. */
  save: (value: T) => Promise<void>;
  /** Writes (value) or removes (null) the recovery draft. */
  draft: (value: T | null) => Promise<void>;
  onState: (s: SaveState) => void;
  /** Quiet time before saving. */
  delay?: number;
  /** Longest a change waits while you keep typing. */
  maxWait?: number;
  now?: () => number;
}

export class Autosave<T> {
  private latest: T | null = null;
  private version = 0;
  private savedVersion = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstPending: number | null = null;
  private running: Promise<void> | null = null;
  private drafts: Promise<void> = Promise.resolve();
  private disposed = false;
  private s: SaveState = { state: "saved", at: null };

  constructor(private o: AutosaveOptions<T>) {}

  get state(): SaveState {
    return this.s;
  }

  /** True while there are changes not yet in the file. */
  get pending(): boolean {
    return this.version !== this.savedVersion;
  }

  change(value: T): void {
    if (this.disposed) return;
    this.latest = value;
    this.version++;
    const now = (this.o.now ?? Date.now)();
    this.firstPending ??= now;
    // Drafts are queued so an older one never lands after a newer one.
    this.drafts = this.drafts.then(() => this.o.draft(value)).catch(() => {});
    if (this.s.state !== "saving") this.set({ state: "dirty" });
    this.schedule(now);
  }

  /** Saves now if anything is pending; resolves when the file is up to date or the save failed. */
  async flush(): Promise<void> {
    this.clear();
    while (!this.disposed) {
      if (this.running) {
        await this.running;
        continue;
      }
      if (!this.pending || this.s.state === "failed") return;
      await this.run();
    }
  }

  retry(): Promise<void> {
    if (this.s.state === "failed") this.set({ state: "dirty" });
    return this.flush();
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
  }

  private schedule(now: number) {
    this.clear();
    const delay = this.o.delay ?? 800;
    const maxWait = this.o.maxWait ?? 5000;
    const wait = Math.max(0, Math.min(delay, (this.firstPending ?? now) + maxWait - now));
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, wait);
  }

  private clear() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async run(): Promise<void> {
    const version = this.version;
    const value = this.latest as T;
    this.set({ state: "saving" });
    const job = (async () => {
      try {
        await this.o.save(value);
        this.savedVersion = version;
        if (!this.pending) {
          this.firstPending = null;
          await this.drafts;
          await this.o.draft(null).catch(() => {});
          // A change may have arrived while the draft was being removed.
          this.set(this.pending ? { state: "dirty" } : { state: "saved", at: (this.o.now ?? Date.now)() });
        } else {
          this.set({ state: "dirty" });
        }
      } catch (e) {
        const conflict = e instanceof Error && e.name === "ConflictError";
        this.set({ state: "failed", message: e instanceof Error ? e.message : "The file couldn't be saved.", conflict });
      }
    })();
    this.running = job;
    await job;
    this.running = null;
    if (this.pending && this.s.state === "dirty" && !this.disposed) this.schedule((this.o.now ?? Date.now)());
  }

  private set(s: SaveState) {
    this.s = s;
    if (!this.disposed) this.o.onState(s);
  }
}

export function saveStateLabel(s: SaveState): string {
  switch (s.state) {
    case "saved":
      return "Saved";
    case "dirty":
      return "Unsaved changes";
    case "saving":
      return "Saving…";
    case "failed":
      return s.conflict ? "Not saved: changed elsewhere" : "Couldn't save";
  }
}
