# Technical risks and library evaluation plan

Licence facts below were checked on 10 Dec 2026 from vendor docs/README and package listings. Each
library still passes the evaluation gate (bottom of this file) before it is added.

## Top risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | **Office round-trip fidelity** (XLSX/DOCX/PPTX). Parsing ≠ faithful editing. | Silent data loss: the worst failure for this product. | Per-format "preserved / dropped" lists in the registry; fidelity banner before first edit and before export; round-trip tests on a corpus; never overwrite the original — exports are new files. |
| R2 | **SheetJS CE on npm is stale.** npm `xlsx` stops at 0.18.5, which has CVE-2023-30533 (prototype pollution via crafted file). Fixed builds are only on `cdn.sheetjs.com`. | Vulnerable parser on untrusted files. | Install the pinned tarball from cdn.sheetjs.com with lockfile integrity; parse in a Web Worker; CI check that resolves `xlsx` ≥ 0.20.x. |
| R3 | **Univer: open core.** Core/engines Apache-2.0, but XLSX import/export, collaboration and some features are Pro under a commercial licence (free with restrictions/watermarks). | Hidden cost or watermarks. | Do not depend on Univer Pro. Start with our own virtualised grid on SheetJS; evaluate Univer OSS only as a grid UI, with SheetJS doing all I/O. |
| R4 | **Tiptap: open core.** Editor and many extensions MIT; DOCX import/export, comments, versioning and collaboration are Pro/paid. | Accidental paid dependency. | Use only MIT `@tiptap/*` packages; CI denies `@tiptap-pro/*`. DOCX export via `docx` (MIT); DOCX import via Mammoth (BSD-2). |
| R5 | **PPTX rendering is immature in JS.** PptxGenJS only generates. Renderers (pptx-browser, Pagus, pptx-glimpse listed MIT; PptxViewJS licence unconfirmed) are young. | Wrong-looking slides. | Phase 5 spike on 20 real decks; always ship the text/image outline view (JSZip + XML) as a reliable fallback; label slide rendering "Preview". |
| R6 | **ODF formats** (ODT/ODP) have thin JS support; SheetJS reads ODS. | Over-claiming. | ODS via SheetJS; ODT/ODP marked "Coming later" until a spike proves otherwise. |
| R7 | **Browser storage can be evicted** and is per-origin. | Users lose files they thought were saved. | `navigator.storage.persist()`, visible storage status, "Export all" in Settings, clear wording; no "backed up" claims. |
| R8 | **Large files in the browser** (memory, main-thread parsing). | Freezes, tab crashes. | Workers for all parsing; per-format size limits in the registry; virtualised grids/lists; streaming CSV (PapaParse). |
| R9 | **Untrusted content** (SVG scripts, HTML in DOCX/Markdown, zip bombs, path traversal, XXE). | XSS or crashes. | DOMPurify for any HTML; SVG only via `<img>` from blob; XML parser with entities off; zip limits (entries, total size, ratio, no `..`); strict CSP. |
| R10 | **Next.js inside Tauri** needs `output: 'export'` (no server runtime, no API routes, no image optimiser). | Architecture rework if missed. | Decide now: the app is a client-rendered SPA under Next static export; marketing pages are static too. |
| R11 | **macOS distribution cost.** Signing + notarisation need the Apple Developer Program (US$99/yr). | Breaks ₹0 for public distribution. | Local unsigned builds are free; distribution deferred and needs your approval. |
| R12 | **Hosting terms.** Vercel Hobby is non-commercial; free tiers have build/bandwidth caps. | Terms violation if Crate becomes commercial. | Prefer Cloudflare Pages for the static site; re-check limits before deploying. |
| R13 | **CI minutes.** GitHub Actions macOS runners use 10× minutes on private repos. | Free minutes exhausted. | Public repo (free minutes) or run macOS builds locally/manually. |
| R14 | **Font licensing.** Accretion's Switzer is Fontshare ITF FFL (free, not OSS). | Licence ambiguity. | Geist / Geist Mono (OFL 1.1), self-hosted. |

## Candidate libraries

| Area | Candidate | Licence (as published) | Role | Evaluation focus |
|---|---|---|---|---|
| Spreadsheet I/O | SheetJS CE (cdn build ≥0.20) | Apache-2.0 | Parse/write xlsx, xls, ods, csv | Dates, merged cells, formulas (cached values), 50k-row perf, CVE status |
| Spreadsheet UI | Own virtualised grid (TanStack Virtual, MIT) | MIT | Grid | Keyboard model, 100k cells scroll at 60fps |
| Spreadsheet UI (alt) | Univer OSS | Apache-2.0 core; Pro commercial | Rich grid | Bundle size, which features are Pro, watermark risk |
| CSV | PapaParse | MIT | Streaming CSV | Delimiter/encoding detection, worker mode |
| Formulas (later) | HyperFormula | GPLv3 or commercial | Formula engine | **Licence blocker** for closed source; alternative `formula.js`/`fast-formula-parser` (MIT) — evaluate in Phase 4 |
| Rich text | Tiptap (MIT packages only) | MIT | Crate docs editor | Tables, paste from Word/Docs, undo |
| DOCX → HTML | Mammoth.js | BSD-2-Clause | DOCX preview/import | What it drops (styles, headers, footnotes) |
| DOCX export | docx | MIT | Write DOCX | Headings, lists, tables, links |
| PDF | PDF.js (pdfjs-dist) | Apache-2.0 | Render, text layer, search | Worker in Tauri, 500-page docs |
| Code | CodeMirror 6 | MIT | Developer Studio | Large files, language packs; chosen over Monaco (MIT, but ~5× heavier, worker-heavy) |
| YAML | yaml | ISC | Parse/validate | Error positions |
| XML | fast-xml-parser | MIT | Parse/validate | Entity handling off |
| Sanitise | DOMPurify | Apache-2.0 / MPL-2.0 | HTML sanitising | — |
| ZIP | JSZip | MIT or GPLv3 (dual; use MIT) | Archive listing, PPTX/DOCX internals | Limits, streaming |
| PPTX view | pptx-browser, Pagus, pptx-glimpse | MIT (per listings; verify) | Slide rendering | Spike on 20 decks |
| UI primitives | Radix UI, shadcn/ui | MIT | Accessible components | — |
| Icons | Lucide | ISC | Icons | — |
| Validation | Zod | MIT | Runtime schemas | — |
| Local DB (web) | idb | ISC | IndexedDB wrapper | — |
| Desktop | Tauri 2 | MIT / Apache-2.0 | macOS shell | fs scope, dialogs, drag-drop |
| Desktop DB | SQLite via tauri-plugin-sql + Drizzle | MIT / Apache-2.0 | Metadata | Drizzle chosen over Prisma (no engine binary) |
| Tests | Vitest, Playwright | MIT / Apache-2.0 | Unit, E2E | — |

## Evaluation gate (each dependency)

1. Licence file read in the installed version; no copyleft in shipped code; no paid tier needed for the features we use.
2. Last release < 12 months, open security advisories reviewed.
3. Works in a Web Worker and in Tauri's WKWebView.
4. Bundle cost measured (gzip) and loaded lazily per studio.
5. Corpus test: ≥10 real files per format, including malformed and large.
6. Decision recorded in `docs/decisions/`.
