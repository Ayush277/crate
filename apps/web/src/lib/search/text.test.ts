import { describe, expect, it } from "vitest";
import { chunkDoc, rankChunks, searchText, snippetAt, terms } from "./text";

const docs = [
  { fileId: "inv", pages: ["Invoice INV-2041 from Northwind Paper", "Total due 1,840.00 by 12 October"] },
  { fileId: "lease", pages: ["The tenant shall pay rent of £1,450 on the first day of each month."] },
  { fileId: "notes", pages: ["Northwind called about paper stock. Paper prices rise in October."] },
];

describe("search inside files", () => {
  it("splits queries into words", () => {
    expect(terms("  Northwind, PAPER  invoice ")).toEqual(["northwind", "paper", "invoice"]);
    expect(terms("a 4 b")).toEqual(["4"]);
  });

  it("finds files holding every word and ranks a phrase first", () => {
    const hits = searchText(docs, "northwind paper");
    expect(hits.map((h) => h.fileId)).toEqual(["inv", "notes"]);
    expect(hits[0]!.page).toBe(1);
    expect(hits[0]!.snippet.match.toLowerCase()).toBe("northwind paper");
    expect(searchText(docs, "october total").map((h) => h.fileId)).toEqual(["inv"]);
    expect(searchText(docs, "october total")[0]!.page).toBe(2);
    expect(searchText(docs, "rent")[0]!.page).toBeNull();
    expect(searchText(docs, "unicorn")).toEqual([]);
  });

  it("cuts snippets at word boundaries", () => {
    const text = "word ".repeat(60) + "needle " + "more ".repeat(60);
    const s = snippetAt(text, text.indexOf("needle"), 6, 60);
    expect(s.match).toBe("needle");
    expect(s.before.startsWith("…")).toBe(true);
    expect(s.after.endsWith("…")).toBe(true);
    expect(s.before.length + s.after.length).toBeLessThan(80);
  });

  it("chunks long text and ranks passages for a question", () => {
    const long = { fileId: "big", pages: ["Intro. " + "Filler sentence here. ".repeat(80) + "\n\nThe deposit is returned within ten working days. " + "More filler. ".repeat(80)] };
    const chunks = chunkDoc(long, 400);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.text.length <= 400)).toBe(true);
    const [best] = rankChunks(chunks, "When is the deposit returned?", 1);
    expect(best!.text).toContain("deposit is returned");
    expect(chunkDoc(docs[0]!).map((c) => c.page)).toEqual([1, 2]);
  });
});
