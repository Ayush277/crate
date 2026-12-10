import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import { describePages, everyN, merge, parseRanges, PdfToolError, rebuild, split } from "./tools";

async function make(widths: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const w of widths) doc.addPage([w, 500]);
  return doc.save();
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth());

describe("PDF tools", () => {
  it("reorders, drops and turns pages without changing the source", async () => {
    const src = await make([100, 200, 300]);
    const copy = new Uint8Array(src);
    const out = await rebuild(src, [
      { from: 2, turn: 90 },
      { from: 0, turn: 0 },
    ]);
    expect(await widths(out)).toEqual([300, 100]);
    expect((await PDFDocument.load(out)).getPage(0).getRotation().angle).toBe(90);
    expect(src).toEqual(copy);
    await expect(rebuild(src, [])).rejects.toBeInstanceOf(PdfToolError);
    await expect(rebuild(src, [{ from: 5, turn: 0 }])).rejects.toThrow("no page 6");
  });

  it("splits and merges", async () => {
    const a = await make([100, 200, 300]);
    const parts = await split(a, [[0], [1, 2]]);
    expect(await Promise.all(parts.map(widths))).toEqual([[100], [200, 300]]);
    const m = await merge([
      { name: "a.pdf", bytes: parts[1]! },
      { name: "b.pdf", bytes: parts[0]! },
    ]);
    expect(await widths(m)).toEqual([200, 300, 100]);
    await expect(merge([{ name: "x.pdf", bytes: new TextEncoder().encode("nope") }, { name: "a.pdf", bytes: a }])).rejects.toThrow("“x.pdf” couldn't be read");
  });

  it("reads page ranges the way people write them", () => {
    expect(parseRanges("1-3, 5, 8-", 9)).toEqual({ groups: [[0, 1, 2], [4], [7, 8]] });
    expect(parseRanges("-2", 5)).toEqual({ groups: [[0, 1]] });
    expect(parseRanges("4-2", 5)).toMatchObject({ error: expect.stringContaining("backwards") });
    expect(parseRanges("7", 5)).toMatchObject({ error: expect.stringContaining("5 pages") });
    expect(parseRanges("a", 5)).toMatchObject({ error: expect.stringContaining("isn't a page") });
    expect(parseRanges(" ", 5)).toMatchObject({ error: expect.stringContaining("Enter pages") });
    expect(describePages([0, 1, 2, 4, 7, 8])).toBe("1-3, 5, 8-9");
    expect(everyN(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
  });
});
