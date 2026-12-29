/* global self, caches, fetch, setTimeout, Response, URL */
// Crate's service worker, for everything under /app/. It does two things.
//
// 1. Lets Android's Share menu send files and links to installed Crate. The phone posts them to
//    /app/share-target/; this keeps them in the browser's own cache on this device and opens Crate, which
//    picks them up (see components/shell/launch-files.tsx).
//
// 2. Opens Crate without internet. Some time after Crate has opened, the page asks for a copy to be kept
//    ("keep"): every app page and the code they use, all from the same version. With a connection the
//    newest version is always used; the copy answers only when the network doesn't. It never holds the
//    person's files, which the library stores separately, or anything from another site.
const BOX = "crate-shared";
const PAGES = "crate-offline-pages";
const CODE = "crate-offline-code";
/** Every page under /app/. scripts/build-info.mjs stops the build if one is missing here. */
const ROUTES = ["", "account/", "archive/", "ask/", "connected/", "file/", "graph/", "library/", "live/", "planner/", "recent/", "settings/", "settings/about/", "settings/account/", "settings/ai/", "settings/appearance/", "settings/connections/", "settings/extras/", "settings/formats/", "settings/mac/", "settings/shortcuts/", "settings/storage/", "shared/", "starred/", "team/", "templates/", "tools/", "trash/", "boards/", "money/", "saved/"];
/** Code that isn't in the build's own hashed files, but that opening a PDF needs. */
const EXTRA = ["/vendor/pdfjs/pdf.worker.min.mjs"];
const LISTS = "/app/offline-lists";
const WAIT = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "POST" && url.pathname === "/app/share-target/") return event.respondWith(receive(event));
  if (request.method !== "GET") return;
  if (url.pathname.startsWith("/_next/static/")) event.respondWith(code(request, url));
  else if (url.pathname.startsWith("/vendor/")) event.respondWith(vendor(event, url));
  else if (url.pathname.startsWith("/app/") && (request.mode === "navigate" || url.pathname.endsWith(".txt"))) event.respondWith(page(request, url));
});

self.addEventListener("message", (event) => {
  if (event.data === "keep") event.waitUntil((keeping ??= keep().catch(() => undefined).finally(() => (keeping = null))));
});

const kept = async (name, path) => (await caches.open(name)).match(path, { ignoreVary: true });

/** Hashed files never change under the same name, so a kept one is as good as a new one. */
async function code(request, url) {
  return (await kept(CODE, url.pathname)) ?? fetch(request);
}

/** Readers that ship with Crate: the site's copy, or the one from last time. */
async function vendor(event, url) {
  try {
    const res = await fetch(event.request);
    if (res.status === 200) {
      const copy = res.clone();
      event.waitUntil(caches.open(CODE).then((c) => c.put(url.pathname, copy)).catch(() => undefined));
    }
    return res;
  } catch (e) {
    const copy = await kept(CODE, url.pathname);
    if (copy) return copy;
    throw e;
  }
}

/** A page, or the data for moving to one: from the site, or the kept copy when the site doesn't answer. */
async function page(request, url) {
  const path = request.mode === "navigate" && !url.pathname.endsWith("/") ? `${url.pathname}/` : url.pathname;
  const live = fetch(request);
  live.catch(() => undefined);
  const copy = (await kept(PAGES, path)) ?? (request.mode === "navigate" ? await kept(PAGES, "/app/") : undefined);
  if (!copy) return live;
  const slow = new Promise((done) => setTimeout(done, WAIT, copy));
  // A server in trouble (5xx) is no better than no server.
  return Promise.race([live.then((res) => (res.status >= 500 ? copy : res), () => copy), slow]);
}

let keeping = null;

async function get(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res;
}

/** Runs a job for each item, six at a time. */
async function each(items, job) {
  const queue = [...items];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let x = queue.shift(); x !== undefined; x = queue.shift()) await job(x);
  }));
}

/** Copies the site's current version, unless this version is already kept. Stopping halfway leaves the old copy working. */
async function keep() {
  const pages = await caches.open(PAGES);
  const store = await caches.open(CODE);
  const now = await (await get("/app/"))?.text();
  if (!now || now === (await (await pages.match("/app/"))?.text())) return;

  // The pages, and the small data files Crate reads when moving between them.
  const paths = ROUTES.flatMap((r) => {
    const at = `/app/${r}`;
    const seg = `__next.${at.split("/").filter(Boolean).join(".").replace(/^app\.settings\..+/, "app.settings.$d$section")}.__PAGE__.txt`;
    return [at, `${at}index.txt`, `${at}__next._index.txt`, `${at}__next._tree.txt`, `${at}${seg}`];
  });
  const fresh = new Map();
  const files = new Set();
  const found = (text) => {
    for (const m of text.matchAll(/static\/(?:chunks|media)\/[\w.~/-]+?\.(?:js|css|woff2)\b/g)) files.add(`/_next/${m[0]}`);
  };
  await each(paths, async (p) => {
    const res = await get(p);
    if (!res) return;
    fresh.set(p, res.clone());
    found(await res.text());
  });

  // The code those pages use, and the code that code loads later.
  const done = new Set();
  while (done.size < files.size) {
    const next = [...files].filter((f) => !done.has(f));
    await each(next, async (f) => {
      done.add(f);
      let res = await store.match(f);
      if (!res) {
        res = await fetch(f);
        if (res.status === 404) return;
        if (!res.ok) throw new Error(`${f}: ${res.status}`);
        await store.put(f, res.clone());
      }
      if (f.endsWith(".js")) found(await res.text());
      // The typefaces, for the alphabets most screens use; others fall back to the device's own.
      if (f.endsWith(".css")) for (const m of (await res.text()).matchAll(/media\/([\w.~-]+\.woff2)/g)) if (!/-ext-|cyrillic|greek|vietnamese/.test(m[1])) files.add(`/_next/static/media/${m[1]}`);
    });
  }
  for (const f of EXTRA) {
    const res = await get(f);
    if (res) await store.put(f, res);
  }

  // A new version went live meanwhile: these pages may be a mix, so leave it for next time.
  if ((await (await get("/app/"))?.text()) !== now) return;
  const home = fresh.get("/app/");
  fresh.delete("/app/");
  for (const [p, res] of fresh) await pages.put(p, res);
  const before = (await (await pages.match(LISTS))?.json())?.now ?? [];
  await pages.put(LISTS, new Response(JSON.stringify({ now: [...done] })));
  await pages.put("/app/", home); // last: it marks the copy as complete

  // Drop old code, except the last version's, which another open tab may still be using.
  const wanted = new Set([...done, ...before]);
  for (const req of await store.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/_next/") && !wanted.has(path)) await store.delete(req);
  }
}

async function receive(event) {
  try {
    const form = await event.request.formData();
    const box = await caches.open(BOX);
    const stamp = Date.now();
    const text = ["title", "text", "url"].map((k) => form.get(k)).map((v) => (typeof v === "string" ? v : ""));
    const files = form.getAll("files").filter((f) => typeof f !== "string" && f.size > 0);
    await Promise.all(files.map((f, i) => box.put(`/app/share-target/${stamp}-${i}`, new Response(f, { headers: { "content-type": f.type || "application/octet-stream", "x-name": encodeURIComponent(f.name || "Shared file") } }))));
    if (!files.length && text.some(Boolean)) await box.put(`/app/share-target/${stamp}-text`, new Response(JSON.stringify(text), { headers: { "content-type": "application/json", "x-text": "1" } }));
    return Response.redirect("/app/?shared=1", 303);
  } catch {
    return Response.redirect("/app/?shared=failed", 303);
  }
}
