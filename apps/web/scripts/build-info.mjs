/**
 * Runs after `next build`. Writes out/crate-build.json, which says what this build is. On Vercel it also
 * packs the whole build into out/app-update/, where Crate's Mac app finds it, checks its checksum and
 * installs it when the person says yes (apps/desktop/src-tauri/src/updates.rs).
 * `CRATE_PACK_UPDATE=1` packs it anywhere, for testing.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const out = join(web, "out");
const git = (...args) => {
  try {
    return execFileSync("git", args, { cwd: web, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

// Crate opens without internet from a copy of its pages, listed in public/share-target.js: none may be missing.
const routes = JSON.parse(/const ROUTES = (\[.*\]);/.exec(readFileSync(join(web, "public/share-target.js"), "utf8"))[1]);
const made = readdirSync(join(out, "app"), { recursive: true }).map(String).filter((f) => f.endsWith("index.html")).map((f) => f.slice(0, -"index.html".length));
const missing = made.filter((r) => !routes.includes(r));
if (missing.length) throw new Error(`Add to ROUTES in public/share-target.js, so they open without internet: ${missing.join(", ")}`);

// The website's video isn't for the Mac app, which never shows it: the app and its updates stay small.
if (process.env.TAURI_ENV_PLATFORM) rmSync(join(out, "video"), { recursive: true, force: true });

const now = Math.floor(Date.now() / 1000);
const vercel = !!process.env.VERCEL;
const commit = process.env.VERCEL_GIT_COMMIT_SHA || git("rev-parse", "HEAD");
// Uncommitted work is its own version, newer than the commit it's based on.
const edited = !vercel && git("status", "--porcelain", "--", ".", "../../packages") !== "";
const build = {
  version: commit ? commit.slice(0, 12) + (edited ? `-${now}` : "") : `local-${now}`,
  // The commit's time, so deploying older code again is never offered as an update.
  built: (!edited && Number(git("log", "-1", "--format=%ct"))) || now,
  shell: JSON.parse(readFileSync(join(web, "src/lib/desktop/shell.json"), "utf8")).shell,
  title: (process.env.VERCEL_GIT_COMMIT_MESSAGE || git("log", "-1", "--format=%s")).split("\n")[0].slice(0, 140),
};
rmSync(join(out, "app-update"), { recursive: true, force: true });
writeFileSync(join(out, "crate-build.json"), JSON.stringify(build));

if (vercel || process.env.CRATE_PACK_UPDATE) {
  const name = `crate-${build.version}.tar.gz`;
  const temp = join(tmpdir(), `${process.pid}-${name}`);
  // COPYFILE_DISABLE keeps macOS from adding its own "._" files.
  execFileSync("tar", ["--exclude=./video", "-czf", temp, "-C", out, "."], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
  const data = readFileSync(temp);
  mkdirSync(join(out, "app-update"));
  writeFileSync(join(out, "app-update", name), data);
  rmSync(temp);
  const manifest = { ...build, size: data.length, sha256: createHash("sha256").update(data).digest("hex") };
  writeFileSync(join(out, "app-update", "manifest.json"), JSON.stringify(manifest));
  console.log(`Mac app update ${build.version}: ${(data.length / 1e6).toFixed(1)} MB`);
}
