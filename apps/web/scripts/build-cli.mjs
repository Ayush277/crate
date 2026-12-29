// Packs the `crate` command (src/cli) into one file, for Claude Code, Codex and the Terminal. It's
// published with the site at /vendor/crate.mjs, and uses Crate's own readers for every kind of file.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";

const web = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const out = `${web}public/vendor/crate.mjs`;
mkdirSync(`${web}public/vendor`, { recursive: true });
const bundle = await rolldown({
  input: `${web}src/cli/main.ts`,
  platform: "node",
  tsconfig: `${web}tsconfig.json`,
  logLevel: "silent",
  external: ["canvas", "@napi-rs/canvas"],
  resolve: { alias: { "@": `${web}src`, "pdfjs-dist$": require.resolve("pdfjs-dist/legacy/build/pdf.mjs") } },
  transform: { define: { __VERSION__: JSON.stringify("1.0.0"), "process.env.NODE_ENV": JSON.stringify("production") } },
});
await bundle.write({
  file: out,
  format: "esm",
  codeSplitting: false,
  minify: true,
  banner:
    '#!/usr/bin/env node\nimport{createRequire as __cr}from"node:module";const require=__cr(import.meta.url);process.removeAllListeners("warning");process.on("warning",()=>{});',
});
console.log("The crate command is packed.");
