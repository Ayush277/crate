import type { FileRecord } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { convert, ConvertError, targetsFor, pageParagraphs } from "./convert";

const rec = (name: string, formatId: string): FileRecord => ({ id: name, name, formatId, mime: "", size: 0, sha256: null, folderId: null, createdAt: 0, modifiedAt: 0, originalModifiedAt: null, openedAt: null, starred: false, trashedAt: null, storage: "idb", origin: "crate" });
const blob = (s: string) => new Blob([s]);
const read = (b: Blob) => b.text();

describe("conversion", () => {
  it("offers only real targets, never the source's own format", () => {
    expect(targetsFor("xlsx").map((t) => t.id)).toEqual(["ods", "pdf", "csv", "tsv", "json"]);
    expect(targetsFor("pdf").map((t) => t.id)).toEqual(["docx", "cratedoc", "txt", "png-pages", "jpeg-pages"]);
    expect(targetsFor("pptx").map((t) => t.id)).toEqual(["pdf"]);
    expect(targetsFor("svg")).toEqual([]);
  });

  it("CSV to a workbook types numbers but keeps IDs and formula-like text as text", async () => {
    const r = await convert(rec("t.csv", "csv"), blob("id,n,ok,f\n007,12.5,TRUE,=1+1\n"), "xlsx");
    const ws = XLSX.read(await r.outputs[0]!.blob.arrayBuffer()).Sheets.Sheet1!;
    expect(r.outputs[0]!.name).toBe("t.xlsx");
    expect([ws.A2!.v, ws.B2!.v, ws.C2!.v, ws.D2!.v, ws.D2!.f]).toEqual(["007", 12.5, true, "=1+1", undefined]);
  });

  it("a sheet becomes JSON records; JSON and YAML convert both ways; bad data is refused", async () => {
    const r = await convert(rec("t.csv", "csv"), blob("name,age\nAsha,30\n"), "json");
    expect(JSON.parse(await read(r.outputs[0]!.blob))).toEqual([{ name: "Asha", age: "30" }]);
    const y = await convert(rec("d.json", "json"), blob('{"a":[1,2]}'), "yaml");
    expect(await read(y.outputs[0]!.blob)).toBe("a:\n  - 1\n  - 2\n");
    const j = await convert(rec("d.yaml", "yaml"), blob("a: 1\n"), "json");
    expect(JSON.parse(await read(j.outputs[0]!.blob))).toEqual({ a: 1 });
    const c = await convert(rec("d.json", "json"), blob('[{"a":1,"b":"x,y"},{"a":2,"c":{"d":1}}]'), "csv");
    expect(await read(c.outputs[0]!.blob)).toBe('a,b,c\n1,"x,y",\n2,,"{""d"":1}"\n');
    await expect(convert(rec("d.json", "json"), blob('{"a":1}'), "csv")).rejects.toBeInstanceOf(ConvertError);
    await expect(convert(rec("d.json", "json"), blob("{oops"), "yaml")).rejects.toThrow("couldn't be read");
  });

  it("Markdown and text become documents, and documents become Markdown, text and HTML", async () => {
    const md = "# Title\n\nSome **bold** text.\n\n- one\n- two\n\n<script>alert(1)</script>\n";
    const d = await convert(rec("n.md", "md"), blob(md), "cratedoc");
    const doc = JSON.parse(await read(d.outputs[0]!.blob));
    expect(doc.format).toBe("crate-doc");
    expect(doc.content.content[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    const html = await read((await convert(rec("n.md", "md"), blob(md), "html")).outputs[0]!.blob);
    expect(html).toContain("<h1>Title</h1>");
    expect(html).not.toContain("<script>alert");
    const back = await read((await convert(rec("n.cratedoc", "cratedoc"), d.outputs[0]!.blob, "md")).outputs[0]!.blob);
    expect(back).toContain("# Title");
    expect(back).toContain("**bold**");
    const txt = await convert(rec("a.txt", "txt"), blob("one\ntwo\n\nthree"), "cratedoc");
    const plain = await read((await convert(rec("a.cratedoc", "cratedoc"), txt.outputs[0]!.blob, "txt")).outputs[0]!.blob);
    expect(plain.trim()).toBe("one\ntwo\n\nthree");
  });
});

describe("PDF text to paragraphs", () => {
  it("joins wrapped lines, mends hyphenation, keeps short lines and blank-line breaks", () => {
    const wrapped = "Payment is due within thirty days of the date on this in-\nvoice, by bank transfer to the account shown at the foot\nof the page.\n\n  Late fees apply.\n";
    expect(pageParagraphs(wrapped)).toEqual(["Payment is due within thirty days of the date on this invoice, by bank transfer to the account shown at the foot of the page.", "Late fees apply."]);
    // Short lines (table rows, headings) stay apart.
    expect(pageParagraphs("Invoice INV-2041\nReam paper A4 x 40   1,600.00\nVAT 15%   240.00")).toEqual(["Invoice INV-2041", "Ream paper A4 x 40   1,600.00", "VAT 15%   240.00"]);
    expect(pageParagraphs("   \n\n")).toEqual([]);
  });
});
