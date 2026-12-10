// Copies PDF.js runtime assets (worker, fonts, CMaps, WASM decoders) into public/ so the static
// export can serve them from the same origin. Run before dev and build.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pdfjs = dirname(require.resolve("pdfjs-dist/package.json"));
const out = join(here, "..", "public", "vendor", "pdfjs");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(pdfjs, "build", "pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) cpSync(join(pdfjs, dir), join(out, dir), { recursive: true });
cpSync(join(pdfjs, "LICENSE"), join(out, "LICENSE"));
console.log(`PDF.js assets copied to ${out}`);
