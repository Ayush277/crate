/**
 * The website's build on Vercel. Vercel collects the site's files while `next build` is still running,
 * so anything added to out/ afterwards never goes live. This builds once to pack the Mac app's update and
 * the offline copy (scripts/build-info.mjs), puts them in public/, which is always published, then builds
 * the site.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openPack } from "./offline-pack.mjs";

const web = fileURLToPath(new URL("..", import.meta.url));
const held = join(web, "public", "app-update");
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, { cwd: web, env, stdio: "inherit" });

// The same name for both builds, so moving from a live page to a kept one doesn't look like a new version.
process.env.CRATE_BUILD_ID ??= process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now());

rmSync(held, { recursive: true, force: true });
try {
  // Vercel's own adapter is left out of the first build: that one is for the Mac app, not for hosting.
  // It adds Vercel's salt to the names of code files, so the first build does too.
  const { NEXT_HASH_SALT = "", VERCEL_HASH_SALT = "" } = process.env;
  const plain = { ...process.env, CRATE_PACK_UPDATE: "1", NEXT_HASH_SALT: NEXT_HASH_SALT + VERCEL_HASH_SALT };
  delete plain.NEXT_ADAPTER_PATH;
  run("npm", ["run", "build"], plain);
  cpSync(join(web, "out", "app-update"), held, { recursive: true });
  // Without Vercel's toolbar: Crate's own rules stop it from loading, and it holds the deployment's id, so
  // everyone would download that code again with each version.
  const live = { ...process.env };
  delete live.VERCEL_PREVIEW_COMMENTS_ENABLED;
  run("npx", ["next", "build"], live);
  const update = join(web, "out", "app-update");
  if (!existsSync(join(update, "manifest.json"))) throw new Error("The Mac app's update is missing from the build.");
  // The offline copy works by itself, so a difference is worth knowing about but breaks nothing.
  const { pages, code } = openPack(readFileSync(join(update, JSON.parse(readFileSync(join(update, "manifest.json"), "utf8")).offline)));
  const differ = [...pages, ...code].filter(([path, data]) => {
    const file = join(web, "out", path.endsWith("/") ? `${path}index.html` : path);
    return !existsSync(file) || !readFileSync(file).equals(data);
  });
  console.log(`Offline copy: ${pages.size} pages and ${code.size} code files, ${differ.length} not the same as the site${differ.length ? ` (${differ.slice(0, 5).map(([p]) => p).join(", ")})` : ""}`);
} finally {
  rmSync(held, { recursive: true, force: true });
}
