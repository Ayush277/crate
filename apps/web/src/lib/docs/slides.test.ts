import { describe, expect, it } from "vitest";
import { slideTitle, splitSlides } from "./slides";

const h = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("present a document", () => {
  it("splits on dividers", () => {
    const r = splitSlides({ type: "doc", content: [h(1, "Intro"), p("hi"), { type: "horizontalRule" }, h(2, "Next"), { type: "horizontalRule" }, { type: "horizontalRule" }, p("end")] });
    expect(r.by).toBe("dividers");
    expect(r.slides.map(slideTitle)).toEqual(["Intro", "Next", "end"]);
  });
  it("falls back to headings, and never returns nothing", () => {
    const r = splitSlides({ type: "doc", content: [h(1, "A"), p("x"), h(3, "minor"), h(2, "B")] });
    expect(r.by).toBe("headings");
    expect(r.slides).toHaveLength(2);
    expect(splitSlides({ type: "doc", content: [] }).slides).toHaveLength(1);
  });
});
