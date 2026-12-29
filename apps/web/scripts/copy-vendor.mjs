// Copies PDF.js runtime assets (worker, fonts, CMaps, WASM decoders) into public/ so the static
// export can serve them from the same origin. Run before dev and build.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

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

// SQLite, for looking inside database files. It runs in a worker of Crate's own, away from the page.
const sql = join(dirname(require.resolve("sql.js")), "..");
const data = join(here, "..", "public", "vendor", "sqlite");
rmSync(data, { recursive: true, force: true });
mkdirSync(data, { recursive: true });
for (const f of ["sql-wasm-browser.js", "sql-wasm-browser.wasm"]) cpSync(join(sql, "dist", f), join(data, f));
cpSync(join(sql, "LICENSE"), join(data, "LICENSE"));
cpSync(join(here, "sqlite-worker.js"), join(data, "worker.js"));
console.log(`SQLite copied to ${data}`);

// Voice typing on this device (src/lib/voice-own.ts): the sound engine, and Transformers.js as its own
// file. Its package also asks for a 290 MB engine for servers; "overrides" in the root package.json
// puts a tiny stand-in there, since the website never runs it.
const hugging = join(dirname(require.resolve("@huggingface/transformers")), "..");
const ort = dirname(require.resolve("onnxruntime-web"));
const speech = join(here, "..", "public", "vendor", "speech");
rmSync(speech, { recursive: true, force: true });
mkdirSync(speech, { recursive: true });
for (const f of ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) cpSync(join(ort, f), join(speech, f));
const engine = readFileSync(join(hugging, "dist", "transformers.web.min.js"), "utf8");
if (!engine.includes('from"onnxruntime-web/webgpu"')) throw new Error("Transformers.js no longer loads the sound engine the way copy-vendor expects.");
writeFileSync(join(speech, "transformers.js"), engine.replace('from"onnxruntime-web/webgpu"', 'from"./ort.wasm.min.mjs"'));
cpSync(join(hugging, "LICENSE"), join(speech, "LICENSE"));
cpSync(join(here, "speech-worker.js"), join(speech, "worker.js"));
console.log(`Speech engine copied to ${speech}`);

// The browser extension, packed for the download on /extension/. A fixed date keeps the same files the same ZIP.
const ext = join(here, "..", "..", "..", "extension");
const pack = {};
for (const f of readdirSync(ext, { recursive: true, withFileTypes: true })) {
  if (!f.isFile() || f.name.startsWith(".")) continue;
  const path = join(f.parentPath, f.name);
  pack[`crate-extension/${relative(ext, path).split(sep).join("/")}`] = [readFileSync(path), { mtime: new Date(2026, 0, 1) }];
}
const zip = join(here, "..", "public", "vendor", "crate-extension.zip");
writeFileSync(zip, zipSync(pack, { level: 9 }));
console.log(`Browser extension packed: ${Object.keys(pack).length} files`);
