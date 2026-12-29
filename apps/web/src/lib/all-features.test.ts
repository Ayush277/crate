import { describe, expect, it } from "vitest";
import { ALL_FEATURES, FEATURE_COUNT, FEATURE_NAMES } from "./all-features";

describe("the list of everything Crate does", () => {
  it("counts each thing once", () => {
    const seen = FEATURE_NAMES.map((f) => f.toLowerCase());
    expect(seen.filter((f, i) => seen.indexOf(f) !== i)).toEqual([]);
    expect(FEATURE_COUNT).toBe(ALL_FEATURES.reduce((n, g) => n + g.items.length, 0));
  });
});
