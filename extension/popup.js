import { FILE_URL, sitesOf } from "./names.js";
import { count } from "./store.js";

const $ = (id) => document.getElementById(id);
const EVERY = { origins: ["https://*/*", "http://*/*"] };
const ask = (m) => chrome.runtime.sendMessage(m);

const say = (text, bad = false) => {
  $("say").textContent = text;
  $("say").classList.toggle("bad", bad);
};
const buttons = () => document.querySelectorAll("button");
async function doing(text, work) {
  say(text);
  buttons().forEach((b) => (b.disabled = true));
  const r = await work().catch((e) => ({ ok: false, problem: e.message }));
  buttons().forEach((b) => (b.disabled = false));
  if (r?.ok && r.name) say(`Saved to Crate: ${r.name}`);
  else if (r?.problem) {
    say(r.problem, true);
    // It has been read here, so the button needn't keep saying it.
    void ask({ type: "seen" });
  } else say("");
}
/** Leave is asked for first, within the click. What's wanted is noted, in case the question closes this window. */
function saveFile(wanted) {
  void chrome.storage.session.set({ wanted: { ...wanted, at: Date.now() } });
  const origins = sitesOf(wanted.url);
  const leave = origins.length ? chrome.permissions.request({ origins }) : Promise.resolve(true);
  void doing("Fetching it…", async () => {
    if (await leave) return ask({ type: "file" });
    await chrome.storage.session.remove("wanted");
    return { ok: false, problem: "Crate needs your leave to fetch files from that site." };
  });
}

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const url = tab?.url ?? "";
const web = /^https?:/.test(url);
const { problem } = await chrome.storage.session.get("problem");
$("page").textContent = tab?.title || url;

if (!web) {
  for (const id of ["note", "later", "picture"]) $(id).disabled = true;
  say("Open a web page to save it.");
} else {
  // The kind of thing in the tab, and whether any of it is selected.
  const look = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => ({ type: document.contentType, some: !getSelection()?.isCollapsed }) }).catch(() => []);
  const { type, some = false } = look[0]?.result ?? {};
  // The browser's own PDF viewer can't be looked into, so a tab that won't answer may well be a file.
  $("file").hidden = type ? /html/.test(type) || (!FILE_URL.test(new URL(url).pathname) && !/^(application\/pdf|image\/|audio\/|video\/)/.test(type)) : false;
  $("selection").hidden = !some;
}
if (problem) {
  say(problem, true);
  void ask({ type: "seen" });
}

$("file").onclick = () => saveFile({ url, tabId: tab.id });
$("note").onclick = () => void doing("Reading the page…", () => ask({ type: "page", tabId: tab.id, selected: false }));
$("selection").onclick = () => void doing("Saving…", () => ask({ type: "page", tabId: tab.id, selected: true }));
// The link goes after the # of Crate's address, so the browser never sends it to a server.
$("later").onclick = async () => {
  const to = new URLSearchParams({ later: url, title: tab.title ?? "" });
  await chrome.tabs.create({ url: `https://cratefiles.vercel.app/app/#${to}` });
  window.close();
};
$("picture").onclick = () => void doing("Taking it…", () => ask({ type: "picture", tabId: tab.id }));

/* ---------- waiting for Crate ---------- */

const n = await count().catch(() => 0);
$("waiting").hidden = !n;
$("many").textContent = `${n} ${n === 1 ? "file is" : "files are"} waiting for Crate`;
for (const [id, type] of [["send", "deliver"], ["discard", "discard"]])
  $(id).onclick = () => {
    $("waiting").hidden = true;
    void ask({ type });
  };

/* ---------- recent downloads ---------- */

async function showDownloads() {
  const found = (await chrome.downloads.search({ orderBy: ["-startTime"], state: "complete", limit: 30 })).filter((d) => /^https?:/.test(d.finalUrl || d.url)).slice(0, 8);
  $("downloads").replaceChildren(
    ...(found.length ? found : [null]).map((d) => {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = d ? d.filename.split(/[\\/]/).at(-1) : "Nothing that can be fetched again.";
      li.append(name);
      if (d) {
        name.title = name.textContent;
        const b = document.createElement("button");
        b.textContent = "Save";
        b.setAttribute("aria-label", `Save ${name.textContent} to Crate`);
        b.onclick = () => saveFile({ url: d.finalUrl || d.url, tabId: tab?.id, name: name.textContent });
        li.append(b);
      }
      return li;
    }),
  );
  $("downloads").hidden = false;
  $("recent").setAttribute("aria-expanded", "true");
}
$("recent").onclick = async () => {
  if (!$("downloads").hidden) {
    $("downloads").hidden = true;
    return $("recent").setAttribute("aria-expanded", "false");
  }
  if (await chrome.permissions.request({ permissions: ["downloads"] })) await showDownloads();
};

/* ---------- any site ---------- */

$("any").checked = await chrome.permissions.contains(EVERY);
$("any").onchange = async (e) => {
  const on = e.target.checked;
  const changed = await (on ? chrome.permissions.request(EVERY) : chrome.permissions.remove(EVERY)).catch(() => false);
  if (!changed) e.target.checked = !on;
};
