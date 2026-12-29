import { describe, expect, it } from "vitest";
import { boardWith, cardRows, isSuggestion, readSuggestion, suggestionName, type Suggestion } from "./suggestion";

const base: Suggestion = { crate: "suggestion", fileId: "f", fileName: "Plan.canvas", modifiedAt: 1, from: "Claude Code", why: "", at: 1 };
const board = JSON.stringify({ nodes: [{ id: "a", type: "text", text: "Hello", x: 0, y: 0, width: 260, height: 130 }], edges: [] });

describe("suggestions from other apps", () => {
  it("knows its own files by name and origin", () => {
    const name = suggestionName("3582113a-0000-4000-8000-000000000000");
    expect(name).toBe("Suggestion 3582113a.json");
    expect(isSuggestion({ name, origin: "crate", trashedAt: null })).toBe(true);
    expect(isSuggestion({ name, trashedAt: null })).toBe(false);
    expect(isSuggestion({ name, origin: "crate", trashedAt: 5 })).toBe(false);
  });
  it("turns away what isn't one", () => {
    expect(readSuggestion("nope")).toBeNull();
    expect(readSuggestion("{}")).toBeNull();
    expect(readSuggestion(JSON.stringify(base))).toEqual(base);
  });
  it("adds only the ticked cards, and moves nothing", () => {
    const s = { ...base, cards: [{ title: "One", body: "x" }, { title: "Two", body: "" }] };
    expect(cardRows(s)).toHaveLength(2);
    const doc = JSON.parse(boardWith(board, s, new Set([1]))) as { nodes: { id: string; x: number; text: string }[] };
    expect(doc.nodes).toHaveLength(2);
    expect(doc.nodes[0]).toMatchObject({ id: "a", x: 0 });
    expect(doc.nodes[1]!.text).toContain("Two");
  });
});
