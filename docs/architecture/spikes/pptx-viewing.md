# Spike: viewing PowerPoint (.pptx) in the browser

10 Dec 2026, Phase 5. Question: which free library can show .pptx slides in Crate, safely, with honest fidelity?

## Method

- Test decks:
  - **python-pptx 1.0.2:** a 6-slide 4:3 deck with title, nested bullets, a table, a picture, a filled rounded rectangle, a grouped oval, coloured 32 pt bold text, speaker notes, a column chart, a hidden slide, and the text `<script>alert(1)</script>`. Also a 200-slide 16:9 deck.
  - **PptxGenJS 4.0.1:** a widescreen deck with a slide background colour, numbered bullets, an outlined ellipse, a styled table and a pie chart.
- Hostile or broken files:
  - a hyperlink to `javascript:alert(2)`
  - a picture linked to an external URL instead of embedded
  - a deck truncated to 20 KB
  - a ZIP with no presentation in it
- Each library was bundled with esbuild and run in Chromium (Playwright). For each run I recorded slide count, time, page errors, dialogs, network requests, the `href`s and image sources it produced, and a screenshot.
- Not tested:
  - decks saved by PowerPoint, Keynote or LibreOffice (none available here; LibreOffice is not installed)
  - real-world fonts, SmartArt, video or animations

## Candidates

| Library | Licence | Minified size | Result |
|---|---|---|---|
| **@jvmr/pptx-to-html 1.1.3** | MIT | 162 KB | Best fidelity: bullets and numbering, table styles, grouped shapes, theme text colours, charts (column, pie). Escapes all text; only embedded images, as data URLs; never outputs links. No network requests. 200 slides in 0.18 s. Clear error for a damaged ZIP |
| pptx-viewer 0.2.2 | MIT | 97 KB | Missing bullets, grouped shapes and theme text colours. **Writes `javascript:` hyperlinks into real `<a href>`**, so clicking would run script. Rejected |
| pptx-preview 1.0.7 | ISC | 1.36 MB | No source repository published. Bundles ECharts. Added a chart title ("图表标题") that isn't in the file. Rejected |
| pptxtojson 3.0.2 | MIT | 447 KB | Parser only: returns positions plus HTML strings, so Crate would have to write the renderer itself. Kept as a fallback option |
| pptx2html, pptx-parser | MIT / ISC | — | Unmaintained; jQuery and old JSZip. Not tried |

## Issues found in the chosen library, and how Crate handles them

1. **Slide backgrounds were hidden.** The background layer uses `z-index:-1` without a stacking context. Fixed in Crate's frame CSS with `isolation: isolate`.
2. **The wrapper is always 960 × 540 unless a size is given.** Crate passes the deck's own size, read from `presentation.xml`.
3. **A ZIP without slides returns zero slides, not an error.** Crate reports "This file has no slides" itself.
4. **Its Node path (`domParserFactory` with xmldom) crashes** because it calls `querySelector`. Crate only uses it in the browser.
5. **Smaller gaps:** bullet markers ignore text colour; some table cell fills and bold runs are lost. The preview is labelled "Approximate".
6. **Risk: young, single-maintainer library** (first release Aug 2025, 6 versions). Version is pinned; it only produces HTML, so it can be replaced behind one function.

## Decision

- **Approximate preview:** @jvmr/pptx-to-html, pinned. Each slide's HTML is shown in an `<iframe sandbox>` (no scripts, opaque origin) with a CSP of `default-src 'none'; img-src data:; style-src 'unsafe-inline'`. Even if a future version emits a link or a remote `url()`, nothing can run or load.
- **Exact text outline:** Crate's own parser (JSZip + DOMParser). Reads slides in `presentation.xml` order; extracts titles, paragraphs with indent level, tables, speaker notes and hidden-slide flags, and counts pictures, charts and media. This is the accessible view and the fallback when the preview can't render a deck.
- **Not supported:** ODP (no maintained free renderer found), animations, transitions, embedded audio and video, SmartArt, and editing.
