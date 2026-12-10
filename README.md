# Crate

Everything in one workspace: a local-first file workspace for web and macOS.

**Status:** Phase 8 (quality and release) done, except the [release checklist](docs/release/release-checklist.md) sign-off: tested in Chromium and WebKit, with a [security review](docs/release/security-review.md), an [accessibility audit](docs/release/accessibility-audit.md) and a [release process](docs/release/release-process.md). Phase 7 (optional cloud) is a [cost plan](docs/architecture/phase-7-cloud-plan.md) waiting for approval; nothing in Crate uses the network. Phase 6 (macOS app) built: a Tauri app around the same web build, with the library in SQLite and files on disk, native Open and Save dialogs, Finder drops and a menu bar (not yet checked end to end by hand; see the Phase 6 notes). Phase 5 (more formats) complete: approximate PowerPoint slide preview with thumbnails, present mode and an exact text outline; ZIP listing with safe extraction; audio and video in the browser's own player; a large-file performance pass. Phase 4 (local editing) complete: edit text, CSV and Crate documents with autosave, crash recovery and conflict protection; edit copies of workbooks; convert and export Word, Markdown and Excel files. Import files by picker, drop or paste; organise them in folders;
search, sort, filter, star, rename, move, duplicate, download, trash and restore. Open PDFs, images, SVG,
text and code, Markdown, JSON/YAML/XML (with a tree), CSV/TSV, workbooks and Word files. Files are never
executed, and everything stays in the browser (IndexedDB + OPFS).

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

## Docs

- [Master brief](docs/product/master-brief.md) (source of truth)
- [Phase 1 notes](docs/architecture/phase-1.md) · [Phase 2 notes](docs/architecture/phase-2.md) · [Phase 3 notes](docs/architecture/phase-3.md) · [Phase 4 notes](docs/architecture/phase-4.md) · [Phase 5 notes](docs/architecture/phase-5.md) · [Phase 6 notes](docs/architecture/phase-6.md) · [PPTX spike](docs/architecture/spikes/pptx-viewing.md)
- [Accretion analysis](docs/design/01-accretion-analysis.md) · [Directions](docs/design/02-visual-directions.md) · [Tokens](docs/design/03-design-tokens.md) · [Core screens](docs/design/04-core-screens.md)
- [Sitemap and IA](docs/product/sitemap-and-ia.md) · [Roadmap](docs/product/roadmap.md)
- [Risks and library evaluation](docs/architecture/risks-and-library-evaluation.md) · [Decision log](docs/decisions/README.md)
