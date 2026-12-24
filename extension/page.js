/**
 * Runs inside the page being saved, so it can use nothing from outside itself. Turns the page, or
 * the part of it that's selected, into Markdown: its words, headings, lists, tables and links.
 */
export function readPage(selected) {
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "NAV", "FOOTER", "ASIDE", "FORM", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "IFRAME", "OBJECT", "SVG", "CANVAS", "VIDEO", "AUDIO", "DIALOG", "LINK", "META"]);
  const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FIGURE", "FIGCAPTION", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "TABLE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "DL", "DT", "DD", "ADDRESS", "DETAILS", "SUMMARY"]);
  const MOST = 1_500_000;
  let size = 0;

  const seen = (el) => {
    if (SKIP.has(el.tagName.toUpperCase()) || el.hidden || el.getAttribute("aria-hidden") === "true") return false;
    // A copied selection isn't on the page, so it has no style of its own to ask for.
    if (!el.isConnected) return true;
    const s = getComputedStyle(el);
    return s.display !== "none" && s.visibility !== "hidden";
  };
  const escape = (s) => s.replace(/[\\`*_[\]<>]/g, "\\$&");
  const tidy = (s) => s.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").trim();

  /** Words in a line, with links and emphasis. */
  const inline = (node) => {
    if (size > MOST) return "";
    if (node.nodeType === Node.TEXT_NODE) {
      const t = escape(node.data.replace(/\s+/g, " "));
      size += t.length;
      return t;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || !seen(node)) return "";
    const tag = node.tagName;
    if (tag === "BR") return "\n";
    if (tag === "IMG") return "";
    if (tag === "CODE" || tag === "KBD") {
      const t = node.textContent.replace(/\s+/g, " ").trim();
      return t ? (t.includes("`") ? `\`\` ${t} \`\`` : `\`${t}\``) : "";
    }
    const inner = [...node.childNodes].map(inline).join("");
    const words = inner.trim();
    if (!words) return inner;
    const around = (mark) => `${/^\s/.test(inner) ? " " : ""}${mark}${words}${mark}${/\s$/.test(inner) ? " " : ""}`;
    if (tag === "A" && /^https?:/.test(node.href)) return `${/^\s/.test(inner) ? " " : ""}[${words.replace(/\n+/g, " ")}](<${node.href.replace(/[<>\s]/g, encodeURIComponent)}>)${/\s$/.test(inner) ? " " : ""}`;
    if ((tag === "STRONG" || tag === "B") && !words.includes("\n")) return around("**");
    if ((tag === "EM" || tag === "I") && !words.includes("\n")) return around("*");
    return inner;
  };

  const table = (el) => {
    const rows = [...el.rows].filter(seen).map((r) => [...r.cells].map((c) => tidy(inline(c)).replace(/\n+/g, " ").replace(/\|/g, "\\|")));
    const wide = Math.max(0, ...rows.map((r) => r.length));
    // One column, or cells full of other blocks, is a table used for layout.
    if (wide < 2 || el.querySelector("table, ul, ol, h1, h2, h3")) return null;
    const line = (r) => `| ${Array.from({ length: wide }, (_, i) => r[i] ?? "").join(" | ")} |`;
    return [line(rows[0]), line(Array(wide).fill("---")), ...rows.slice(1).map(line)].join("\n");
  };

  const list = (el) => {
    let n = Number(el.getAttribute("start")) || 1;
    return [...el.children]
      .filter((li) => li.tagName === "LI" && seen(li))
      .map((li) => {
        const mark = el.tagName === "OL" ? `${n++}. ` : "- ";
        const body = blocks(li).join("\n");
        return body ? mark + body.replace(/\n/g, `\n${" ".repeat(mark.length)}`) : "";
      })
      .filter(Boolean)
      .join("\n");
  };

  /** The blocks in an element, each a piece of Markdown of its own. */
  const blocks = (el) => {
    const out = [];
    let line = "";
    const flush = () => {
      const t = tidy(line);
      if (t) out.push(t);
      line = "";
    };
    for (const node of el.childNodes) {
      const isBlock = node.nodeType === Node.ELEMENT_NODE && (BLOCK.has(node.tagName) || !!node.querySelector?.("p, div, ul, ol, table, pre, h1, h2, h3, h4"));
      if (!isBlock) {
        line += inline(node);
        continue;
      }
      flush();
      if (!seen(node) || size > MOST) continue;
      const tag = node.tagName;
      if (/^H[1-6]$/.test(tag)) {
        const t = tidy(inline(node)).replace(/\n+/g, " ");
        if (t) out.push(`${"#".repeat(Number(tag[1]))} ${t}`);
      } else if (tag === "UL" || tag === "OL") out.push(list(node));
      else if (tag === "PRE") {
        const code = node.textContent.replace(/\n+$/, "");
        size += code.length;
        const fence = code.includes("```") ? "````" : "```";
        if (code.trim()) out.push(`${fence}\n${code}\n${fence}`);
      } else if (tag === "BLOCKQUOTE") out.push(blocks(node).join("\n\n").replace(/^/gm, "> "));
      else if (tag === "HR") out.push("---");
      else if (tag === "TABLE") {
        const t = table(node);
        if (t) out.push(t);
        else for (const cell of node.querySelectorAll(":scope > * > tr > td, :scope > * > tr > th")) out.push(...blocks(cell));
      } else out.push(...blocks(node));
    }
    flush();
    return out.filter((b) => b.trim());
  };

  let root;
  if (selected) {
    const s = getSelection();
    if (!s?.rangeCount || s.isCollapsed) return { error: "Nothing is selected on this page." };
    root = document.createElement("div");
    for (let i = 0; i < s.rangeCount; i++) root.append(s.getRangeAt(i).cloneContents());
  } else {
    const words = (el) => el.innerText?.trim().length ?? 0;
    const whole = words(document.body);
    // The article, when there's one that holds a good part of the words; or else the main part; or else everything.
    const best = [...document.querySelectorAll("article")].sort((a, b) => words(b) - words(a))[0];
    const main = document.querySelector("main, [role=main]");
    root = best && words(best) > Math.max(400, whole * 0.3) ? best : main && words(main) > 200 ? main : document.body;
  }
  const text = blocks(root).join("\n\n");
  if (text.replace(/\W/g, "").length < 2) return { error: selected ? "The selection has no words to save." : "This page has no words to save. A picture of it may work." };
  const heading = document.querySelector("h1")?.innerText.trim();
  const title = (document.title.trim() || heading || location.hostname).replace(/\s+/g, " ").slice(0, 150);
  return { title, url: location.href, text };
}

/** Also runs in the page: a picture that only exists there. */
export async function readBlob(url) {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
