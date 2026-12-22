/** An OpenDocument text file (.odt) as the simple HTML Crate's documents are made from. */
import type { WordImport } from "@/lib/docs/word";
import { mmToTwips, pageFromWord, type PageSetup } from "@/lib/docs/page";
import { all, at, atNs, inches, kid, kids, levelOf, openOdf, type Look } from "./odf";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function readOdt(bytes: Uint8Array): WordImport {
  const odf = openOdf(bytes);
  const body = kid(all(odf.content, "body")[0], "text");
  const lost = new Map<string, number>();
  const missing = (what: string) => lost.set(what, (lost.get(what) ?? 0) + 1);
  const notes: { mark: string; html: string }[] = [];
  const base = odf.style("paragraph", "Standard").look;

  const wrap = (html: string, look: Look, from: Look): string => {
    if (!html) return "";
    const css: string[] = [];
    if (look.color && look.color !== from.color && look.color.toLowerCase() !== "#000000") css.push(`color:${look.color}`);
    if (look.size && look.size !== (from.size ?? 12)) css.push(`font-size:${look.size}pt`);
    if (look.font && look.font !== from.font) css.push(`font-family:${look.font.replace(/[;"<>]/g, "")}`);
    let out = css.length ? `<span style="${esc(css.join(";"))}">${html}</span>` : html;
    if (look.back) out = `<mark data-color="${look.back}" style="background-color:${look.back}">${out}</mark>`;
    if (look.raise) out = look.raise === "super" ? `<sup>${out}</sup>` : `<sub>${out}</sub>`;
    if (look.strike) out = `<s>${out}</s>`;
    if (look.underline) out = `<u>${out}</u>`;
    if (look.italic) out = `<em>${out}</em>`;
    if (look.bold && !from.bold) out = `<strong>${out}</strong>`;
    return out;
  };

  /** A line of text; pictures are set aside, because in a document they stand between paragraphs. */
  const inline = (el: Element, look: Look, from: Look, pictures: string[], linked = false): string => {
    let out = "";
    const letters = (t: string) => (out += wrap(esc(t), linked ? { ...look, underline: false, color: undefined } : look, from));
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) {
        letters((n.nodeValue ?? "").replace(/[\t\r\n ]+/g, " "));
        continue;
      }
      if (n.nodeType !== 1) continue;
      const c = n as Element;
      switch (c.localName) {
        case "s":
          letters("\u00a0".repeat(Math.max(0, Number(at(c, "c") ?? 1) - 1)) + " ");
          break;
        case "tab":
          letters("\u2003");
          break;
        case "line-break":
          out += "<br>";
          break;
        case "span": {
          const own = odf.style("text", at(c, "style-name")).look;
          out += inline(c, { ...look, ...own }, from, pictures, linked);
          break;
        }
        case "a": {
          const href = at(c, "href") ?? "";
          const text = inline(c, look, from, pictures, true);
          out += /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}">${text}</a>` : text;
          break;
        }
        case "note": {
          const mark = kid(c, "note-citation")?.textContent?.trim() || String(notes.length + 1);
          const inner = kids(kid(c, "note-body"), "p", "h").map((p) => inline(p, {}, {}, [])).join("<br>");
          notes.push({ mark, html: inner });
          out += `<sup>${esc(mark)}</sup>`;
          break;
        }
        case "annotation":
          missing("comments");
          break;
        case "frame":
        case "g":
        case "custom-shape":
        case "rect":
        case "ellipse":
        case "line":
        case "polygon":
        case "path":
          pictures.push(...drawn(c));
          break;
        case "ruby":
          out += inline(kid(c, "ruby-base") ?? c, look, from, pictures, linked);
          break;
        case "bookmark":
        case "bookmark-start":
        case "bookmark-end":
        case "annotation-end":
        case "soft-page-break":
        case "change":
        case "change-start":
        case "change-end":
        case "reference-mark-start":
        case "reference-mark-end":
          break;
        default:
          // Fields (page numbers, dates, cross-references) show the words they had when the file was saved.
          out += inline(c, look, from, pictures, linked);
      }
    }
    return out;
  };

  const drawn = (el: Element): string[] => {
    if (el.localName === "g") return kids(el).flatMap(drawn);
    if (el.localName !== "frame") {
      const inside = kids(el, "p", "h", "list").length ? blocks(kids(el, "p", "h", "list")) : "";
      missing("drawn shapes");
      return /[^\s<>]/.test(inside.replace(/<[^>]*>/g, "")) ? [inside] : [];
    }
    const box = kid(el, "text-box");
    if (box) return [blocks(kids(box))];
    const src = kids(el, "image").map((i) => odf.picture(at(i, "href"))).find(Boolean);
    if (src) {
      const w = inches(atNs(el, "svg", "width"));
      const label = kid(el, "title")?.textContent ?? kid(el, "desc")?.textContent ?? "";
      return [`<img src="${src}" alt="${esc(label)}"${w ? ` width="${Math.round(w * 96)}"` : ""}>`];
    }
    missing(kid(el, "object") ? "charts and formulas set in the text" : "pictures in a format browsers can't show");
    return [];
  };

  const paragraph = (p: Element): string => {
    const st = odf.style("paragraph", at(p, "style-name"));
    const level = p.localName === "h" ? Math.min(4, Math.max(1, Number(at(p, "outline-level") ?? 1) || 1)) : /^title$/i.test(st.names.at(-1) ?? "") || st.names.includes("Title") ? 1 : 0;
    const pictures: string[] = [];
    // A heading already looks like one, so only what differs from its own style is written out.
    const from = level ? st.look : base;
    const html = inline(p, st.look, from, pictures).replace(/^ +| +$/g, "");
    const align = { center: "center", end: "right", right: "right", justify: "justify" }[st.props.paragraph?.["text-align"] ?? ""];
    const tag = level ? `h${level}` : "p";
    const quote = !level && st.names.includes("Quotations");
    const before = st.props.paragraph?.["break-before"] === "page" || (st.master && p !== first) ? '<div data-page-break=""></div>' : "";
    const line = html || !pictures.length ? `<${tag}${align ? ` style="text-align:${align}"` : ""}>${html}</${tag}>` : "";
    return before + (quote ? `<blockquote>${line}</blockquote>` : line) + pictures.join("");
  };

  const list = (el: Element, level: number, inherited: string | null): string => {
    const name = at(el, "style-name") ?? inherited;
    const kind = levelOf(odf.listStyle(name), level) ?? { ordered: false, mark: "", start: 1 };
    const items = kids(el, "list-item", "list-header").map((li) => {
      const inner = kids(li)
        .map((c) => (c.localName === "list" ? list(c, level + 1, name) : blocks([c])))
        .join("");
      return `<li>${inner || "<p></p>"}</li>`;
    });
    if (!items.length) return "";
    const start = Number(at(kid(el, "list-item"), "start-value")) || kind.start;
    return kind.ordered ? `<ol${start > 1 ? ` start="${start}"` : ""}>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`;
  };

  const table = (el: Element): string => {
    const rows: string[] = [];
    const row = (r: Element, head: boolean) => {
      const cells = kids(r, "table-cell").flatMap((c) => {
        const span = (n: string, as: string) => (Number(at(c, n) ?? 1) > 1 ? ` ${as}="${Number(at(c, n))}"` : "");
        const html = `<${head ? "th" : "td"}${span("number-columns-spanned", "colspan")}${span("number-rows-spanned", "rowspan")}>${blocks(kids(c)) || "<p></p>"}</${head ? "th" : "td"}>`;
        return Array.from({ length: Math.min(50, Number(at(c, "number-columns-repeated") ?? 1) || 1) }, () => html);
      });
      if (cells.length || kids(r, "covered-table-cell").length) for (let i = 0; i < Math.min(100, Number(at(r, "number-rows-repeated") ?? 1) || 1); i++) rows.push(`<tr>${cells.join("")}</tr>`);
    };
    const walk = (x: Element, head: boolean) => {
      for (const c of kids(x)) {
        if (c.localName === "table-row") row(c, head);
        else if (c.localName === "table-header-rows") walk(c, true);
        else if (c.localName === "table-rows" || c.localName === "table-row-group") walk(c, head);
      }
    };
    walk(el, false);
    return rows.length ? `<table><tbody>${rows.join("")}</tbody></table>` : "";
  };

  const blocks = (els: Element[]): string => {
    const out: string[] = [];
    for (const el of els) {
      switch (el.localName) {
        case "p":
        case "h":
          out.push(paragraph(el));
          break;
        case "list":
          out.push(list(el, 1, null));
          break;
        case "table":
          out.push(table(el));
          break;
        case "section":
        case "index-body":
        case "index-title":
        case "numbered-paragraph":
          out.push(blocks(kids(el)));
          break;
        case "table-of-content":
        case "illustration-index":
        case "table-index":
        case "alphabetical-index":
        case "bibliography":
        case "user-index":
        case "object-index":
          out.push(blocks(kids(kid(el, "index-body"))));
          break;
        case "tracked-changes":
          if (all(el, "deletion").length) missing("deleted text kept by tracked changes");
          break;
        case "frame":
        case "g":
        case "custom-shape":
          out.push(...drawn(el));
          break;
        default:
      }
    }
    return out.join("");
  };

  const first = body ? (all(body, "p").concat(all(body, "h")).find((x) => x.compareDocumentPosition(all(body, "p")[0] ?? x) !== 2) ?? null) : null;
  let html = blocks(kids(body));
  if (notes.length) html += `<hr>${notes.map((n) => `<p><sup>${esc(n.mark)}</sup> ${n.html}</p>`).join("")}`;
  return { html, notKept: [...lost].map(([what, n]) => (n > 1 ? `${what} (${n})` : what)), warnings: [], page: pageOf(odf) };
}

function pageOf(odf: ReturnType<typeof openOdf>): PageSetup | null {
  const masters = all(odf.styles, "master-page");
  const master = masters.find((m) => at(m, "name") === "Standard") ?? masters[0];
  const layout = all(odf.styles, "page-layout").find((l) => at(l, "name") === at(master, "page-layout-name"));
  const p = kid(layout, "page-layout-properties");
  const [w, h] = [inches(at(p, "page-width")), inches(at(p, "page-height"))];
  if (!w || !h) return null;
  const words = (el: Element | null) =>
    all(el, "p")
      .map((x) => {
        const c = x.cloneNode(true) as Element;
        for (const n of [...all(c, "page-number"), ...all(c, "page-count")]) n.remove();
        return (c.textContent ?? "").replace(/\s+/g, " ").trim();
      })
      .filter(Boolean)
      .join(" · ");
  const [header, footer] = [kid(master, "header"), kid(master, "footer")];
  const margin = inches(at(p, "margin-left")) ?? inches(at(p, "margin")) ?? 1;
  // A line that was only "Page 1 of 3" is written by Crate's own page numbers.
  const only = (t: string) => (/^(page)?\s*(of|\/|-)?\s*$/i.test(t) ? "" : t);
  return pageFromWord(mmToTwips(w * 25.4), mmToTwips(h * 25.4), w > h, mmToTwips(margin * 25.4), only(words(header)), only(words(footer)), all(master ?? null, "page-number").length > 0);
}
