import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosave, saveStateLabel, type SaveState } from "./autosave";

function setup(save: (v: string) => Promise<void> = async () => {}) {
  const states: SaveState["state"][] = [];
  const drafts: (string | null)[] = [];
  const saved: string[] = [];
  const a = new Autosave<string>({
    delay: 100,
    maxWait: 1000,
    save: async (v) => {
      await save(v);
      saved.push(v);
    },
    draft: async (v) => void drafts.push(v),
    onState: (s) => states.push(s.state),
  });
  return { a, states, drafts, saved };
}

describe("autosave", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("drafts every change, saves once after a pause, then removes the draft", async () => {
    const { a, states, drafts, saved } = setup();
    a.change("a");
    a.change("ab");
    expect(a.state.state).toBe("dirty");
    await vi.advanceTimersByTimeAsync(150);
    expect(saved).toEqual(["ab"]);
    expect(drafts).toEqual(["a", "ab", null]);
    expect(states.at(-1)).toBe("saved");
    expect(a.pending).toBe(false);
  });

  it("saves while typing continues once the longest wait passes", async () => {
    const { a, saved } = setup();
    for (let i = 0; i < 15; i++) {
      a.change(`v${i}`);
      await vi.advanceTimersByTimeAsync(80);
    }
    expect(saved.length).toBeGreaterThanOrEqual(1);
  });

  it("keeps the draft and reports failure; retry saves", async () => {
    let fail = true;
    const { a, drafts, saved } = setup(async () => {
      if (fail) throw new Error("Disk full");
    });
    a.change("x");
    await vi.advanceTimersByTimeAsync(150);
    expect(a.state).toEqual({ state: "failed", message: "Disk full", conflict: false });
    expect(drafts).toEqual(["x"]);
    expect(saveStateLabel(a.state)).toBe("Couldn't save");
    fail = false;
    await a.retry();
    expect(saved).toEqual(["x"]);
    expect(drafts.at(-1)).toBeNull();
    expect(a.state.state).toBe("saved");
  });

  it("flags conflicts", async () => {
    const { a } = setup(async () => {
      const e = new Error("changed");
      e.name = "ConflictError";
      throw e;
    });
    a.change("x");
    await a.flush();
    expect(a.state).toMatchObject({ state: "failed", conflict: true });
    expect(saveStateLabel(a.state)).toBe("Not saved: changed elsewhere");
  });

  it("saves a change made during a save afterwards, without losing it", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const { a, saved } = setup(async () => {
      if (first) {
        first = false;
        await gate;
      }
    });
    a.change("one");
    const f = a.flush();
    a.change("two");
    release();
    await f;
    expect(saved).toEqual(["one", "two"]);
    expect(a.pending).toBe(false);
  });
});
