/**
 * Packs what Crate needs to open without internet into one file: every page under /app/ and the code those
 * pages use. The service worker (public/share-target.js) downloads and unpacks it, so keeping a copy is one
 * request instead of about four hundred.
 *
 * The file is gzipped. Inside: one line of JSON saying what follows, then the files one after another.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

const TYPES = { html: "text/html; charset=utf-8", txt: "text/plain; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2", svg: "image/svg+xml" };
/** Code that isn't in the build's own hashed files, but that opening a PDF needs. */
const EXTRA = ["/vendor/pdfjs/pdf.worker.min.mjs"];
/** Next keeps code in static/, or in static/immutable/ (see next.config.ts). */
const CODE = /static\/(?:immutable\/)?(?:chunks|media)\/[\w.~/-]+?\.(?:js|css|woff2)\b/g;
/** Letters most screens don't use; the device's own typeface stands in for them. */
const RARE = /-ext-|cyrillic|greek|vietnamese/;

/**
 * @param {string} out The finished build's folder.
 * @param {Record<string, string>} headers What the site sends with every page, so a kept page is as protected.
 */
export function packOffline(out, headers = {}) {
  const read = (path) => readFileSync(join(out, path));

  const pages = readdirSync(join(out, "app"), { recursive: true })
    .map((f) => `/app/${String(f)}`)
    .filter((f) => /\.(html|txt)$/.test(f))
    .sort()
    .map((f) => ({ path: f.replace(/index\.html$/, ""), type: TYPES[posix.extname(f).slice(1)], data: read(f) }));

  // The code those pages use, and the code that code loads later.
  const code = new Map();
  const found = [...EXTRA];
  const look = (text) => {
    for (const [m] of text.matchAll(CODE)) found.push(`/_next/${m}`);
  };
  for (const p of pages) look(p.data.toString("utf8"));
  for (let f = found.pop(); f; f = found.pop()) {
    if (code.has(f) || !existsSync(join(out, f))) continue;
    const data = read(f);
    code.set(f, { path: f, type: TYPES[posix.extname(f).slice(1)], data });
    if (f.endsWith(".js")) look(data.toString("utf8"));
    if (f.endsWith(".css")) for (const [, file] of data.toString("utf8").matchAll(/url\(["']?([^)"']+\.(?:woff2|svg))/g)) if (!RARE.test(file)) found.push(posix.resolve(posix.dirname(f), file));
  }

  // A page whose code is missing opens as a blank screen, which nobody would notice until they were offline.
  for (const p of pages)
    for (const [, src] of p.data.toString("utf8").matchAll(/<(?:script|link)[^>]+(?:src|href)="(\/_next\/[^"?]+\.(?:js|css))/g))
      if (!code.has(src)) throw new Error(`Offline copy: ${p.path} needs ${src}, which wasn't found.`);

  const files = [...code.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
  const list = (all) => all.map((f) => [f.path, f.type, f.data.length]);
  // Code first: it's kept in this order, and no page should ever be kept without the code it needs.
  const top = JSON.stringify({ headers, code: list(files), pages: list(pages) });
  return gzipSync(Buffer.concat([Buffer.from(`${top}\n`), ...[...files, ...pages].map((f) => f.data)]), { level: 9 });
}

/** What's inside a pack: each path and its bytes. */
export function openPack(pack) {
  const all = gunzipSync(pack);
  let at = all.indexOf(10) + 1;
  const { headers, code, pages } = JSON.parse(all.subarray(0, at).toString("utf8"));
  const take = ([path, , size]) => [path, all.subarray(at, (at += size))];
  return { headers, code: new Map(code.map(take)), pages: new Map(pages.map(take)) };
}
