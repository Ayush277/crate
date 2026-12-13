import { mergeAttributes, Node, type JSONContent } from "@tiptap/core";

/**
 * Interactive blocks: small HTML-and-JavaScript apps inside a document (a time-boxer, a
 * calculator, a tally…). Each runs in a sandboxed frame:
 *
 * - `sandbox="allow-scripts"` only: the frame has its own opaque origin, so it can't read Crate,
 *   the Library, cookies or storage, open windows, submit forms or move the page.
 * - Its own Content-Security-Policy blocks every network request, so nothing leaves the device.
 * - It talks to Crate only through `postMessage`, and Crate accepts just three messages: ready,
 *   size, and save (the block's own data, JSON up to 100 KB, kept in the document).
 * - Reading the document's tables needs the person's permission, asked for on the block.
 *   Tables are given as a read-only copy; a block can't change the rest of the document.
 */

export const MAX_CODE = 100_000;
export const MAX_DATA = 100_000;

export type AppAccess = "none" | "tables";

export interface AppBlockAttrs {
  name: string;
  code: string;
  data: unknown;
  access: AppAccess;
  granted: boolean;
}

/** The block's data if it is plain JSON within the size limit; otherwise null. */
export function checkData(value: unknown): { ok: true; value: unknown } | { ok: false; reason: string } {
  let text: string;
  try {
    text = JSON.stringify(value);
  } catch {
    return { ok: false, reason: "The block tried to save something that isn't plain data." };
  }
  if (text === undefined) return { ok: false, reason: "The block tried to save nothing." };
  if (text.length > MAX_DATA) return { ok: false, reason: `The block tried to save ${Math.round(text.length / 1000)} KB; the limit is ${MAX_DATA / 1000} KB.` };
  return { ok: true, value: JSON.parse(text) as unknown };
}

/** Tables in the document, as rows of text, for blocks that were allowed to read them. */
export function docTables(doc: JSONContent): string[][][] {
  const text = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(text).join(n.type === "paragraph" ? "" : " ")).trim();
  const out: string[][][] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "table") out.push((n.content ?? []).map((row) => (row.content ?? []).map(text)));
    else n.content?.forEach(walk);
  };
  walk(doc);
  return out.slice(0, 20).map((t) => t.slice(0, 1000));
}

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:";

/** JSON that is safe inside a <script> element. */
const scriptJson = (v: unknown) => JSON.stringify(v ?? null).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** The frame's whole page: the bridge script, base styles, then the block's own code. */
export function appDocument(a: { id: string; code: string; data: unknown; tables: string[][][] | null; dark: boolean }): string {
  const bridge = `(() => {
  const id = ${scriptJson(a.id)};
  const send = (type, payload) => parent.postMessage({ crate: id, type, payload }, "*");
  let data = ${scriptJson(a.data)};
  const listeners = [];
  window.crate = Object.freeze({
    get data() { return data; },
    save(value) { data = value; send("save", value); },
    tables: ${scriptJson(a.tables)},
    dark: ${a.dark},
    onData(fn) { listeners.push(fn); },
  });
  const size = () => send("size", Math.ceil(document.documentElement.scrollHeight));
  addEventListener("load", () => { size(); send("ready"); });
  new ResizeObserver(size).observe(document.documentElement);
  addEventListener("error", (e) => send("error", String(e.message || e)));
})();`;
  const ink = a.dark ? "#ECEAE6" : "#1F1E1C";
  const soft = a.dark ? "#2A2926" : "#F3F1EC";
  const line = a.dark ? "#3A3935" : "#DDD9D0";
  const accent = a.dark ? "#8FB3FF" : "#2F6FED";
  const base = `:root{color-scheme:${a.dark ? "dark" : "light"};--ink:${ink};--soft:${soft};--line:${line};--accent:${accent}}
*{box-sizing:border-box}html,body{margin:0;background:transparent;color:var(--ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
body{padding:12px}button,input,select,textarea{font:inherit;color:inherit}
button{border:1px solid var(--line);background:var(--soft);border-radius:6px;padding:4px 10px;cursor:pointer}
button:hover{border-color:var(--accent)}button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
input,select,textarea{border:1px solid var(--line);background:transparent;border-radius:6px;padding:4px 8px}
:focus-visible{outline:2px solid var(--accent);outline-offset:1px}table{border-collapse:collapse}td,th{border:1px solid var(--line);padding:3px 8px;text-align:left}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>${base}</style><script>${bridge}</script></head><body>${a.code}</body></html>`;
}

export interface AppStarter {
  id: string;
  name: string;
  description: string;
  access: AppAccess;
  code: string;
}

export const APP_STARTERS: AppStarter[] = [
  {
    id: "timebox",
    name: "Time-boxer",
    description: "List tasks with minutes, see the total and run a timer for each.",
    access: "none",
    code: `<div id="app"></div>
<script>
const app = document.getElementById("app");
let items = Array.isArray(crate.data) ? crate.data : [{ title: "Plan the day", minutes: 15 }, { title: "Deep work", minutes: 50 }];
let running = null, left = 0, tick = null;
const fmt = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
function save() { crate.save(items); }
function start(i) { clearInterval(tick); running = i; left = items[i].minutes * 60; tick = setInterval(() => { left--; if (left <= 0) { clearInterval(tick); running = null; } render(); }, 1000); render(); }
function render() {
  const total = items.reduce((a, b) => a + (Number(b.minutes) || 0), 0);
  app.innerHTML = "";
  const list = document.createElement("ol"); list.style.cssText = "margin:0 0 8px;padding-left:20px";
  items.forEach((it, i) => {
    const li = document.createElement("li"); li.style.margin = "4px 0";
    const t = document.createElement("input"); t.value = it.title; t.setAttribute("aria-label", "Task"); t.oninput = () => { it.title = t.value; save(); };
    const m = document.createElement("input"); m.type = "number"; m.min = "1"; m.value = it.minutes; m.style.width = "64px"; m.setAttribute("aria-label", "Minutes"); m.oninput = () => { it.minutes = Math.max(1, Number(m.value) || 1); save(); };
    const go = document.createElement("button"); go.textContent = running === i ? fmt(left) : "Start"; go.className = running === i ? "primary" : ""; go.onclick = () => running === i ? (clearInterval(tick), running = null, render()) : start(i);
    const up = document.createElement("button"); up.textContent = "↑"; up.setAttribute("aria-label", "Move up"); up.disabled = i === 0; up.onclick = () => { items.splice(i - 1, 0, items.splice(i, 1)[0]); save(); render(); };
    const del = document.createElement("button"); del.textContent = "×"; del.setAttribute("aria-label", "Remove"); del.onclick = () => { items.splice(i, 1); save(); render(); };
    li.append(t, " ", m, " min ", go, " ", up, " ", del); list.append(li);
  });
  const add = document.createElement("button"); add.textContent = "+ Add task"; add.onclick = () => { items.push({ title: "New task", minutes: 25 }); save(); render(); };
  const sum = document.createElement("p"); sum.style.margin = "8px 0 0"; sum.textContent = "Total: " + Math.floor(total / 60) + " h " + (total % 60) + " min";
  app.append(list, add, sum);
}
render();
</script>`,
  },
  {
    id: "split",
    name: "Bill splitter",
    description: "Split a bill with a tip between people.",
    access: "none",
    code: `<div style="display:grid;grid-template-columns:auto 1fr;gap:6px 10px;align-items:center;max-width:320px">
<label for="bill">Bill</label><input id="bill" type="number" min="0" step="0.01">
<label for="tip">Tip %</label><input id="tip" type="number" min="0" step="1">
<label for="people">People</label><input id="people" type="number" min="1" step="1">
</div>
<p id="out" aria-live="polite" style="font-size:18px;font-weight:600;margin:10px 0 0"></p>
<script>
const d = Object.assign({ bill: 1200, tip: 10, people: 3 }, crate.data || {});
const f = { bill: document.getElementById("bill"), tip: document.getElementById("tip"), people: document.getElementById("people") };
for (const k in f) { f[k].value = d[k]; f[k].oninput = () => { d[k] = Number(f[k].value) || 0; crate.save(d); show(); }; }
function show() { const total = d.bill * (1 + d.tip / 100); const each = total / Math.max(1, d.people); document.getElementById("out").textContent = "Total " + total.toFixed(2) + " · each " + each.toFixed(2); }
show();
</script>`,
  },
  {
    id: "tally",
    name: "Tally counter",
    description: "Named counters you tap up and down.",
    access: "none",
    code: `<div id="app"></div>
<script>
let items = Array.isArray(crate.data) ? crate.data : [{ name: "Glasses of water", n: 0 }];
function render() {
  const app = document.getElementById("app"); app.innerHTML = "";
  items.forEach((it, i) => {
    const row = document.createElement("div"); row.style.cssText = "display:flex;gap:6px;align-items:center;margin:4px 0";
    const name = document.createElement("input"); name.value = it.name; name.setAttribute("aria-label", "Counter name"); name.oninput = () => { it.name = name.value; crate.save(items); };
    const minus = document.createElement("button"); minus.textContent = "−"; minus.setAttribute("aria-label", "Decrease " + it.name); minus.onclick = () => { it.n--; crate.save(items); render(); };
    const n = document.createElement("strong"); n.textContent = it.n; n.style.minWidth = "2.5em"; n.style.textAlign = "center";
    const plus = document.createElement("button"); plus.textContent = "+"; plus.className = "primary"; plus.setAttribute("aria-label", "Increase " + it.name); plus.onclick = () => { it.n++; crate.save(items); render(); };
    row.append(name, minus, n, plus); app.append(row);
  });
  const add = document.createElement("button"); add.textContent = "+ Add counter"; add.onclick = () => { items.push({ name: "Counter", n: 0 }); crate.save(items); render(); };
  app.append(add);
}
render();
</script>`,
  },
  {
    id: "table-totals",
    name: "Table totals",
    description: "Totals and averages for the number columns of this document's tables. Asks to read them.",
    access: "tables",
    code: `<div id="app"></div>
<script>
const app = document.getElementById("app");
if (!crate.tables) app.textContent = "Allow this block to read the document's tables to see their totals.";
else if (!crate.tables.length) app.textContent = "This document has no tables yet.";
else crate.tables.forEach((t, ti) => {
  const head = t[0] || [], rows = t.slice(1);
  const h = document.createElement("p"); h.style.margin = "4px 0"; h.innerHTML = "<strong>Table " + (ti + 1) + "</strong> · " + rows.length + " rows";
  const tbl = document.createElement("table");
  head.forEach((name, c) => {
    const nums = rows.map((r) => Number(String(r[c] || "").replace(/[,\\s]/g, ""))).filter((x) => Number.isFinite(x) && String(x) !== "");
    if (!nums.length) return;
    const sum = nums.reduce((a, b) => a + b, 0);
    const tr = document.createElement("tr");
    tr.innerHTML = "<th></th><td>Total " + sum.toLocaleString() + "</td><td>Average " + (sum / nums.length).toLocaleString(undefined, { maximumFractionDigits: 2 }) + "</td>";
    tr.firstChild.textContent = name || "Column " + (c + 1);
    tbl.append(tr);
  });
  app.append(h, tbl.rows.length ? tbl : Object.assign(document.createElement("p"), { textContent: "No number columns." }));
});
</script>`,
  },
  {
    id: "blank",
    name: "Your own block",
    description: "Start from a short example and write your own HTML and JavaScript.",
    access: "none",
    code: `<!-- Your block's HTML and JavaScript. It runs in a sandbox with no network.
     crate.data        what this block saved last time (or null)
     crate.save(value) keep plain data (up to 100 KB) in the document
     crate.tables      the document's tables, if you allowed it (else null)
     crate.dark        true in dark mode -->
<button class="primary" id="b">Clicked 0 times</button>
<script>
let n = Number(crate.data) || 0;
const b = document.getElementById("b");
const show = () => (b.textContent = "Clicked " + n + " time" + (n === 1 ? "" : "s"));
b.onclick = () => { n++; crate.save(n); show(); };
show();
</script>`,
  },
];

/** The document node. The editor adds the live view; everywhere else (export, print) it is a short note. */
export const AppBlock = Node.create({
  name: "appBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      name: { default: "Interactive block", parseHTML: (el) => el.getAttribute("data-name") ?? "Interactive block", renderHTML: (a) => ({ "data-name": a.name }) },
      code: { default: "", parseHTML: (el) => el.getAttribute("data-code") ?? "", renderHTML: (a) => ({ "data-code": String(a.code ?? "").slice(0, MAX_CODE) }) },
      data: {
        default: null,
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute("data-state") ?? "null") as unknown;
          } catch {
            return null;
          }
        },
        renderHTML: (a) => ({ "data-state": JSON.stringify(a.data ?? null) }),
      },
      access: { default: "none", parseHTML: (el) => (el.getAttribute("data-access") === "tables" ? "tables" : "none"), renderHTML: (a) => ({ "data-access": a.access }) },
      // Permission is never copied with the block: a pasted block asks again.
      granted: { default: false, parseHTML: () => false, renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-type='app-block']" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "app-block" }), ["p", {}, `[Interactive block: ${node.attrs.name as string}]`]];
  },
});
