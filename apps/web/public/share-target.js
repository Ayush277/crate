// Lets Android's Share menu send files and links to installed Crate. The phone posts them to
// /app/share-target/; this keeps them in the browser's own cache on this device and opens Crate, which
// picks them up (see components/shell/launch-files.tsx). It answers nothing else and caches no pages.
const BOX = "crate-shared";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/app/share-target/") return;
  event.respondWith(
    (async () => {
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
    })(),
  );
});
