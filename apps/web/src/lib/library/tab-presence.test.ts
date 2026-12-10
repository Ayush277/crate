import { afterEach, describe, expect, it, vi } from "vitest";

/** A stand-in for navigator.locks that keeps held locks in a list, as the browser does per origin. */
function fakeLocks(otherHeld: string[] = []) {
  const held = otherHeld.map((name) => ({ name, mode: "exclusive" as const }));
  vi.stubGlobal("navigator", {
    locks: {
      request: (name: string) => {
        held.push({ name, mode: "exclusive" });
        return new Promise(() => {});
      },
      query: async () => ({ held, pending: [] }),
    },
  });
}

describe("tab presence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("holds a lock for this tab and treats its own drafts as not from another open tab", async () => {
    fakeLocks();
    const { tabId, tabOpen } = await import("./tab-presence");
    const id = tabId();
    expect(tabId()).toBe(id);
    expect(await tabOpen(id)).toBe(false);
  });

  it("tells an open tab's draft from a closed tab's draft", async () => {
    fakeLocks(["crate-tab-open-one"]);
    const { tabOpen } = await import("./tab-presence");
    expect(await tabOpen("open-one")).toBe(true);
    expect(await tabOpen("closed-one")).toBe(false);
    expect(await tabOpen(undefined)).toBe(false);
  });

  it("falls back to offering recovery where Web Locks aren't available", async () => {
    vi.stubGlobal("navigator", {});
    const { tabId, tabOpen } = await import("./tab-presence");
    expect(tabId()).toMatch(/[0-9a-f-]{36}/);
    expect(await tabOpen("anything")).toBe(false);
  });
});
