import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DeckError, outlineMarkdown, readDeck, resolvePart } from "./outline";

// Tests run from the repository root.
const fixture = (name: string) => readFile(resolve("apps/web/e2e/fixtures", name));

async function smartArtDeck(): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(await fixture("deck.pptx"));
  const slide = "ppt/slides/slide4.xml";
  const xml = (await zip.file(slide)!.async("string")).replace(
    "</p:spTree>",
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="90" name="Diagram"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="1" cy="1"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"><dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rIdDm" r:lo="rIdLo" r:qs="rIdQs" r:cs="rIdCs"/></a:graphicData></a:graphic></p:graphicFrame></p:spTree>`,
  );
  zip.file(slide, xml);
  const relsPath = "ppt/slides/_rels/slide4.xml.rels";
  zip.file(
    relsPath,
    (await zip.file(relsPath)!.async("string")).replace(
      "</Relationships>",
      `<Relationship Id="rIdDm" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData" Target="../diagrams/data1.xml"/></Relationships>`,
    ),
  );
  zip.file(
    "ppt/diagrams/data1.xml",
    `<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst><dgm:pt modelId="1"><dgm:t><a:bodyPr/><a:p><a:r><a:t>Plan</a:t></a:r></a:p></dgm:t></dgm:pt><dgm:pt modelId="2"><dgm:t><a:bodyPr/><a:p><a:r><a:t>Ship</a:t></a:r></a:p></dgm:t></dgm:pt></dgm:ptLst></dgm:dataModel>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

describe("PowerPoint outline", () => {
  it("reads slides in order with titles, levels, tables, notes and hidden flags", async () => {
    const deck = await readDeck(await fixture("deck.pptx"));
    expect(deck.width).toBe(960);
    expect(deck.height).toBe(720);
    expect(deck.slides.map((s) => s.title)).toEqual(["Quarterly review", "Highlights", "Numbers", "", "Chart", "Hidden slide"]);

    const [title, highlights, numbers, shapes, chart, hidden] = deck.slides;
    expect(title!.blocks).toEqual([{ kind: "para", text: "Finance team · December", level: 0 }]);
    expect(highlights!.blocks).toEqual([
      { kind: "para", text: "Revenue up 12%", level: 0 },
      { kind: "para", text: "Mostly from renewals", level: 1 },
      { kind: "para", text: "Costs flat", level: 0 },
      { kind: "para", text: "<script>alert(1)</script> & stuff", level: 0 },
    ]);
    expect(highlights!.notes).toBe("Mention the renewals team.");
    expect(numbers!.blocks).toEqual([{ kind: "table", rows: [["Region", "Q3", "Q4"], ["North", "10", "12"], ["South", "8", "9"]] }]);
    expect(shapes!.blocks.map((b) => b.kind === "para" && b.text)).toEqual(["Blue box", "In group", "Big red bold"]);
    expect(shapes!.pictures).toBe(1);
    expect(chart!.charts).toBe(1);
    expect(hidden!.hidden).toBe(true);
    expect(deck.slides.filter((s) => s.hidden)).toHaveLength(1);
  });

  it("includes SmartArt text from its data part", async () => {
    const deck = await readDeck(await smartArtDeck());
    const s = deck.slides[3]!;
    expect(s.smartArt).toBe(1);
    expect(s.blocks.slice(-2)).toEqual([
      { kind: "para", text: "Plan", level: 0 },
      { kind: "para", text: "Ship", level: 0 },
    ]);
  });

  it("explains damaged files and archives that aren't decks", async () => {
    const bytes = await fixture("deck.pptx");
    await expect(readDeck(bytes.subarray(0, 20_000))).rejects.toMatchObject({ name: "DeckError", title: "This presentation couldn't be read" });
    const zip = new JSZip();
    zip.file("hello.txt", "hi");
    const notDeck = await zip.generateAsync({ type: "uint8array" });
    await expect(readDeck(notDeck)).rejects.toBeInstanceOf(DeckError);
    await expect(readDeck(notDeck)).rejects.toMatchObject({ title: "This file has no slides" });
  });

  it("resolves relationship targets", () => {
    expect(resolvePart("ppt/slides/slide1.xml", "../notesSlides/notesSlide1.xml")).toBe("ppt/notesSlides/notesSlide1.xml");
    expect(resolvePart("ppt/presentation.xml", "slides/slide2.xml")).toBe("ppt/slides/slide2.xml");
    expect(resolvePart("ppt/slides/slide1.xml", "/ppt/media/a.png")).toBe("ppt/media/a.png");
  });

  it("writes a Markdown outline", async () => {
    const md = outlineMarkdown(await readDeck(await fixture("deck.pptx")), "deck.pptx");
    expect(md).toContain("## 2. Highlights\n\n- Revenue up 12%\n  - Mostly from renewals\n");
    expect(md).toContain("> Mention the renewals team.");
    expect(md).toContain("| Region | Q3 | Q4 |\n| --- | --- | --- |\n| North | 10 | 12 |");
    expect(md).toContain("## 6. Hidden slide (hidden)");
    expect(md).toContain("## 4. Untitled slide");
  });
});
