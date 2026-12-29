/* global self, caches, fetch, setTimeout, Response, URL, DecompressionStream, TextDecoder */
// Crate's service worker, for everything under /app/. It does two things.
//
// 1. Lets Android's Share menu send files and links to installed Crate. The phone posts them to
//    /app/share-target/; this keeps them in the browser's own cache on this device and opens Crate, which
//    picks them up (see components/shell/launch-files.tsx).
//
// 2. Opens Crate without internet. Some time after Crate has opened, the page asks for a copy to be kept
//    ({ keep: name }): every app page and the code they use, all from the same version, in one file made by
//    scripts/offline-pack.mjs. With a connection the newest version is always used; the copy answers only
//    when the network doesn't. It never holds the person's files, which the library stores separately, or
//    anything from another site.
const BOX = "crate-shared";
const PAGES = "crate-offline-pages";
const CODE = "crate-offline-code";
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
  const name = event.data?.keep;
  if (typeof name === "string" && /^offline-[\w-]+\.pack$/.test(name)) event.waitUntil((keeping ??= keep(name).catch(() => undefined).finally(() => (keeping = null))));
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

/** Keeps the copy with this name, unless it's kept already. Stopping halfway leaves the old copy working. */
async function keep(name) {
  const pages = await caches.open(PAGES);
  const store = await caches.open(CODE);
  const last = await (await pages.match(LISTS))?.json();
  if (last?.name === name || typeof DecompressionStream === "undefined") return;

  const res = await fetch(`/app-update/${name}`);
  if (!res.ok) return; // A newer version went live meanwhile; next time asks for that one.
  const all = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  let at = all.indexOf(10) + 1;
  const pack = JSON.parse(new TextDecoder().decode(all.subarray(0, at)));
  const put = async (box, list, headers, had) => {
    for (const [path, type, size] of list) {
      const body = all.slice(at, (at += size));
      if (!had?.has(path)) await box.put(path, new Response(body, { headers: { ...headers, "content-type": type } }));
    }
  };
  // In the order they were packed: the code, then the pages that need it. Hashed files never change.
  await put(store, pack.code, {}, new Set((await store.keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith("/_next/"))));
  await put(pages, pack.pages, pack.headers);
  const now = pack.code.map(([path]) => path);
  await pages.put(LISTS, new Response(JSON.stringify({ name, now }))); // last: it marks the copy as complete

  // Drop pages Crate no longer has, and old code except the last version's, which another open tab may still be using.
  const here = new Set([LISTS, ...pack.pages.map(([path]) => path)]);
  for (const req of await pages.keys()) if (!here.has(new URL(req.url).pathname)) await pages.delete(req);
  const wanted = new Set([...now, ...(last?.now ?? [])]);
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
