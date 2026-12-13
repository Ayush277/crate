import { describe, expect, it } from "vitest";
import { layoutBlocks } from "./fold";

const h = (level: number, folded = false, title = "") => ({ type: "heading", level, folded, title });
const p = { type: "paragraph" };
const hr = { type: "horizontalRule" };

describe("folding and tabs", () => {
  it("hides what's under a folded heading until the next heading at its level or a divider", () => {
    const l = layoutBlocks([h(1, true), p, h(2), p, h(1), p], false, 0);
    expect([...l.hidden]).toEqual([1, 2, 3]);
    expect(l.folds.get(0)).toBe(3);
    expect([...layoutBlocks([h(2, true), p, hr, p], false, 0).hidden]).toEqual([1]);
    expect([...layoutBlocks([h(2, true), p, h(3, true), p, h(2), p], false, 0).hidden]).toEqual([1, 2, 3]);
  });

  it("never folds Heading 4", () => {
    expect(layoutBlocks([h(4, true), p], false, 0).hidden.size).toBe(0);
  });

  it("shows one Heading 1 section at a time as tabs, keeping the text above the first", () => {
    const blocks = [p, h(1, false, "Plan"), p, h(1, false, "Notes"), p, p];
    const first = layoutBlocks(blocks, true, 0);
    expect(first.tabs).toEqual([{ index: 1, title: "Plan" }, { index: 3, title: "Notes" }]);
    expect([...first.hidden]).toEqual([3, 4, 5]);
    expect([...layoutBlocks(blocks, true, 1).hidden]).toEqual([1, 2]);
    expect([...layoutBlocks(blocks, true, 9).hidden]).toEqual([1, 2]);
    expect(layoutBlocks([p, p], true, 0).hidden.size).toBe(0);
  });
});
