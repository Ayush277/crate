import type { JSONContent } from "@tiptap/core";

/**
 * Plain text → a Crate document (the "notebook" copy of a .txt file). Blank lines separate
 * paragraphs; single line breaks inside a paragraph are kept. Lines that look like simple
 * Markdown-style headings, bullets and checkboxes become real headings, lists and checklists.
 */
export function textToDoc(text: string): JSONContent {
  const blocks: JSONContent[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let para: string[] = [];
  let list: { type: "bulletList" | "orderedList" | "taskList"; items: JSONContent[] } | null = null;

  const inline = (s: string): JSONContent[] => (s ? [{ type: "text", text: s }] : []);
  const flushPara = () => {
    if (!para.length) return;
    const content: JSONContent[] = [];
    para.forEach((l, i) => {
      if (i) content.push({ type: "hardBreak" });
      content.push(...inline(l));
    });
    blocks.push({ type: "paragraph", ...(content.length ? { content } : {}) });
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    blocks.push({ type: list.type, content: list.items });
    list = null;
  };
  const addItem = (type: "bulletList" | "orderedList" | "taskList", body: string, checked?: boolean) => {
    flushPara();
    if (list?.type !== type) flushList();
    list ??= { type, items: [] };
    const p: JSONContent = { type: "paragraph", ...(body ? { content: inline(body) } : {}) };
    list.items.push(type === "taskList" ? { type: "taskItem", attrs: { checked: !!checked }, content: [p] } : { type: "listItem", content: [p] });
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      flushPara();
      flushList();
    } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flushPara();
      flushList();
      blocks.push({ type: "heading", attrs: { level: m[1]!.length }, content: inline(m[2]!) });
    } else if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s*(.*)$/))) {
      addItem("taskList", m[2]!, m[1] !== " ");
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      addItem("bulletList", m[1]!);
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      addItem("orderedList", m[1]!);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return { type: "doc", content: blocks.length ? blocks : [{ type: "paragraph" }] };
}
