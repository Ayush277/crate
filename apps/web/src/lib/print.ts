/**
 * Print, or save as PDF: the browser's print dialog lists "Save as PDF" as a printer, so this costs
 * nothing and needs no PDF engine. The page is built in a hidden frame from HTML Crate made itself
 * (editor output, rendered Markdown, an escaped table), never from a file's raw HTML.
 */

const CSS =
  "body{font:12pt/1.5 Georgia,'Times New Roman',serif;color:#111;margin:0}main{max-width:none}h1{font-size:22pt}h2{font-size:17pt}h3{font-size:14pt}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;vertical-align:top}blockquote{border-left:3px solid #bbb;margin-left:0;padding-left:12px;color:#444}pre{background:#f3f1ec;padding:8px;white-space:pre-wrap;font:10pt/1.45 ui-monospace,Menlo,monospace}code{font-family:ui-monospace,Menlo,monospace}ul[data-type=taskList],ul.contains-task-list{list-style:none;padding-left:4px}ul[data-type=taskList] li{display:flex;gap:6px}ul[data-type=taskList] p{margin:0}.crate-note{background:#fff3c4}.crate-page-break{break-after:page;height:0;overflow:hidden}@page{margin:2cm}";

const SHEET_CSS = "body{font:9pt/1.35 system-ui,-apple-system,Segoe UI,sans-serif}table{width:auto}td,th{border:1px solid #bbb;padding:2px 6px;white-space:nowrap}th{background:#eee;text-align:left}td.n{text-align:right}h1{font-size:13pt;margin:0 0 8px}@page{margin:1.2cm;size:landscape}";

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function printHtml(html: string, title: string, kind: "doc" | "sheet" = "doc", pageRules = ""): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write("<!doctype html><html><head><meta charset=utf-8><title></title></head><body></body></html>");
  doc.close();
  // The title becomes the PDF's suggested file name.
  doc.title = title.replace(/\.[^.]+$/, "");
  const style = doc.createElement("style");
  // Later @page rules win, so a document's own page setup replaces the default margin.
  style.textContent = (kind === "sheet" ? CSS + SHEET_CSS : CSS) + pageRules;
  doc.head.appendChild(style);
  const main = doc.createElement("main");
  main.innerHTML = html;
  // Nothing in the frame runs or fetches: scripts can't come from these sources, and links open nowhere.
  main.querySelectorAll("script,iframe,object,embed").forEach((n) => n.remove());
  doc.body.appendChild(main);
  const done = () => setTimeout(() => frame.remove(), 1000);
  frame.contentWindow!.addEventListener("afterprint", done);
  setTimeout(() => {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
  }, 50);
}

export function printText(text: string, title: string): void {
  printHtml(`<pre>${escapeHtml(text)}</pre>`, title);
}

/** Markdown rendered the way the preview shows it (GitHub tables and task lists, raw HTML skipped). */
export async function printMarkdown(text: string, title: string): Promise<void> {
  const [{ createElement }, { renderToStaticMarkup }, { default: ReactMarkdown }, { default: remarkGfm }] = await Promise.all([import("react"), import("react-dom/server"), import("react-markdown"), import("remark-gfm")]);
  printHtml(renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], skipHtml: true }, text)), title);
}

/** One sheet as a table of the values shown in the cells. */
export function sheetTableHtml(name: string, rows: (string | number | boolean | null)[][], maxRows = 5000): string {
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const body = rows
    .slice(0, maxRows)
    .map((r) => `<tr>${Array.from({ length: width }, (_, i) => r[i]).map((v) => `<td${typeof v === "number" ? ' class="n"' : ""}>${v == null ? "" : escapeHtml(String(v))}</td>`).join("")}</tr>`)
    .join("");
  const more = rows.length > maxRows ? `<p>Only the first ${maxRows.toLocaleString()} of ${rows.length.toLocaleString()} rows are printed.</p>` : "";
  return `<h1>${escapeHtml(name)}</h1><table>${body}</table>${more}`;
}
