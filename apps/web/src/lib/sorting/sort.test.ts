import type { Folder } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import { sortIdea, wordsFrom, type SortChoices } from "./sort";

const none: SortChoices = { off: [], folders: {}, own: [] };
const folder = (id: string, name: string, parentId: string | null = null): Folder => ({ id, name, parentId, createdAt: 0, trashedAt: null });
const pdf = (name: string) => ({ name, formatId: "pdf" });
const invoice = ["Acme Traders Pvt Ltd\nTAX INVOICE\nInvoice No: INV-204\nGSTIN 29ABCDE\nSubtotal 400\nCGST 36"];

describe("where a file goes", () => {
  it("makes a folder when there's none", () => expect(sortIdea(pdf("scan.pdf"), invoice, 0, [], none)).toMatchObject({ folderId: null, make: "Bills and receipts" }));
  it("uses yours when its name says the same", () => expect(sortIdea(pdf("scan.pdf"), invoice, 0, [folder("b", "Invoices"), folder("c", "Bills of lading history")], none)?.folderId).toBe("b"));
  it("goes by the file's own name", () => {
    expect(sortIdea(pdf("Sem_4_Admit-Card.pdf"), [], 0, [], none)?.make).toBe("College");
    expect(sortIdea(pdf("creditCardStatement.pdf"), [], 0, [], none)?.make).toBe("Bank and tax");
    expect(sortIdea(pdf("Electricity bill.pdf"), [], 0, [], none)?.make).toBe("Bills and receipts");
  });
  it("doesn't take college work for a blood test", () => expect(sortIdea(pdf("Lab report 3.pdf"), [], 0, [], none)).toBeNull());
  it("leaves it when it isn't clear", () => expect(sortIdea(pdf("Notes.pdf"), ["Some thoughts about the garden"], 0, [], none)).toBeNull());
  it("leaves writing about a thing alone", () => expect(sortIdea({ name: "How to write an invoice.md", formatId: "md" }, invoice, 0, [], none)).toBeNull());
  it("respects your choices", () => {
    expect(sortIdea(pdf("scan.pdf"), invoice, 0, [], { ...none, off: ["bills"] })).toBeNull();
    expect(sortIdea(pdf("scan.pdf"), invoice, 0, [folder("x", "2027"), folder("b", "Bills")], { ...none, folders: { bills: "x" } })?.folderId).toBe("x");
    expect(sortIdea(pdf("scan.pdf"), invoice, 0, [{ ...folder("x", "2027"), trashedAt: 1 }, folder("b", "Bills")], { ...none, folders: { bills: "x" } })?.folderId).toBe("b");
  });
  it("tries your own rules first, on whole words", () => {
    const own = [{ id: "1", words: ["acme"], folderId: "a" }];
    expect(sortIdea(pdf("scan.pdf"), invoice, 0, [folder("a", "Acme")], { ...none, own })?.folderId).toBe("a");
    expect(sortIdea(pdf("Parents.pdf"), [], 0, [folder("a", "Home")], { ...none, own: [{ id: "1", words: ["rent"], folderId: "a" }] })).toBeNull();
  });
  it("reads typed words", () => expect(wordsFrom(" Physics,  optics lab,physics, a")).toEqual(["physics", "optics lab"]));
});
