import { clean, nameFor, sitesOf } from "./names.js";
import { readBlob, readPage } from "./page.js";
import * as waiting from "./store.js";

const CRATE = "https://cratefiles.vercel.app";
const MOST = 200 * 1024 * 1024;
/** Bytes passed to the page at a time: messages between the two can't hold much more. */
const PIECE = 6 * 1024 * 1024;

/* ---------- telling the person ---------- */

let calm = 0;
async function badge(text, colour) {
  clearTimeout(calm);
  await chrome.action.setBadgeBackgroundColor({ color: colour });
  await chrome.action.setBadgeText({ text });
}
/** Files still waiting for Crate, or nothing. */
async function rest() {
  const n = await waiting.count().catch(() => 0);
  await badge(n ? String(n) : "", "#5b6bd6");
}
async function done() {
  await badge("✓", "#1f9d61");
  calm = setTimeout(() => void rest(), 2500);
}
/** The menu has no window of its own to say this in, so the button does, and the popup on opening. */
async function failed(message) {
  await chrome.storage.session.set({ problem: message });
  await badge("!", "#d64545");
}

/* ---------- handing files to Crate ---------- */

/** Says to one Crate tab that something is waiting. True when Crate itself answered, not only the website. */
async function knock(tabId) {
  try {
    return (await chrome.tabs.sendMessage(tabId, { type: "knock" })) === true;
  } catch {
    // A tab open since before the extension was added.
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["crate.js"] });
      return (await chrome.tabs.sendMessage(tabId, { type: "knock" })) === true;
    } catch {
      return false;
    }
  }
}

let openedAt = 0;
/** `again` is the person asking for it, after a tab that should have taken the files didn't. */
async function deliver(again = false) {
  const tabs = (await chrome.tabs.query({ url: `${CRATE}/*` })).filter((t) => t.id !== undefined);
  for (const tab of tabs) if (!tab.discarded && (await knock(tab.id))) return;
  if (!again) {
    // Still opening, or put to sleep by the browser: it asks for what's waiting once it's up.
    if (Date.now() - openedAt < 20_000) return;
    const app = tabs.filter((t) => t.url?.startsWith(`${CRATE}/app/`));
    if (app.some((t) => !t.discarded)) return;
    if (app[0]) return void (await chrome.tabs.reload(app[0].id));
  }
  openedAt = Date.now();
  // Behind the tab in use, so saving never takes you away from what you're reading.
  await chrome.tabs.create({ url: `${CRATE}/app/`, active: again });
}

async function save(name, blob) {
  if (!blob.size) throw new Error("There was nothing in that file.");
  if (blob.size > MOST) throw new Error("That file is over 200 MB. Download it and drag it into Crate instead.");
  await waiting.add({ id: crypto.randomUUID(), name, type: blob.type, size: blob.size, blob, at: Date.now() });
  await chrome.storage.session.remove("problem");
  await rest();
  await deliver();
  return name;
}

/** Given to one tab at a time, so two open Crates don't both take a file. */
const given = new Map();
async function next(tabId) {
  const now = Date.now();
  for (const f of (await waiting.all()).sort((a, b) => a.at - b.at)) {
    const g = given.get(f.id);
    if (g && g.tabId !== tabId && now - g.at < 60_000) continue;
    given.set(f.id, { tabId, at: now });
    return { id: f.id, name: f.name, type: f.type, size: f.size, pieces: Math.ceil(f.size / PIECE) };
  }
  return null;
}
const base64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",", 2)[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
async function piece(id, n) {
  const f = await waiting.get(id);
  return f ? base64(f.blob.slice(n * PIECE, (n + 1) * PIECE)) : null;
}

/* ---------- saving ---------- */

const today = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

async function savePage(tabId, selected) {
  let got;
  try {
    [{ result: got }] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage, args: [selected] });
  } catch {
    throw new Error("The browser doesn't let extensions read this page.");
  }
  if (!got) throw new Error("This page couldn't be read.");
  if (got.error) throw new Error(got.error);
  const title = got.title.replace(/[\\`*_[\]<>#]/g, "\\$&");
  const text = `# ${title}\n\nSaved from <${got.url}> on ${today()}.\n\n${got.text}\n`;
  return save(`${clean(got.title).slice(0, 120) || "Web page"}.md`, new Blob([text], { type: "text/markdown" }));
}

async function savePicture(tab) {
  let url;
  try {
    url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  } catch {
    throw new Error("The browser doesn't allow a picture of this page.");
  }
  return save(`${clean(tab.title ?? "").slice(0, 120) || "Web page"}.png`, await (await fetch(url)).blob());
}

async function saveFile({ url, tabId, name }) {
  if (url.startsWith("blob:")) {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: readBlob, args: [url] });
    const blob = await (await fetch(result)).blob();
    return save(nameFor(url, null, blob.type, name), blob);
  }
  let res;
  try {
    res = await fetch(url, { credentials: "include" });
  } catch {
    throw new Error("The site passes that file on from another address. Switch on “Any site” below, then try again.");
  }
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "The site wouldn't give that file. Download it and drag it into Crate." : `The site answered with an error (${res.status}).`);
  const type = res.headers.get("content-type") ?? "";
  if (/^text\/html|xhtml/i.test(type)) throw new Error("That link opens a page, not a file. Open it, then save the page.");
  if (Number(res.headers.get("content-length")) > MOST) {
    await res.body?.cancel();
    throw new Error("That file is over 200 MB. Download it and drag it into Crate instead.");
  }
  return save(nameFor(res.url || url, res.headers.get("content-disposition"), type, name), await res.blob());
}

/** A file chosen before leave was given. Asking can close the popup, so this carries on without it. */
async function carryOn() {
  const { wanted } = await chrome.storage.session.get("wanted");
  if (!wanted) return null;
  await chrome.storage.session.remove("wanted");
  // Left over from a question that was closed without an answer.
  return Date.now() - wanted.at < 120_000 ? saveFile(wanted) : null;
}
let running = null;
/** Shared, so the popup and the browser's own answer don't both save it, and both hear how it went. */
const carry = () => (running ??= carryOn().finally(() => (running = null)));

const attempt = async (work) => {
  try {
    const name = await work();
    return { ok: true, name };
  } catch (e) {
    const problem = e instanceof Error ? e.message : String(e);
    await failed(problem);
    return { ok: false, problem };
  }
};

/* ---------- what sets it off ---------- */

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "page", title: "Save this page to Crate", contexts: ["page"] });
    chrome.contextMenus.create({ id: "selection", title: "Save the selected text to Crate", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "link", title: "Save the linked file to Crate", contexts: ["link"], targetUrlPatterns: ["https://*/*", "http://*/*"] });
    chrome.contextMenus.create({ id: "media", title: "Save this to Crate", contexts: ["image", "audio", "video"] });
  });
  void rest();
});
chrome.runtime.onStartup.addListener(() => void rest());

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined) return;
  const tabId = tab.id;
  if (info.menuItemId === "page" || info.menuItemId === "selection") return void attempt(() => savePage(tabId, info.menuItemId === "selection"));
  const url = info.menuItemId === "link" ? info.linkUrl : info.srcUrl;
  if (!url) return;
  const origins = sitesOf(url);
  const wanted = { url, tabId };
  if (!origins.length) return void attempt(() => saveFile(wanted));
  void chrome.permissions.request({ origins }).then(
    (yes) => attempt(() => (yes ? saveFile(wanted) : Promise.reject(new Error("Crate needs your leave to fetch files from that site.")))),
    (e) => failed(e instanceof Error ? e.message : String(e)),
  );
});

chrome.permissions.onAdded.addListener(() => void chrome.storage.session.get("wanted").then(({ wanted }) => (wanted ? attempt(carry) : undefined)));

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const answer = (p) => {
    p.then(reply, () => reply(null));
    return true;
  };
  // From Crate's own page, through crate.js.
  if (sender.tab?.id !== undefined && sender.origin === CRATE) {
    if (m.type === "next") return answer(next(sender.tab.id));
    if (m.type === "piece") return answer(piece(m.id, m.n));
    if (m.type === "kept") return answer(waiting.remove(m.id).then(done).then(() => true));
    return false;
  }
  // From the popup.
  if (sender.tab || sender.id !== chrome.runtime.id) return false;
  if (m.type === "page") return answer(attempt(() => savePage(m.tabId, m.selected)));
  if (m.type === "picture") return answer(chrome.tabs.get(m.tabId).then((tab) => attempt(() => savePicture(tab))));
  if (m.type === "file") return answer(attempt(carry));
  if (m.type === "discard") return answer(waiting.clear().then(rest).then(() => true));
  if (m.type === "deliver") return answer(deliver(true).then(() => true));
  if (m.type === "seen") return answer(chrome.storage.session.remove("problem").then(rest));
  return false;
});
