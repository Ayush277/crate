import type { JSONContent } from "@tiptap/core";

/**
 * Splits a document into slides for presenting, without changing it. A divider (---) starts a
 * new slide. A document with no dividers is split before each top-level heading (Heading 1
 * or 2), so most documents present well with no extra formatting.
 */
export function splitSlides(doc: JSONContent): { slides: JSONContent[]; by: "dividers" | "headings" | "single" } {
  const blocks = (doc.content ?? []).filter((b) => !(b.type === "paragraph" && !b.content?.length));
  const hasRule = blocks.some((b) => b.type === "horizontalRule");
  const groups: JSONContent[][] = [[]];
  if (hasRule) {
    for (const b of blocks) {
      if (b.type === "horizontalRule") groups.push([]);
      else if (b.type !== "pageBreak") groups[groups.length - 1]!.push(b);
    }
  } else {
    for (const b of blocks) {
      const level = b.type === "heading" ? Number(b.attrs?.level ?? 1) : 0;
      if ((level === 1 || level === 2) && groups[groups.length - 1]!.length) groups.push([]);
      if (b.type !== "pageBreak") groups[groups.length - 1]!.push(b);
    }
  }
  const slides = groups.filter((g) => g.length).map((content) => ({ type: "doc", content }));
  const by = hasRule ? "dividers" : slides.length > 1 ? "headings" : "single";
  return { slides: slides.length ? slides : [{ type: "doc", content: [{ type: "paragraph" }] }], by };
}

/** The slide's title for the overview: its first heading, or the start of its text. */
export function slideTitle(slide: JSONContent): string {
  const text = (n: JSONContent): string => (n.text ?? "") + (n.content ?? []).map(text).join(n.type === "paragraph" || n.type === "heading" ? "" : " ");
  const heading = slide.content?.find((b) => b.type === "heading");
  const t = text(heading ?? slide.content?.[0] ?? {}).trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || "Untitled slide";
}
