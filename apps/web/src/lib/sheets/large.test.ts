import { describe, expect, it } from "vitest";
import { recalc, type Row } from "./book";

describe("large sheets", () => {
  it("recalculates 20,000 rows of formulas correctly, and quickly the second time", () => {
    const rows: Row[] = [[{ v: "Qty" }, { v: "Price" }, { v: "Total" }]];
    for (let r = 2; r <= 20_001; r++) rows.push([{ v: r % 7 }, { v: 2.5 }, { v: null, f: `A${r}*B${r}` }]);
    rows.push([null, null, { v: null, f: "SUM(C2:C20001)" }]);
    const first = recalc(rows);
    expect(first[20_001]![2]!.v).toBe(rows.slice(1, 20_001).reduce((s, r) => s + (r[0]!.v as number) * 2.5, 0));
    const t = performance.now();
    const again = recalc(first);
    expect(performance.now() - t).toBeLessThan(2000);
    expect(again).toBe(first); // nothing changed, so the same rows come back
  });
});
