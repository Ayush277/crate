import { describe, expect, it } from "vitest";
import { exampleBoard } from "./ai/example";
import { parseCanvas } from "./canvas/model";
import { ASKED, FACTS, factOf, JOINS, PAPERS, paperOf } from "./example-board";

describe("the example board", () => {
  it("quotes only words that are really on the page", () => {
    for (const f of FACTS.filter((x) => x.quote)) expect(paperOf(f.paper).pages[f.page! - 1]!.lines.some((l) => l.includes(f.quote!)), f.id).toBe(true);
  });
  it("has a page or a moment for every card", () => {
    for (const f of FACTS) expect(f.quote ? f.page : f.at, f.id).toBeGreaterThan(0);
  });
  it("numbers the sources of each answer from 1, one for each card used", () => {
    for (const a of ASKED) {
      expect(a.a.filter((x) => typeof x === "number"), a.q).toEqual(a.from.map((_, i) => i + 1));
      for (const id of a.from) expect(factOf(id), id).toBeDefined();
    }
  });
  it("adds up", () => {
    const [sum] = ASKED.flatMap((a) => (a.sum ? [a.sum.replace(/,(?=\d)/g, "")] : []));
    const [, a, b, total] = /(\d+) \+ (\d+) = (\d+)/.exec(sum!)!;
    expect(Number(a) + Number(b)).toBe(Number(total));
  });
  it("becomes a real board, with every card joined and pointing at its file", () => {
    const read = parseCanvas(exampleBoard(PAPERS.map((p) => ({ paper: p.id, id: `f-${p.id}`, name: p.file, path: `Example/${p.file}` }))));
    if (!read.ok) throw new Error(read.message);
    const { doc } = read;
    const cards = doc.nodes.filter((n) => n.type === "text" && n.card);
    expect(cards).toHaveLength(FACTS.length);
    expect(doc.edges.length).toBeGreaterThanOrEqual(JOINS.length);
    for (const c of cards) expect(c.type === "text" && c.card?.proof?.id).toMatch(/^f-/);
  });
});
