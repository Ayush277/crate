import { describe, expect, it } from "vitest";
import { joinedSince, wallFor } from "./wall";

describe("the wall of crates", () => {
  it("gives the first person the middle, and nobody a seat that's cut off", () => {
    const w = wallFor(900, 200, 5);
    expect(w.seats[0]).toEqual({ x: 450, y: 100 });
    for (const s of w.seats) {
      expect(s.x - w.size / 2).toBeGreaterThanOrEqual(0);
      expect(s.y + w.size / 2).toBeLessThanOrEqual(200);
    }
    expect(new Set(w.seats.map((s) => `${s.x},${s.y}`)).size).toBe(w.seats.length);
  });

  it("makes the crates smaller as more people join, on a phone too", () => {
    expect(wallFor(900, 200, 300).size).toBeLessThan(wallFor(900, 200, 5).size);
    expect(wallFor(340, 180, 40).seats.length).toBeGreaterThanOrEqual(60);
  });

  it("counts who joined lately", () => {
    const now = Date.parse("2026-12-29T12:00:00Z");
    expect(joinedSince(["2026-12-29T01:00:00Z", "2026-12-23T00:00:00Z", "2026-12-01T00:00:00Z"], 7, now)).toBe(2);
  });
});
