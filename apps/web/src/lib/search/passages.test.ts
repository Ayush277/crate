import { describe, expect, it } from "vitest";
import { around, findPassages, marksIn, searchWords, spotWords, wordPatterns } from "./passages";

const marked = (text: string, words: string[], loose = false) => marksIn(text, wordPatterns(words, loose)).marks.map(([s, e]) => text.slice(s, e));

describe("search words", () => {
  it("drops small words from a question, but not when they are all there is", () => {
    expect(searchWords("When is the deposit returned?")).toEqual(["deposit", "returned"]);
    expect(searchWords("to be")).toEqual(["to", "be"]);
  });
  it("finds other forms of a word and marks the whole word", () => {
    expect(marked("It returns after the return date.", ["returned"])).toEqual(["returns", "return"]);
  });
  it("reads numbers with or without commas", () => {
    expect(marked("Total 12,000 and 120001", ["12000"])).toEqual(["12,000"]);
  });
  it("doesn't mark the middle of a word unless asked", () => {
    expect(marked("An invoice", ["voice"])).toEqual([]);
    expect(marked("An invoice", ["voice"], true)).toEqual(["voice"]);
  });
  it("marks words side by side as one stretch", () => {
    expect(marked("The security deposit is due", ["security", "deposit"])).toEqual(["security deposit"]);
  });
});

describe("passages", () => {
  const lease = { fileId: "lease", pages: ["Rental agreement\nBetween two people.", "7. Deposit\nThe deposit is returned within 30 days\nof the last day of the lease.\n\nOther terms"] };
  const sheet = { fileId: "sheet", pages: ["Budget\nItem\tCost\nDeposit\t45000\nRent\t15000"] };
  it("gives the line with a line either side, and its page", () => {
    const { docs, match } = findPassages([lease, sheet], "When is the deposit returned?");
    expect(match).toBe("all");
    expect(docs.map((d) => d.fileId)).toEqual(["lease"]);
    const p = docs[0]!.passages[0]!;
    expect(p.page).toBe(2);
    expect(p.lines.map((l) => l.text)).toEqual(["7. Deposit", "The deposit is returned within 30 days", "of the last day of the lease."]);
    expect(p.lines[p.best]!.at).toBe(1);
  });
  it("keeps a table row on its own", () => {
    const p = findPassages([sheet], "rent").docs[0]!.passages[0]!;
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0]!.look).toBe("r");
  });
  it("says so when no file has every word", () => {
    const r = findPassages([lease, sheet], "deposit umbrella");
    expect(r.match).toBe("most");
    expect(r.docs).toHaveLength(2);
  });
  it("finds nothing for nothing", () => {
    expect(findPassages([lease], "  ").docs).toEqual([]);
    expect(findPassages([lease], "zebra").docs).toEqual([]);
  });
  it("cuts a long paragraph around the mark", () => {
    const text = `${"word ".repeat(100)}deposit ${"tail ".repeat(100)}`;
    const cut = around({ at: 0, text, look: "p", marks: [[500, 507]] });
    expect(cut.text.length).toBeLessThan(320);
    expect(cut.text.slice(...cut.marks[0]!)).toBe("deposit");
  });
  it("opens the file with a few words before the match", () => {
    expect(spotWords({ at: 0, text: "a b c d e f deposit is due", look: "p", marks: [[12, 19]] })).toBe("c d e f deposit is due");
  });
});
