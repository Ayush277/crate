import { describe, expect, it } from "vitest";
import { insertBlock, makeLink, outline, stats, toggleLines, toggleTask, toggleWrap } from "./edit";

const run = (text: string, e: { from: number; to: number; insert: string }) => text.slice(0, e.from) + e.insert + text.slice(e.to);

describe("markdown editing", () => {
  it("wraps, and unwraps when the marks are already there", () => {
    const on = toggleWrap("say hi now", 4, 6, "**", "bold");
    expect(run("say hi now", on)).toBe("say **hi** now");
    expect([on.anchor, on.head]).toEqual([6, 8]);
    const off = toggleWrap("say **hi** now", 6, 8, "**", "bold");
    expect(run("say **hi** now", off)).toBe("say hi now");
    expect(run("a  b", toggleWrap("a  b", 2, 2, "*", "italic"))).toBe("a *italic* b");
  });

  it("adds and removes line prefixes across the selection", () => {
    const text = "one\ntwo\nthree";
    const num = toggleLines(text, 0, text.length, "number");
    expect(run(text, num)).toBe("1. one\n2. two\n3. three");
    const back = toggleLines("1. one\n2. two", 0, 13, "number");
    expect(run("1. one\n2. two", back)).toBe("one\ntwo");
    expect(run("- item", toggleLines("- item", 3, 3, "task"))).toBe("- [ ] item");
    expect(run("## Old", toggleLines("## Old", 2, 2, "h1"))).toBe("# Old");
  });

  it("links and blocks", () => {
    const l = makeLink("see docs", 4, 8);
    expect(run("see docs", l)).toBe("see [docs](https://)");
    expect(run("see docs", l).slice(l.anchor, l.head)).toBe("https://");
    expect(run("para", insertBlock("para", 4, 4, "---"))).toBe("para\n\n---");
  });

  it("ticks checklist items and reads the outline and counts", () => {
    expect(toggleTask("- [ ] a\n- [x] b", 1)).toBe("- [x] a\n- [x] b");
    expect(toggleTask("- [ ] a\n- [x] b", 2)).toBe("- [ ] a\n- [ ] b");
    expect(toggleTask("plain", 1)).toBeNull();
    expect(outline("# Title\n```\n# not a heading\n```\n## Part *two*")).toEqual([
      { level: 1, text: "Title", line: 1, id: "title" },
      { level: 2, text: "Part two", line: 5, id: "part-two" },
    ]);
    expect(stats("# Hello **world**\n\n- one two").words).toBe(4);
  });
});
