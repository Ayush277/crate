import { describe, expect, it } from "vitest";
import { strayNumbers } from "./report";

const f = { done: ["Ravi: KB-204"], late: [], next: ["Asha: rent, for 3 Jan"], files: ["a.pdf (added by Ravi)", "b.pdf (added by Ravi)"], asked: [] };

describe("strayNumbers", () => {
  it("lets counts, dates of the week and the facts' own numbers through", () => expect(strayNumbers("2 files, 1 done: KB-204. Rent by 3 January, week of 28 December 2026.", "2026-12-28", f)).toEqual([]));
  it("points at a number nobody gave it, also when it's the month's", () => expect(strayNumbers("About 12 papers and 450 rupees are left.", "2026-12-28", f)).toEqual(["12", "450"]));
});
