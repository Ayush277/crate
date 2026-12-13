import { describe, expect, it } from "vitest";
import { docText } from "./schema";
import { textToDoc } from "./notebook";

describe("plain text to notebook", () => {
  it("keeps paragraphs and line breaks, and recognises headings, lists and checkboxes", () => {
    const doc = textToDoc("# Plan\n\nFirst line\nsecond line\n\n- milk\n- eggs\n\n- [ ] call\n- [x] pay\n\n1. one\n2. two");
    expect(doc.content!.map((b) => b.type)).toEqual(["heading", "paragraph", "bulletList", "taskList", "orderedList"]);
    expect(doc.content![1]!.content!.some((n) => n.type === "hardBreak")).toBe(true);
    expect(doc.content![3]!.content![1]!.attrs!.checked).toBe(true);
    expect(docText(doc)).toContain("second line");
  });
  it("an empty file gives an empty notebook", () => {
    expect(textToDoc("").content).toEqual([{ type: "paragraph" }]);
  });
});
