import { describe, expect, it } from "vitest";
import { boardFrom, provedIn } from "./answer-board";
import type { Bit } from "./assistant";

const at = (file: number, page: number, words: string) => ({ file, spot: { page }, words });
const bits: Bit[] = [
  { kind: "text", text: "**The deposit is 36,000.** It comes back in 15 days " },
  { kind: "ref", at: at(0, 2, "The deposit of 36,000 is returned within 15 days.") },
  { kind: "text", text: "\n- The plumber was paid 2,400 " },
  { kind: "ref", at: at(1, 1, "Total 2,400") },
  { kind: "text", text: ", as the bill says " },
  { kind: "ref", at: at(1, 1, "Total 2,400") },
] as Bit[];
const files = [
  { id: "a", name: "Agreement.pdf", path: "Agreement.pdf" },
  { id: "b", name: "Bill.pdf", path: "Bill.pdf" },
];

describe("an answer as a board", () => {
  it("lists each place once, with what the answer said there", () => {
    const found = provedIn(bits);
    expect(found).toHaveLength(2);
    expect(found.map((p) => p.at.file)).toEqual([0, 1]);
    expect(found[0]!.said).toBe("It comes back in 15 days");
    expect(found[1]!.said).toContain("The plumber was paid 2,400");
  });

  it("joins the answer to a card for every place that proves it", () => {
    const doc = boardFrom("What did I pay?", "Two things.", bits, files);
    const cards = doc.nodes.filter((n) => n.type === "text");
    expect(cards).toHaveLength(3);
    const main = cards[0]!;
    expect(doc.edges.filter((e) => e.fromNode === main.id)).toHaveLength(2);
    expect(doc.nodes.every((n) => n.id === main.id || n.x > main.x)).toBe(true);
  });

  it("is one card when the answer points nowhere", () => {
    const doc = boardFrom("Hello?", "Hi.", [{ kind: "text", text: "Hi." }], files);
    expect(doc.nodes).toHaveLength(1);
    expect(doc.edges).toHaveLength(0);
  });
});
