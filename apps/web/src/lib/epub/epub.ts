/**
 * An EPUB book as one long page of plain, safe HTML. Only the tags listed here survive: scripts, styles,
 * forms and anything that would fetch from the internet are left out.
 */
import { strFromU8, unzipSync } from "fflate";

export interface BookPart {
  /** Where the chapter starts, as an id on the page. */
  id: string;
  title: string;
  depth: number;
}
export interface Book {
  title: string;
  author: string;
  html: string;
  contents: BookPart[];
  /** Object URLs made for the pictures; let go of them when the book closes. */
  urls: string[];
  /** Each chapter's words, for search. */
  text: string[];
}

const KEEP = new Set("a abbr b blockquote br cite code dd del dfn dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li ol p pre q rp rt ruby s samp small span strong sub sup table tbody td tfoot th thead tr u ul var".split(" "));
const DROP = new Set("script style template iframe object embed form input button select textarea audio video canvas math link meta title head noscript".split(" "));
const BLOCK = new Set("blockquote dl figure h1 h2 h3 h4 h5 h6 hr ol p pre table ul".split(" "));
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Finds a file named relative to another file in the book. */
function resolve(from: string, href: string): string {
  const parts = from.split("/").slice(0, -1);
  let path = href.split("#")[0]!;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Used as written.
  }
  if (!path) return from;
  for (const p of path.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== "." && p !== "") parts.push(p);
  }
  return parts.join("/");
}

export function readEpub(bytes: Uint8Array, pictures = true): Book {
  let files: Record<string, Uint8Array>;
  try {
    let total = 0;
    files = unzipSync(bytes, {
      filter: (f) => {
        if (/\.(ttf|otf|woff2?|css|mp3|mp4|js)$/i.test(f.name)) return false;
        total += f.originalSize;
        if (total > 600 * 1024 * 1024) throw new Error("big");
        return true;
      },
    });
  } catch (e) {
    throw new Error(e instanceof Error && e.message === "big" ? "This book is too large to open here." : "This book is damaged and couldn't be opened.", { cause: e });
  }
  const xml = (path: string) => {
    const f = files[path];
    return f ? new DOMParser().parseFromString(strFromU8(f), "application/xml") : null;
  };
  const named = (root: Document | Element | null, name: string) => (root ? Array.from(root.getElementsByTagNameNS("*", name)) : []);
  const locks = named(xml("META-INF/encryption.xml"), "EncryptedData").filter((e) => !/obfuscation|adobe\.com\/pdf\/enc#RC/i.test(named(e, "EncryptionMethod")[0]?.getAttribute("Algorithm") ?? ""));
  if (locks.length) throw new Error("This book is copy-protected (DRM), so only the shop's own app can open it.");
  const opfPath = named(xml("META-INF/container.xml"), "rootfile")[0]?.getAttribute("full-path") ?? Object.keys(files).find((n) => n.endsWith(".opf"));
  const opf = opfPath ? xml(opfPath) : null;
  if (!opf || !opfPath) throw new Error("This book has no list of pages, so it couldn't be opened.");
  const items = new Map(named(opf, "item").map((i) => [i.getAttribute("id") ?? "", { path: resolve(opfPath, i.getAttribute("href") ?? ""), props: i.getAttribute("properties") ?? "", type: i.getAttribute("media-type") ?? "" }]));
  const spine = named(opf, "itemref").flatMap((r) => {
    const i = items.get(r.getAttribute("idref") ?? "");
    return i && files[i.path] ? [i.path] : [];
  });
  if (!spine.length) throw new Error("This book has no pages.");
  const anchor = (path: string, id = "") => `bk${spine.indexOf(path)}${id ? `-${id.replace(/[^\w-]/g, (c) => `_${c.charCodeAt(0)}`)}` : ""}`;

  const urls: string[] = [];
  const made = new Map<string, string>();
  const picture = (path: string): string | null => {
    const known = made.get(path);
    if (known) return known;
    const data = files[path];
    const type = MIME[path.split(".").pop()!.toLowerCase()];
    if (!pictures || !data || !type) return null;
    const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }));
    urls.push(url);
    made.set(path, url);
    return url;
  };

  const text: string[] = [];
  const sections = spine.map((path) => {
    const raw = strFromU8(files[path]!);
    let doc = new DOMParser().parseFromString(raw, "application/xhtml+xml");
    if (doc.getElementsByTagName("parsererror").length || !named(doc, "body").length) doc = new DOMParser().parseFromString(raw, "text/html");
    const clean = (n: Node): string => {
      if (n.nodeType === 3) return esc(n.nodeValue ?? "");
      if (n.nodeType !== 1) return "";
      const el = n as Element;
      const tag = el.localName.toLowerCase();
      if (DROP.has(tag)) return "";
      const id = el.getAttribute("id");
      const mark = id ? ` id="${anchor(path, id)}"` : "";
      if (tag === "img" || tag === "image") {
        const src = picture(resolve(path, el.getAttribute("src") ?? el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? ""));
        return src ? `<img src="${src}" alt="${esc(el.getAttribute("alt") ?? "")}" loading="lazy"${mark}>` : "";
      }
      if (tag === "br" || tag === "hr") return `<${tag}>`;
      const inner = Array.from(el.childNodes).map(clean).join("");
      if (tag === "a") {
        const href = el.getAttribute("href") ?? "";
        if (/^(https?:|mailto:)/i.test(href)) return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${mark}>${inner}</a>`;
        const to = href ? resolve(path, href) : "";
        return to && spine.includes(to) ? `<a href="#${anchor(to, href.split("#")[1])}"${mark}>${inner}</a>` : `<span${mark}>${inner}</span>`;
      }
      if (KEEP.has(tag)) {
        const span = ["colspan", "rowspan", "start"].flatMap((a) => (/^\d{1,3}$/.test(el.getAttribute(a) ?? "") ? [` ${a}="${el.getAttribute(a)}"`] : [])).join("");
        return `<${tag}${mark}${span}>${inner}</${tag}>`;
      }
      // Boxes that only hold paragraphs are opened up, so the page is one flat run of blocks.
      const boxed = Array.from(el.children).some((c) => BLOCK.has(c.localName) || !KEEP.has(c.localName));
      if (tag === "svg") return inner;
      if (["div", "section", "article", "main", "header", "footer", "aside", "nav", "body", "center"].includes(tag)) return `${id ? `<span${mark}></span>` : ""}${boxed || !inner.trim() ? inner : `<p>${inner}</p>`}`;
      return inner;
    };
    const body = named(doc, "body")[0] ?? doc.documentElement;
    text.push((body.textContent ?? "").replace(/[ \t\r]+/g, " ").replace(/\s*\n\s*/g, "\n").trim());
    // Loose words between blocks still get a paragraph of their own.
    const holder = new DOMParser().parseFromString(`<body>${clean(body)}</body>`, "text/html").body;
    for (const n of Array.from(holder.childNodes)) {
      if (n.nodeType === 3 ? !n.nodeValue!.trim() : false) n.remove();
      else if (n.nodeType === 3 || !BLOCK.has((n as Element).localName)) {
        const p = holder.ownerDocument.createElement("p");
        n.replaceWith(p);
        p.append(n);
      }
    }
    return `<div id="${anchor(path)}" class="crate-chapter"></div>${holder.innerHTML}`;
  });

  const contents: BookPart[] = [];
  const nav = [...items.values()].find((i) => i.props.split(" ").includes("nav"));
  const navDoc = nav ? xml(nav.path) : null;
  const list = named(navDoc, "nav").find((n) => /toc/.test(n.getAttribute("epub:type") ?? n.getAttributeNS("http://www.idpf.org/2007/ops", "type") ?? "toc"));
  const add = (from: string, href: string, title: string, depth: number) => {
    const to = resolve(from, href);
    if (title.trim() && spine.includes(to)) contents.push({ id: anchor(to, href.split("#")[1]), title: title.replace(/\s+/g, " ").trim(), depth });
  };
  const depthOf = (el: Element, tag: string) => {
    let n = -1;
    for (let p: Element | null = el; p; p = p.parentElement) if (p.localName === tag) n++;
    return Math.max(0, n);
  };
  if (list && nav) for (const a of named(list, "a")) add(nav.path, a.getAttribute("href") ?? "", a.textContent ?? "", depthOf(a, "ol"));
  else {
    const ncx = [...items.values()].find((i) => i.type === "application/x-dtbncx+xml");
    if (ncx) for (const p of named(xml(ncx.path), "navPoint")) add(ncx.path, Array.from(p.children).find((c) => c.localName === "content")?.getAttribute("src") ?? "", named(p, "text")[0]?.textContent ?? "", depthOf(p, "navPoint"));
  }
  if (!contents.length) spine.forEach((p, i) => contents.push({ id: anchor(p), title: `Part ${i + 1}`, depth: 0 }));
  return { title: named(opf, "title")[0]?.textContent?.trim() ?? "", author: named(opf, "creator").map((c) => c.textContent?.trim()).filter(Boolean).join(", "), html: sections.join(""), contents, urls, text };
}
