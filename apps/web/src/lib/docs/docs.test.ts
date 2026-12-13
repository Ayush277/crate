import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell } from "docx";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportMarkdown } from "./markdown";
import { docText, emptyDoc, parseDoc, serializeDoc, isSafeHref } from "./schema";
import { exportDocx, imageSize, importDocx } from "./word";

const sample = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Plan" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Bold", marks: [{ type: "bold" }] },
        { type: "text", text: " and " },
        { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.com" } }] },
        { type: "text", text: " and " },
        { type: "text", text: "under", marks: [{ type: "underline" }] },
      ],
    },
    { type: "orderedList", attrs: { start: 1 }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "First" }] }] }, { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Second" }] }] }] },
    {
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Format" }] }] }, { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Status" }] }] }] },
        { type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "PDF" }] }] }, { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Done" }] }] }] },
      ],
    },
    { type: "image", attrs: { src: "data:image/webp;base64,UklGRg==", alt: "chart" } },
  ],
};

describe("Crate document files", () => {
  it("serialises, parses and rejects other JSON", async () => {
    const text = await serializeDoc(sample).text();
    expect(parseDoc(text)).toMatchObject({ ok: true, doc: { format: "crate-doc", version: 1 } });
    expect(parseDoc('{"a":1}')).toEqual({ ok: false, message: "This JSON isn't a Crate document." });
    expect(parseDoc('{"format":"crate-doc","version":2,"content":{"type":"doc"}}')).toMatchObject({ ok: false, message: expect.stringContaining("newer version") });
    expect(parseDoc("nope")).toMatchObject({ ok: false });
    expect(emptyDoc().content.type).toBe("doc");
  });
  it("allows only safe links", () => {
    expect(isSafeHref("https://a.b")).toBe(true);
    expect(isSafeHref("mailto:x@y.z")).toBe(true);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,x")).toBe(false);
  });
  it("produces plain text", () => {
    expect(docText(sample)).toContain("Plan\n\nBold and link and under\n\n1. First\n\n2. Second\n\nFormat\tStatus\n\nPDF\tDone\n\n[Image: chart]");
  });
});

describe("export", () => {
  it("writes Markdown with tables and reports underline", () => {
    const { text, skipped } = exportMarkdown(sample);
    expect(text).toContain("# Plan");
    expect(text).toContain("**Bold** and [link](https://example.com)");
    expect(text).toMatch(/1\.\s+First/);
    expect(text).toMatch(/\| Format \| Status \|/);
    expect(skipped).toEqual(["Underlining (Markdown has no underline)"]);
  });

  it("writes a Word file that converts back with its content, and lists what it skipped", async () => {
    const { blob, skipped } = await exportDocx(sample, "Plan");
    expect(skipped).toEqual(["An image (“chart”) in a format Word export doesn't support"]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toContain("Heading1");
    expect(xml).toContain("w:numPr");
    const back = await importDocx(bytes);
    expect(back.html).toContain("<h1>Plan</h1>");
    expect(back.html).toContain('<a href="https://example.com">');
    expect(back.html).toContain("<ol><li>First</li><li>Second</li></ol>");
    expect(back.html).toMatch(/<table>.*Format.*PDF.*<\/table>/s);
    expect(back.html).toContain("<u>under</u>");
  });

  it("reads image sizes from headers", () => {
    const png = new Uint8Array(26);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    new DataView(png.buffer).setUint32(16, 640);
    new DataView(png.buffer).setUint32(20, 480);
    expect(imageSize(png)).toEqual({ type: "png", w: 640, h: 480 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("Word import", () => {
  it("converts content and lists what isn't kept", async () => {
    const doc = new Document({
      sections: [
        {
          headers: { default: { options: { children: [new Paragraph("Header text")] } } as never },
          children: [
            new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Section")] }),
            new Paragraph({ children: [new TextRun({ text: "Struck", strike: true })] }),
            new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph("cell")] })] })] }),
          ],
        },
      ],
    });
    const bytes = new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
    const r = await importDocx(bytes);
    expect(r.html).toContain("<h2>Section</h2>");
    expect(r.html).toContain("<s>Struck</s>");
    expect(r.html).toContain("<td><p>cell</p></td>");
    expect(r.notKept).toContain("Fonts and colours. Page size and margins are matched to the nearest standard size");
  });
});

describe("Word-style formatting and notes", () => {
  it("exports alignment, colour, size, font, highlight and notes as Word comments", async () => {
    const { exportDocx, hex, toPoints } = await import("./word");
    expect(hex("#abc")).toBe("AABBCC");
    expect(hex("rgb(192, 57, 43)")).toBe("C0392B");
    expect(toPoints("16px")).toBe(12);
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { textAlign: "center" }, content: [{ type: "text", text: "Centred red", marks: [{ type: "textStyle", attrs: { color: "#c0392b", fontSize: "24px", fontFamily: "Georgia" } }] }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Check ", marks: [{ type: "note", attrs: { text: "Is this right?" } }] },
            { type: "text", text: "this", marks: [{ type: "note", attrs: { text: "Is this right?" } }, { type: "bold" }] },
            { type: "text", text: " marked", marks: [{ type: "highlight", attrs: { color: "#fff59d" } }] },
          ],
        },
      ],
    };
    const { blob } = await exportDocx(doc, "t");
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(new Uint8Array(await blob.arrayBuffer()));
    const xml = await zip.file("word/document.xml")!.async("string");
    const comments = await zip.file("word/comments.xml")?.async("string");
    expect(xml).toContain('w:jc w:val="center"');
    expect(xml).toContain('w:color w:val="C0392B"');
    expect(xml).toContain('w:sz w:val="36"');
    expect(xml).toContain("Georgia");
    expect(xml).toContain('w:fill="FFF59D"');
    expect(xml.match(/commentRangeStart/g)?.length).toBe(1);
    expect(xml.match(/commentRangeEnd/g)?.length).toBe(1);
    expect(comments).toContain("Is this right?");
  });
});

describe("checklists", () => {
  const list = {
    type: "doc",
    content: [
      {
        type: "taskList",
        content: [
          { type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "Buy milk" }] }] },
          { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text: "Call Sam" }] }] },
        ],
      },
    ],
  };
  it("exports as GitHub task items, plain text and Word boxes", async () => {
    const md = exportMarkdown(list).text;
    expect(md).toContain("- [x] Buy milk");
    expect(md).toContain("- [ ] Call Sam");
    expect(docText(list)).toMatch(/^\[x\] Buy milk\n+\[ \] Call Sam/);
    const { blob } = await exportDocx(list, "Todo");
    const xml = await (await JSZip.loadAsync(new Uint8Array(await blob.arrayBuffer()))).file("word/document.xml")!.async("string");
    expect(xml).toContain("☒ ");
    expect(xml).toContain("Call Sam");
  });

  it("exports superscript, subscript, line spacing and page breaks to Word, and notes them for Markdown", async () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { lineHeight: "2" }, content: [{ type: "text", text: "E = mc" }, { type: "text", marks: [{ type: "superscript" }], text: "2" }] },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "H" }, { type: "text", marks: [{ type: "subscript" }], text: "2" }, { type: "text", text: "O" }] },
      ],
    };
    const { blob } = await exportDocx(doc, "Science");
    const xml = await (await JSZip.loadAsync(new Uint8Array(await blob.arrayBuffer()))).file("word/document.xml")!.async("string");
    expect(xml).toMatch(/<w:vertAlign w:val="superscript"\/>/);
    expect(xml).toMatch(/<w:vertAlign w:val="subscript"\/>/);
    expect(xml).toMatch(/<w:spacing w:line="480"\/>/);
    expect(xml).toContain('<w:br w:type="page"/>');
    const md = exportMarkdown(doc);
    expect(md.text).toContain("E = mc2");
    expect(md.skipped).toEqual(expect.arrayContaining(["Superscript and subscript", "Line spacing", "Page breaks"]));
  });
});
