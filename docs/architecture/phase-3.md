# Phase 3: Viewers

Completed 10 Dec 2026, on branch `phase-3-viewers`.

The file page now shows the file itself for 16 formats. Every viewer is read-only, runs in the
browser, and loads as its own chunk only when a file of that kind is opened.

## What works

| Format | Viewer | Tested by |
|---|---|---|
| PDF | PDF.js 6 in a worker. Pages render to canvas only near the viewport, at device-pixel resolution. Previous/next, go to page, zoom 50–300%, fit width. Damaged and truncated files say so. Password-protected files ask for the password (kept in memory for this view only) | E2E (two-page PDF with text and fonts, garbage PDF, truncated PDF) |
| PNG, JPEG, GIF, WebP | `<img>` from a Blob URL on a checkerboard. Fit to window or actual size, pixel dimensions. Bytes are checked with `createImageBitmap`, so a truncated image is reported as damaged rather than shown blank | E2E (browser-encoded PNG/JPEG/WebP, GIF, truncated PNG) |
| SVG | Shown through `<img>`, where browsers never run scripts or fetch external resources. Source view, with a note when the file contains scripts or event handlers | E2E (hostile SVG with `onload`, `<script>` and a remote `<image>`: nothing runs, no request leaves) |
| Plain text, logs, source code, SQL | CodeMirror 6, read-only: line numbers, syntax colours from design tokens, search (⌘F/Ctrl+F inside the view), wrap toggle | E2E (TypeScript, Windows-1252 text) |
| Markdown | Preview (GitHub-flavoured: tables, task lists) and Source. Raw HTML is skipped, links open with `noopener noreferrer`, remote images aren't loaded | E2E (script tag, remote image, table, task list) |
| JSON, YAML, XML | Tree and Raw views. Invalid files open on Raw with the error line highlighted and a message such as "Line 4, column 21: Trailing comma before “]”." | unit (parsers, tree), E2E (valid and invalid of each) |
| CSV, TSV | Virtualised grid: row numbers, sticky header, header-row toggle, rows/columns/delimiter/encoding. Warns about rows with a different column count and unclosed quotes | unit (delimiter detection, ragged rows), E2E (5,001 rows: fewer than 200 rows in the DOM) |

Formats without a viewer keep the Phase 2 placeholder, which names the phase that brings one.

### Accessibility

- Data trees follow the WAI-ARIA tree pattern: one tab stop, ↑/↓, →/← to expand, collapse or
  move to the parent, Home/End, `*` to expand siblings. Large arrays show 500 children at a time.
- The CSV grid exposes `aria-rowcount` and `aria-colcount`, so screen readers report the full size
  even though only visible rows are in the DOM.
- Viewer toolbars are labelled toolbars with pressed states on toggles. axe is clean on the JSON
  tree view.
- Syntax colours are new tokens (`syntax-keyword`, `-string`, `-number`, `-property`, `-tag`),
  each at least 4.5:1 against both surfaces in both themes (lowest: 4.93).

## Safety

- No file content is ever run. HTML inside Markdown is dropped. SVG only renders as an image. PDF.js
  runs with XFA off, in its worker, and Crate does not run PDF scripts.
- Opening a file never contacts another site: PDF.js fonts, CMaps, WASM decoders and ICC profiles
  are copied from the `pdfjs-dist` package into `public/vendor/pdfjs/` at build time and served by
  Crate. No CDN is involved.
- YAML aliases are expanded at most 100 times, which stops "billion laughs" files.
- XML is parsed with `DOMParser`, which does not fetch external entities or DTDs.

## Text handling

- Files are decoded as UTF-8 (BOM stripped) or UTF-16 with a BOM. If strict UTF-8 fails, they're
  shown as Windows-1252 with a notice rather than with replacement characters.
- Detection now also treats legacy 8-bit text as text (no NUL bytes, only bytes Windows-1252
  defines, under 1% control characters). Before, such files were labelled "File".
- Text-based viewers show the first 10 MB of a larger file, with a notice. JSON, YAML and XML over
  that size open in Raw only, because a cut-off file can't be parsed.

## Deliberate limits

- **No text selection or search in PDFs yet.** Pages are images on canvas. Planned with the
  large-file pass in Phase 5.
- **No password-protected PDF in the test corpus.** No local tool here can make one (no qpdf,
  mutool or Ghostscript), so the password form has not been exercised end to end.
- **Tested in Chromium only.** The Playwright suite runs Chromium (desktop and Pixel 7). Safari and
  Firefox, and WebKit inside Tauri, are part of Phase 6 and Phase 8.
- **No drag-to-move inside the library** (see Phase 2 notes). It isn't part of this phase.

## Checks

`npm run check`: lint, typecheck, 157 unit tests, static build and 49 Playwright tests, all passing.
