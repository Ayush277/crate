import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { readDeck } from "@/lib/slides/outline";
import { docToPptx } from "./to-pptx";

const h = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("document to PowerPoint", () => {
  it("makes one slide per section, with titles, bullets and tables Crate can read back", async () => {
    const doc = {
      type: "doc",
      content: [
        h(1, "Quarterly update"),
        p("Revenue is up."),
        { type: "horizontalRule" },
        h(2, "Highlights"),
        { type: "bulletList", content: [{ type: "listItem", content: [p("New customers")] }, { type: "listItem", content: [p("Faster support")] }] },
        { type: "horizontalRule" },
        h(2, "Numbers"),
        { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [p("Month")] }, { type: "tableHeader", content: [p("Sales")] }] }, { type: "tableRow", content: [{ type: "tableCell", content: [p("Jan")] }, { type: "tableCell", content: [p("120")] }] }] },
      ],
    };
    const r = await docToPptx(doc, "Update");
    expect(r.slides).toBe(3);
    const bytes = new Uint8Array(await r.blob.arrayBuffer());
    expect(Object.keys((await JSZip.loadAsync(bytes)).files)).toContain("ppt/slides/slide3.xml");
    const deck = await readDeck(bytes);
    expect(deck.slides.map((s) => s.title)).toEqual(["Quarterly update", "Highlights", "Numbers"]);
    expect(deck.slides[1]!.blocks.some((b) => b.kind === "para" && b.text.includes("Faster support"))).toBe(true);
    expect(deck.slides[2]!.blocks.some((b) => b.kind === "table")).toBe(true);
  });
});
