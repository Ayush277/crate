<p align="center">
  <img src="docs/assets/crate-banner.svg" alt="Crate: everything in one workspace. Local-first, for web and macOS." width="880">
</p>

<p align="center">
  <b>All your files, opened and edited in one place.</b><br>
  Spreadsheets, documents, slides, PDFs and data files in one calm workspace.<br>
  Your files stay on your device: nothing is uploaded, and no account is needed.
</p>

<p align="center">
  <img alt="Local-first" src="https://img.shields.io/badge/local--first-no%20uploads-2747D9?style=flat-square">
  <img alt="No account" src="https://img.shields.io/badge/account-not%20needed-111113?style=flat-square">
  <img alt="Web and macOS" src="https://img.shields.io/badge/web%20%2B%20macOS-Next.js%20%C2%B7%20Tauri-111113?style=flat-square">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-2747D9?style=flat-square">
</p>

<p align="center">
  <a href="#run-it">Run it</a> ·
  <a href="docs/product/master-brief.md">Master brief</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/decisions/README.md">Decisions</a>
</p>

---

## A studio for each kind of file

| Studio | What you can do |
|---|---|
| 📊 **Spreadsheets** | Edit .xlsx and .csv (and open .xls and .ods) with a formatting bar like Excel's: fonts, colours, borders, alignment, conditional formatting, drop-downs, checkboxes, emoji, frozen panes, pivot summaries and 141 formula functions, including references across sheets. |
| 📄 **PDFs** | Read and annotate: pen, marker, highlighter, shapes, text, sticky notes and **signatures** (draw, type or upload). Save them into the PDF itself, or rearrange, split and merge pages. |
| 📝 **Documents** | Write in Crate's own editor, view Word files, and convert or export Word, Markdown and Excel files. |
| 🖼️ **Slides and media** | Preview PowerPoint decks (an approximate layout) with thumbnails and present mode; play audio and video; view images and SVG safely. |
| 🧾 **Data and code** | JSON, YAML and XML with a tree view, source code as plain text, ZIP archives listed and extracted safely. |

Every studio says what it can't keep before you save or export. The full list is in the [format registry](packages/file-core/src/formats.ts), which the website's format plan is built from.

## Calm by design

- **Local-first.** Files live in your browser (IndexedDB and OPFS) or, in the Mac app, on disk. Nothing in Crate uses the network.
- **Files are untrusted.** Nothing inside a file is ever run: no scripts in PDFs or SVGs, no macros, no remote images.
- **Honest labels.** Nothing is marked available until it has been tested on real files, and anything that isn't kept is listed.
- **Made for focus.** Tabs, side-by-side files, focus mode, a command palette (⌘K), keyboard shortcuts for everything, light and dark themes, and names on every tool when you hover.

## Run it

Requires Node 22.18+ (24 recommended, see `.nvmrc`).

```bash
npm install
npm run dev          # http://localhost:3100  (marketing at /, app at /app/)
```

The Mac app needs Rust (stable) and the Xcode command line tools as well:

```bash
npm run desktop:dev     # debug window with hot reload
npm run desktop:build   # Crate.app and a .dmg in apps/desktop/src-tauri/target/release/bundle
```

## Check it

```bash
npm run check        # lint, typecheck, unit tests, static build, end-to-end tests (Chromium)
npm run e2e:matrix   # the same end-to-end tests in WebKit, Firefox and iPhone layouts
```

Individual steps: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`.
The first end-to-end run needs a browser: `npx playwright install chromium` (inside `apps/web`).

## Layout

```
apps/web                 Next.js app, static export (out/) for web and, later, Tauri
  app/                   Routes: / marketing, /formats, /shortcuts, /open-source, /app/* workspace
  src/components/shell   App shell: sidebar, title bar, tabs, palette, shortcuts
  src/components/library Library state, import, file list, details panel, dialogs, views
  src/lib                Prefs, shortcut registry, tabs reducer, places, licences
  src/lib/library        Storage (IndexedDB/OPFS), import pipeline, pure library operations
  e2e/                   Playwright tests (run against the static export)
packages/file-core       Format registry, content sniffing, naming rules, record schemas (no DOM)
packages/design-system   Tokens (src/tokens.ts → generated tokens.css), Tailwind v4 theme
packages/ui              Primitives: Button, Menu, Dialog, Tooltip, Segmented, Toast, CommandPalette…
docs/                    Product, design, architecture and decision records
```

Design tokens are edited in `packages/design-system/src/tokens.ts`; run
`npm run tokens -w @crate/design-system` to regenerate the CSS. A test fails if they drift, and
every text/background pair is checked for WCAG AA contrast in both themes.

## Project status

**Status:** Phase 8 (quality and release) done, except the [release checklist](docs/release/release-checklist.md) sign-off: tested in Chromium and WebKit, with a [security review](docs/release/security-review.md), an [accessibility audit](docs/release/accessibility-audit.md) and a [release process](docs/release/release-process.md). Phase 7 (optional cloud) is a [cost plan](docs/architecture/phase-7-cloud-plan.md) waiting for approval; nothing in Crate uses the network. Phase 6 (macOS app) built: a Tauri app around the same web build, with the library in SQLite and files on disk, native Open and Save dialogs, Finder drops and a menu bar (not yet checked end to end by hand; see the Phase 6 notes). Phase 5 (more formats) complete: approximate PowerPoint slide preview with thumbnails, present mode and an exact text outline; ZIP listing with safe extraction; audio and video in the browser's own player; a large-file performance pass. Phase 4 (local editing) complete: edit text, CSV and Crate documents with autosave, crash recovery and conflict protection; edit copies of workbooks; convert and export Word, Markdown and Excel files. Import files by picker, drop or paste; organise them in folders;
search, sort, filter, star, rename, move, duplicate, download, trash and restore. Open PDFs, images, SVG,
text and code, Markdown, JSON/YAML/XML (with a tree), CSV/TSV, workbooks and Word files. Files are never
executed, and everything stays in the browser (IndexedDB + OPFS).

## Docs

- [Master brief](docs/product/master-brief.md) (source of truth)
- [Phase 1 notes](docs/architecture/phase-1.md) · [Phase 2 notes](docs/architecture/phase-2.md) · [Phase 3 notes](docs/architecture/phase-3.md) · [Phase 4 notes](docs/architecture/phase-4.md) · [Phase 5 notes](docs/architecture/phase-5.md) · [Phase 6 notes](docs/architecture/phase-6.md) · [PPTX spike](docs/architecture/spikes/pptx-viewing.md)
- [Accretion analysis](docs/design/01-accretion-analysis.md) · [Directions](docs/design/02-visual-directions.md) · [Tokens](docs/design/03-design-tokens.md) · [Core screens](docs/design/04-core-screens.md)
- [Sitemap and IA](docs/product/sitemap-and-ia.md) · [Roadmap](docs/product/roadmap.md)
- [Risks and library evaluation](docs/architecture/risks-and-library-evaluation.md) · [Decision log](docs/decisions/README.md)

---

<p align="center">
  <img src="docs/assets/crate-icon.gif" alt="" width="56"><br>
  Built by <a href="https://github.com/Ayush277"><b>Ayush K</b></a> ·
  <a href="https://ayushkdev.vercel.app/">Portfolio</a> ·
  <a href="https://www.linkedin.com/in/ayushkumar277">LinkedIn</a> ·
  <a href="https://www.instagram.com/ayushkr.27/">Instagram</a> ·
  <a href="https://leetcode.com/u/Happy277/">LeetCode</a>
</p>
