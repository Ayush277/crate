import { getSchema } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { collectThreads, commentForWord, mentionedIn, readReplies, splitMentions } from "./comments";
import { docExtensions } from "./schema";

const schema = getSchema(docExtensions());
const note = (attrs: Record<string, unknown>) => ({ type: "note", attrs });

describe("comments", () => {
  it("collects threads with replies, joining pieces of one comment", () => {
    const doc = PMNode.fromJSON(schema, {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello " },
            { type: "text", text: "big", marks: [note({ id: "c1", text: "Why?", by: "Asha", at: 5, replies: [{ by: "Ben", at: 6, text: "@Asha because" }] })] },
            { type: "text", text: " world", marks: [{ type: "bold" }, note({ id: "c1", text: "Why?", by: "Asha", at: 5, replies: [{ by: "Ben", at: 6, text: "@Asha because" }] })] },
            { type: "text", text: " old", marks: [note({ text: "Legacy note" })] },
          ],
        },
      ],
    });
    const t = collectThreads(doc);
    expect(t.map((x) => [x.text, x.quote, x.ranges.length, x.by])).toEqual([
      ["Why?", "big world", 2, "Asha"],
      ["Legacy note", " old", 1, ""],
    ]);
    expect(t[0]!.replies).toEqual([{ by: "Ben", at: 6, text: "@Asha because" }]);
    expect(mentionedIn(t[0]!, ["Asha", "Ben"])).toEqual(["Asha"]);
  });

  it("finds @mentions of known names, including names with spaces", () => {
    expect(splitMentions("Ask @Mary Jane and @bob, not bob@x.com", ["Mary Jane", "Bob"])).toEqual([
      { text: "Ask " },
      { text: "@Mary Jane", mention: "Mary Jane" },
      { text: " and " },
      { text: "@bob", mention: "Bob" },
      { text: ", not bob@x.com" },
    ]);
    expect(splitMentions("@Maryanne", ["Mary"])).toEqual([{ text: "@Maryanne" }]);
  });

  it("reads damaged reply lists safely and exports threads to Word", () => {
    expect(readReplies("not json")).toEqual([]);
    expect(readReplies([{ by: "A", at: 1, text: "ok" }, 5])).toEqual([{ by: "A", at: 1, text: "ok" }]);
    expect(commentForWord({ text: "Check", replies: [{ by: "Ben", at: 1, text: "Done" }] })).toBe("Check\nBen: Done");
  });
});
