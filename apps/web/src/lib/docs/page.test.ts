import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE, pageCss, pageDims, pageFromWord, readPage } from "./page";
import { exportDocx, importDocx } from "./word";

describe("page setup", () => {
  it("reads stored setups safely and applies orientation", () => {
    expect(readPage(null)).toBeNull();
    expect(readPage({ size: "nope", margin: "wide" })).toMatchObject({ size: "a4", margin: "wide" });
    expect(pageDims({ ...DEFAULT_PAGE, orientation: "landscape" })).toEqual({ w: 297, h: 210, m: 25.4 });
  });

  it("prints with the page size, margins, header, footer and page numbers", () => {
    const css = pageCss({ ...DEFAULT_PAGE, size: "letter", header: 'Q4 "draft"', numbers: true });
    expect(css).toContain("size:215.9mm 279.4mm");
    expect(css).toContain('@top-center{content:"Q4 \\"draft\\""');
    expect(css).toContain("counter(pages)");
    expect(pageCss(null)).toBe("");
  });

  it("maps Word sizes to the nearest preset", () => {
    expect(pageFromWord(12240, 15840, false, 1440)).toMatchObject({ size: "letter", margin: "normal", orientation: "portrait" });
    expect(pageFromWord(16838, 11906, true, 720)).toMatchObject({ size: "a4", margin: "narrow", orientation: "landscape" });
  });

  it("survives a round trip through Word", async () => {
    const page = { size: "letter" as const, orientation: "landscape" as const, margin: "wide" as const, header: "Acme report", footer: "Confidential", numbers: true };
    const { blob } = await exportDocx({ type: "doc", attrs: { page }, content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] }, "t");
    const back = await importDocx(new Uint8Array(await blob.arrayBuffer()));
    expect(back.page).toEqual(page);
  });
});
