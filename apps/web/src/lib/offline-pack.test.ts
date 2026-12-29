// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openPack, packOffline } from "../../scripts/offline-pack.mjs";

let out = "";
function build(files: Record<string, string>): string {
  out = mkdtempSync(join(tmpdir(), "crate-pack-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), text);
  }
  return out;
}
afterEach(() => rmSync(out, { recursive: true, force: true }));

const site = (at: string) => ({
  "index.html": `<script src="/${at}/chunks/website.js"></script>`,
  "app/index.html": `<link rel="stylesheet" href="/${at}/chunks/look.css"/><script src="/${at}/chunks/main.js" async=""></script>`,
  "app/file/index.html": `<script src="/${at}/chunks/main.js"></script>`,
  "app/file/__next._tree.txt": "0:{}",
  [`${at}/chunks/main.js`]: `load("${at.replace("_next/", "")}/chunks/later.js")`,
  [`${at}/chunks/later.js`]: "é",
  [`${at}/chunks/website.js`]: "1",
  [`${at}/chunks/look.css`]: `a{src:url(../media/inter-latin-wght.woff2)}b{src:url("../media/inter-latin-ext-wght.woff2")}c{background:url(../media/night.svg)}`,
  [`${at}/media/inter-latin-wght.woff2`]: "font",
  [`${at}/media/inter-latin-ext-wght.woff2`]: "font",
  [`${at}/media/night.svg`]: "<svg/>",
  "vendor/pdfjs/pdf.worker.min.mjs": "pdf",
});

describe("the offline copy", () => {
  // Vercel's build keeps code in static/immutable/, which the copy once missed: pages without any code.
  it.each(["_next/static", "_next/static/immutable"])("holds Crate's pages and all the code they need from %s", (at) => {
    const pack = openPack(packOffline(build(site(at)), { "X-Frame-Options": "SAMEORIGIN" }));
    expect([...pack.pages.keys()].sort()).toEqual(["/app/", "/app/file/", "/app/file/__next._tree.txt"]);
    expect([...pack.code.keys()].sort()).toEqual([`/${at}/chunks/later.js`, `/${at}/chunks/look.css`, `/${at}/chunks/main.js`, `/${at}/media/inter-latin-wght.woff2`, `/${at}/media/night.svg`, "/vendor/pdfjs/pdf.worker.min.mjs"].sort());
    expect(pack.code.get(`/${at}/chunks/later.js`)?.toString()).toBe("é");
    expect(pack.pages.get("/app/file/__next._tree.txt")?.toString()).toBe("0:{}");
    expect(pack.headers).toEqual({ "X-Frame-Options": "SAMEORIGIN" });
  });

  it("stops the build when a page's code can't be found", () => {
    expect(() => packOffline(build({ "app/index.html": '<script src="/_next/static/somewhere/main.js"></script>' }))).toThrow("/app/ needs /_next/static/somewhere/main.js");
  });
});
