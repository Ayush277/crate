import { afterEach, describe, expect, it, vi } from "vitest";
import { GUEST_TABS, GUEST_UPLOADS, guestNow, letGuest, LOCKED, LOCKED_PLACES, lockedPhrase, setGuestGate, stopGuest, uploadsLeft } from "./guest";
import { places } from "../places";
import { hasRoom, initialTabs, tabsReducer, type TabsState } from "../tabs";

const file = (origin: string, trashedAt: number | null = null) => ({ origin, trashedAt }) as unknown as Parameters<typeof uploadsLeft>[0][number];
const open = (s: TabsState, href: string) => tabsReducer(s, { type: "open", href }, GUEST_TABS);
const hrefs = (s: TabsState) => s.tabs.map((t) => t.href);

afterEach(() => setGuestGate(null));

describe("without an account", () => {
  it("has three tabs open and no more, whatever is in them", () => {
    const full = open(open(initialTabs("/app/"), "/app/file/?id=a"), "/app/file/?id=sample");
    expect(full.tabs).toHaveLength(3);
    expect(open(full, "/app/library/")).toBe(full);
    expect(hasRoom(full, "/app/file/?id=b", GUEST_TABS)).toBe(false);
    expect(hasRoom(full, "/app/file/?id=a", GUEST_TABS)).toBe(true);
    // Nor does another file take the place of an open one.
    expect(tabsReducer(full, { type: "navigate", href: "/app/file/?id=b" }, GUEST_TABS)).toBe(full);
    const closed = tabsReducer(full, { type: "close", id: full.activeId }, GUEST_TABS);
    expect(hrefs(open(closed, "/app/file/?id=b"))).toContain("/app/file/?id=b");
  });

  it("closes what's over three, keeping the tab in front", () => {
    let s = initialTabs("/app/");
    for (const id of ["a", "b", "c", "d"]) s = tabsReducer(s, { type: "open", href: `/app/file/?id=${id}` });
    const fit = tabsReducer(s, { type: "fit" }, GUEST_TABS);
    expect(fit.tabs).toHaveLength(3);
    expect(fit.activeId).toBe(s.activeId);
    expect(tabsReducer(s, { type: "fit" })).toBe(s);
  });

  it("adds three files, not counting what Crate made or what's in the Trash", () => {
    expect(GUEST_UPLOADS).toBe(3);
    expect(uploadsLeft([])).toBe(3);
    expect(uploadsLeft([file("upload"), file("crate"), file("upload", 1)])).toBe(2);
    expect(uploadsLeft(Array.from({ length: 5 }, () => file("upload")))).toBe(0);
  });

  it("asks to sign up, except while Crate makes something for them", async () => {
    expect(stopGuest("folders")).toBe(false);
    const ask = vi.fn();
    setGuestGate(ask);
    expect(stopGuest("folders")).toBe(true);
    expect(ask).toHaveBeenCalledWith("folders");
    await letGuest(async () => expect(stopGuest("create")).toBe(false));
    expect(guestNow()).toBe(true);
    await expect(letGuest(() => Promise.reject(new Error("no")))).rejects.toThrow();
    expect(guestNow()).toBe(true);
  });

  it("marks only places that exist, with a name for the prompt", () => {
    for (const [place, feature] of Object.entries(LOCKED_PLACES)) {
      expect(places.some((p) => p.id === place)).toBe(true);
      expect(LOCKED[feature!]).toBeTruthy();
    }
    for (const free of ["home", "library", "recent", "starred", "trash", "settings"]) expect(LOCKED_PLACES[free]).toBeUndefined();
    expect(lockedPhrase("folders")).toBe("new folders");
    expect(lockedPhrase("planner")).toBe("Planner");
  });
});
