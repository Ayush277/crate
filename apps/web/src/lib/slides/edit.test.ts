import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyTextEdits, readEditable } from "./edit";
import { readDeck } from "./outline";

const fixture = () => readFile(resolve("apps/web/e2e/fixtures", "deck.pptx"));

describe("PowerPoint text editing", () => {
  it("lists each slide's text boxes and speaker notes", async () => {
    const slides = await readEditable(await fixture());
    expect(slides).toHaveLength(6);
    const texts = slides[1]!.boxes.flatMap((b) => b.paras.map((p) => p.text));
    expect(texts).toContain("Revenue up 12%");
    expect(slides[1]!.notes.map((p) => p.text).join(" ")).toContain("Mention the renewals team.");
  });

  it("rewrites only the edited paragraphs and keeps the rest of the package", async () => {
    const bytes = await fixture();
    const slides = await readEditable(bytes);
    const revenue = slides[1]!.boxes.flatMap((b) => b.paras).find((p) => p.text === "Revenue up 12%")!;
    const note = slides[1]!.notes.find((p) => p.text.includes("renewals"))!;
    const title = slides[0]!.boxes[0]!.paras[0]!;
    const out = await applyTextEdits(bytes, { [revenue.key]: "Revenue up 15% & <rising>", [note.key]: "Thank the team.\nThen questions.", [title.key]: "Yearly review" });

    const deck = await readDeck(out);
    expect(deck.slides[0]!.title).toBe("Yearly review");
    expect(deck.slides[1]!.blocks[0]).toEqual({ kind: "para", text: "Revenue up 15% & <rising>", level: 0 });
    expect(deck.slides[1]!.blocks[1]).toEqual({ kind: "para", text: "Mostly from renewals", level: 1 });
    expect(deck.slides[1]!.notes).toBe("Thank the team.\nThen questions.");

    const before = await JSZip.loadAsync(bytes);
    const after = await JSZip.loadAsync(out);
    expect(Object.keys(after.files).sort()).toEqual(Object.keys(before.files).sort());
    expect(await after.file("ppt/slides/slide3.xml")!.async("string")).toBe(await before.file("ppt/slides/slide3.xml")!.async("string"));
    expect(await after.file("ppt/slides/slide2.xml")!.async("string")).toMatch(/^<\?xml version="1.0" encoding="UTF-8" standalone="yes"\?>/);
  });
});
