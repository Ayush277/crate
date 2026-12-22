import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readDeck } from "./outline";
import { applyPatch, DeckStudio, THEMES } from "./studio";

const fixture = () => readFile(resolve("apps/web/e2e/fixtures", "deck.pptx"));

describe("PowerPoint slide editor", () => {
  it("moves and retypes a box, leaving other parts byte for byte", async () => {
    const bytes = await fixture();
    const deck = await DeckStudio.open(bytes);
    const slide = (await deck.slides())[1]!.part;
    await deck.setBoxes(slide, { "3": { x: 50, y: 200, w: 500, h: 300, rot: 15 } });
    await deck.setText(slide, "3", "Revenue up 12%\nMostly from renewals\nNew line\nCosts flat");
    const box = (await deck.objects(slide)).find((o) => o.id === "3")!;
    expect(box).toMatchObject({ x: 50, y: 200, w: 500, h: 300, rot: 15 });
    const out = await deck.save();
    expect((await readDeck(out)).slides[1]!.blocks[1]).toEqual({ kind: "para", text: "Mostly from renewals", level: 1 });
    const [a, b] = await Promise.all([JSZip.loadAsync(bytes), JSZip.loadAsync(out)]);
    for (const name of Object.keys(a.files).filter((n) => n !== slide)) expect(await b.file(name)?.async("base64"), name).toBe(await a.file(name)?.async("base64"));
  });

  it("adds slides and objects, undoes them, and saves from its list of changes", async () => {
    const bytes = await fixture();
    const deck = await DeckStudio.open(bytes);
    const at = await deck.addSlide(0, (await deck.layouts())[1]!.part);
    const slide = (await deck.slides())[at]!.part;
    await deck.setText(slide, "2", "Brand new");
    await deck.setNotes(slide, "Say hello");
    const id = await deck.addShape(slide, "ellipse", { x: 10, y: 10, w: 50, h: 50 });
    await deck.style(slide, [id], { fill: "#ff0000" });
    expect((await deck.objects(slide)).find((o) => o.id === id)?.fill).toBe("#FF0000");
    deck.undo();
    deck.undo();
    expect((await deck.objects(slide)).some((o) => o.id === id)).toBe(false);
    await deck.setTheme(THEMES[1]!);
    const read = await readDeck(await applyPatch(bytes, deck.changes));
    expect(read.slides).toHaveLength(7);
    expect(read.slides[1]).toMatchObject({ title: "Brand new", notes: "Say hello" });
  });
});
