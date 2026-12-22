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

// Tesseract.js (OCR): worker, the LSTM engine builds and English data, served from Crate itself
// so OCR runs with no network and under the same-origin CSP.
const tess = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const eng = dirname(require.resolve("@tesseract.js-data/eng/package.json"));
const ocr = join(here, "..", "public", "vendor", "tesseract");
rmSync(ocr, { recursive: true, force: true });
mkdirSync(join(ocr, "core"), { recursive: true });
mkdirSync(join(ocr, "lang"), { recursive: true });
cpSync(join(tess, "dist", "worker.min.js"), join(ocr, "worker.min.js"));
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) cpSync(join(core, f), join(ocr, "core", f));
cpSync(join(eng, "4.0.0_best_int", "eng.traineddata.gz"), join(ocr, "lang", "eng.traineddata.gz"));
cpSync(join(tess, "LICENSE.md"), join(ocr, "LICENSE"));
console.log(`Tesseract.js assets copied to ${ocr}`);

// libheif (iPhone .heic photos). Kept as its own file, unchanged, as its LGPL licence asks.
const heif = dirname(require.resolve("libheif-js/package.json"));
const photos = join(here, "..", "public", "vendor", "libheif");
rmSync(photos, { recursive: true, force: true });
mkdirSync(photos, { recursive: true });
for (const f of ["libheif-bundle.mjs", "LICENSE"]) cpSync(join(heif, "libheif-wasm", f), join(photos, f));
console.log(`libheif copied to ${photos}`);
