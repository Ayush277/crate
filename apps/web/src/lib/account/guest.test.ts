import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_FILE_LIMIT, guestFiles, guestMayOpen, LOCKED, LOCKED_PLACES, SAMPLE_KEY } from "./guest";
import { places } from "../places";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});

describe("without an account", () => {
  it("opens three files and no more", () => {
    expect(GUEST_FILE_LIMIT).toBe(3);
    expect(["a", "b", "c", "d"].map(guestMayOpen)).toEqual([true, true, true, false]);
    expect(guestFiles()).toEqual(["a", "b", "c"]);
  });

  it("keeps opening the same three", () => {
    ["a", "b", "c", "d"].forEach(guestMayOpen);
    expect(["c", "a", "b"].map(guestMayOpen)).toEqual([true, true, true]);
  });

  it("gives someone who had used up two one more", () => {
    kept.set("crate.guest.opened", JSON.stringify(["a", "b"]));
    expect(["c", "d"].map(guestMayOpen)).toEqual([true, false]);
  });

  it("doesn't count the sample files", () => {
    kept.set(SAMPLE_KEY, JSON.stringify({ files: ["s1", "s2"] }));
    expect(["s1", "a", "s2", "b", "c", "d"].map(guestMayOpen)).toEqual([true, true, true, true, true, false]);
  });

  it("marks only places that exist, with a name for the prompt", () => {
    for (const [place, feature] of Object.entries(LOCKED_PLACES)) {
      expect(places.some((p) => p.id === place)).toBe(true);
      expect(LOCKED[feature!]).toBeTruthy();
    }
    for (const open of ["home", "library", "recent", "starred", "trash", "settings"]) expect(LOCKED_PLACES[open]).toBeUndefined();
  });
});
