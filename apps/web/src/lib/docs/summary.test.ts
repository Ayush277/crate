import { describe, expect, it } from "vitest";
import { daysUntil, docStats, readTiles, tileView } from "./summary";

const doc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Launch plan" }] },
    { type: "paragraph", content: [{ type: "text", text: "Ship it — see " }, { type: "text", text: "e", marks: [{ type: "bold" }] }, { type: "text", text: "verything " }, { type: "text", text: "the brief", marks: [{ type: "link", attrs: { href: "https://example.com" } }] }] },
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "Draft" }] }] }, { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text: "Review" }] }] }] },
  ],
};

describe("summary tiles", () => {
  it("counts words, checklist items, headings and links", () => {
    expect(docStats(doc)).toEqual({ words: 10, tasks: { done: 1, total: 2 }, headings: 1, tables: 0, images: 0, links: 1 });
  });

  it("shows progress and target dates", () => {
    const s = docStats(doc);
    expect(tileView({ kind: "tasks", label: "" }, s, new Date())).toMatchObject({ value: "1/2", progress: 0.5 });
    const today = new Date(2026, 11, 13);
    expect(daysUntil("2026-12-25", today)).toBe(12);
    expect(tileView({ kind: "date", label: "Launch", date: "2026-12-10" }, s, today)).toMatchObject({ value: "3 days ago", tone: "late" });
    expect(tileView({ kind: "date", label: "", date: "2026-12-14" }, s, today).value).toBe("Tomorrow");
  });

  it("keeps at most three valid tiles", () => {
    expect(readTiles([{ kind: "words" }, { kind: "bogus" }, { kind: "tasks" }, { kind: "count", of: "tables" }, { kind: "words" }])).toEqual([
      { kind: "words", label: "" },
      { kind: "tasks", label: "" },
      { kind: "count", label: "", of: "tables" },
    ]);
    expect(readTiles(null)).toEqual([]);
  });
});
