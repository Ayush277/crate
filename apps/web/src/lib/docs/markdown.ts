import { getSchema, type JSONContent } from "@tiptap/core";
import { DOMSerializer, Node } from "@tiptap/pm/model";
import TurndownService from "turndown";
import { strikethrough } from "turndown-plugin-gfm";
import { docExtensions } from "./schema";

/**
 * An element in a document with no browsing context: HTML parsed into it never loads images or runs
 * handlers, unlike an element of the live page, even one that is never attached.
 */
function inertBox(): HTMLDivElement {
  return document.implementation.createHTMLDocument("").createElement("div");
}

/** Renders a document to HTML with the editor's own schema (no editor instance needed). */
export function docHtml(content: JSONContent): string {
  const schema = getSchema(docExtensions());
  const node = Node.fromJSON(schema, content);
  const frag = DOMSerializer.fromSchema(schema).serializeFragment(node.content, { document: document.implementation.createHTMLDocument("") });
  const div = frag.ownerDocument!.createElement("div");
  div.append(frag);
  return div.innerHTML;
}

/** GitHub-flavoured Markdown. Underline has no Markdown form and becomes plain text; it's reported. */
export function exportMarkdown(content: JSONContent): { text: string; skipped: string[] } {
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
  td.use([strikethrough]);
  td.addRule("underline", { filter: ["u"], replacement: (c) => c });
  td.addRule("supsub", { filter: ["sup", "sub"], replacement: (c) => c });
  td.addRule("pageBreak", { filter: (node) => node.nodeName === "DIV" && (node as HTMLElement).hasAttribute("data-page-break"), replacement: () => "\n\n" });
  // GFM tables: the first row is the header; line breaks inside a cell become <br>, pipes are escaped.
  td.addRule("table", {
    filter: "table",
    replacement: (_c, node) => {
      const rows = [...(node as HTMLTableElement).querySelectorAll("tr")].map((tr) =>
        [...tr.querySelectorAll("th, td")].map((cell) =>
          td
            .turndown((cell as HTMLElement).innerHTML)
            .trim()
            .replace(/\n+/g, "<br>")
            .replace(/\|/g, "\\|"),
        ),
      );
      if (!rows.length) return "";
      const width = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
      return `\n\n${[line(rows[0]!), `| ${Array(width).fill("---").join(" | ")} |`, ...rows.slice(1).map(line)].join("\n")}\n\n`;
    },
  });
  // GitHub-style task items: "- [ ] todo" / "- [x] done".
  td.addRule("taskItem", {
    filter: (node) => node.nodeName === "LI" && (node as HTMLElement).getAttribute("data-type") === "taskItem",
    replacement: (c, node) => `- [${(node as HTMLElement).getAttribute("data-checked") === "true" ? "x" : " "}] ${c.trim().replace(/\n+/g, "\n  ")}\n`,
  });
  const html = docHtml(content);
  // List items hold paragraphs in the editor; unwrapping the first one gives tight "1. item" lists.
  const box = inertBox();
  box.innerHTML = html;
  for (const p of box.querySelectorAll("li > p:first-child")) p.replaceWith(...p.childNodes);
  const skipped: string[] = [];
  if (/<u>/.test(html)) skipped.push("Underlining (Markdown has no underline)");
  if (/<span[^>]*style="[^"]*(color|font)/.test(html) || /<mark/.test(html)) skipped.push("Fonts, sizes, colours and highlights");
  if (/text-align:\s*(center|right|justify)/.test(html)) skipped.push("Text alignment");
  if (/<su[pb]>/.test(html)) skipped.push("Superscript and subscript");
  if (/line-height:/.test(html)) skipped.push("Line spacing");
  if (/data-page-break/.test(html)) skipped.push("Page breaks");
  // Tables with merged cells or several paragraphs per cell can't be expressed in Markdown.
  if (/<(td|th)[^>]*(colspan|rowspan)="[2-9]/.test(html)) skipped.push("Merged table cells");
  return { text: td.turndown(box.innerHTML).trim() + "\n", skipped };
}
