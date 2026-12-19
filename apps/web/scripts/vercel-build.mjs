/**
 * The website's build on Vercel. Vercel collects the site's files while `next build` is still running,
 * so anything added to out/ afterwards never goes live. This builds once to pack the Mac app's update
 * (scripts/build-info.mjs), puts it in public/, which is always published, then builds the site.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const held = join(web, "public", "app-update");
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, { cwd: web, env, stdio: "inherit" });

rmSync(held, { recursive: true, force: true });
try {
  // Vercel's own adapter is left out of the first build: that one is for the Mac app, not for hosting.
  const plain = { ...process.env, CRATE_PACK_UPDATE: "1" };
  delete plain.NEXT_ADAPTER_PATH;
  run("npm", ["run", "build"], plain);
  cpSync(join(web, "out", "app-update"), held, { recursive: true });
  run("npx", ["next", "build"]);
  if (!existsSync(join(web, "out", "app-update", "manifest.json"))) throw new Error("The Mac app's update is missing from the build.");
} finally {
  rmSync(held, { recursive: true, force: true });
}
