<p align="center">
  <img src="docs/assets/crate-banner.svg" alt="Crate: everything in one workspace. Local-first, for web and macOS." width="880">
</p>

<p align="center">
  <b>All your files, opened and edited in one place.</b><br>
  Spreadsheets, documents, slides, PDFs and data files in one calm workspace.<br>
  Your files stay on your device: nothing is uploaded. Free: try two files with no account, or sign up free with Google for everything.<br>
  <b><a href="https://cratefiles.vercel.app">Try it at cratefiles.vercel.app</a></b>
</p>

<p align="center">
  <img alt="Local-first" src="https://img.shields.io/badge/local--first-no%20uploads-2747D9?style=flat-square">
  <img alt="Account optional, Google sign-in" src="https://img.shields.io/badge/account-optional%20(Google)-111113?style=flat-square">
  <img alt="Web and macOS" src="https://img.shields.io/badge/web%20%2B%20macOS-Next.js%20%C2%B7%20Tauri-111113?style=flat-square">
  <img alt="Live editing, end-to-end encrypted" src="https://img.shields.io/badge/live%20editing-end--to--end%20encrypted-2747D9?style=flat-square">
  <img alt="English, Hindi, Spanish, French" src="https://img.shields.io/badge/languages-EN%20%C2%B7%20HI%20%C2%B7%20ES%20%C2%B7%20FR-111113?style=flat-square">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-2747D9?style=flat-square">
</p>

<p align="center">
  <a href="https://cratefiles.vercel.app">Live site</a> ·
  <a href="#run-it">Run it</a> ·
  <a href="docs/product/master-brief.md">Master brief</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/decisions/README.md">Decisions</a> ·
  <a href="https://cratefiles.vercel.app/privacy/">Privacy</a>
</p>

---

## A studio for each kind of file

| Studio | What you can do |
|---|---|
| 📊 **Spreadsheets** | Edit .xlsx and .csv (and open .xls and .ods) with a formatting bar like Excel's: fonts, colours, borders, alignment, conditional formatting, drop-downs, checkboxes, emoji, frozen panes, pivot summaries and 141 formula functions, including references across sheets. |
| 📄 **PDFs** | Read and annotate: pen, marker, highlighter, shapes, text, sticky notes and **signatures** (draw, type or upload). Save them into the PDF itself, fill in forms, compress, rearrange, split and merge pages, or turn a PDF into **Word**, a Crate document or text (scanned pages are read with OCR). |
| 📝 **Documents** | Write in Crate's own editor or edit Word files in place, with spell check, and **print or save as PDF**. Convert or export Word, Markdown and Excel files. Markdown notes have a live preview. |
| 🖼️ **Slides and media** | Preview PowerPoint decks (an approximate layout) with thumbnails and present mode; play audio and video; view images and SVG safely. |
| 🧾 **Data and code** | JSON, YAML and XML with a tree view, source code as plain text, ZIP archives listed and extracted safely. |

## Work with your files

- **Search inside files.** ⌘K and Library search find the words in PDFs, Word files, sheets, slides, notes and data files, with a snippet and the page. Scanned pages and photos are read with OCR, on your device.
- **Ask your files.** Answers with the passages they came from, and Extract to spreadsheet, using your own Claude API key or a model on your own computer (Ollama). Off until you choose one.
- **Share a link.** A read-only copy of a file packed into the link itself (the part after `#`), so nothing is uploaded. Signed in, you can make a short link instead: the file is encrypted on your device first, the key stays in the link, and you can delete it any time.
- **Edit together, live.** Crate documents, Markdown and text files can be edited by several people at once, with everyone's cursor and name. Send an edit link or a view-only link from the file's **Live** button. Changes are encrypted on each device with a key that only travels in the link, so the relay that passes them on can't read them, and it refuses changes from view-only links. Everyone keeps their own copy, offline edits merge on reconnecting, and the owner can stop sharing for everyone. See [the relay](apps/relay/README.md).
- **Your language.** Menus, navigation, the library and settings in English, हिन्दी (Hindi), Español or Français. Settings → Appearance → Language.

Every studio says what it can't keep before you save or export. The full list is in the [format registry](packages/file-core/src/formats.ts), which the website's format plan is built from.

## Calm by design

- **Local-first.** Files live in your browser (IndexedDB and OPFS) or, in the Mac app, on disk. Crate sends nothing unless you choose to: Ask with Claude sends passages to Anthropic, and a live file sends its encrypted changes to the relay you picked.
- **Files are untrusted.** Nothing inside a file is ever run: no scripts in PDFs or SVGs, no macros, no remote images.
- **Honest labels.** Nothing is marked available until it has been tested on real files, and anything that isn't kept is listed.
- **Made for focus.** Tabs you can pin and group, side-by-side files, an Archive for old files, focus mode, a command palette (⌘K), keyboard shortcuts for everything, light and dark themes, and names on every tool when you hover.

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

## Edit together

Live editing needs a relay, a small server that passes encrypted changes between people. The website uses a shared one, filled in for you. To run your own on one computer:

```bash
npm run relay        # ws://localhost:8787
```

Then in Crate open **Team**, put `ws://localhost:8787` in Relay and choose **Check and save**. For a team, host `apps/relay` anywhere that runs Node 22.18+ with WebSockets behind HTTPS, and use its `wss://` address. Settings are in [apps/relay/README.md](apps/relay/README.md).

## Accounts (optional)

The [live site](https://cratefiles.vercel.app) has accounts turned on: **Continue with Google** on the Account page signs you up or in, and without an account you can open two files. Deleting your account removes your profile, pictures, feedback and short links. What's stored, and where, is in the [privacy policy](https://cratefiles.vercel.app/privacy/).

A copy of Crate without an account service works fully with no account. A copy with one adds **Sign in with Google** and a guest mode: two files without signing up, everything after a free sign-up (and a nudge to star the repo). Signed-in people also get **short share links**, encrypted before they are stored. Accounts give a profile (name, what you do, organisation, bio, website and a picture or animated GIF) shown in the title bar, sidebar, website header, feedback and live editing, plus public star-and-comment feedback for people with a picture. Files are never uploaded to the account and AI keys stay on each device. It runs on Supabase's free plan; [docs/setup/accounts.md](docs/setup/accounts.md) walks through the setup, and the database rules in [supabase/migrations](supabase/migrations) are tested with `npx vitest run supabase`.

## Check it

```bash
npm run check        # lint, typecheck, unit tests, static build, end-to-end tests (Chromium)
npm run e2e:matrix   # the same end-to-end tests in WebKit, Firefox and iPhone layouts
```

Individual steps: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`.
The first end-to-end run needs a browser: `npx playwright install chromium` (inside `apps/web`).

## Layout

```
apps/web                 Next.js app, static export (out/) for web and the Mac app
  app/                   Routes: / marketing, /formats, /pricing, /shortcuts, /open-source, /app/* workspace
  src/components/shell   App shell: sidebar, title bar, tabs, palette, shortcuts
  src/components/library Library state, import, file list, details panel, dialogs, views
  src/components/live    Live editing: start and join, live bar, Team page
  src/components/account Sign-in, profile page, avatars, feedback dialog and website feedback
  src/lib                Prefs, shortcut registry, tabs reducer, places, licences, print
  src/lib/live           Live editing: keys and invite links, encrypted Yjs provider, rooms
  src/lib/account        Account service config, profile and feedback rules, Supabase calls
  src/lib/i18n           App languages: Hindi, Spanish, French
  src/lib/search         Text reading and OCR for search inside files
  src/lib/library        Storage (IndexedDB/OPFS), import pipeline, pure library operations
  e2e/                   Playwright tests (run against the static export)
apps/relay               Relay for live editing (Node + ws): stores and forwards encrypted changes
apps/desktop             Tauri 2 Mac app around the web build
supabase/                Optional account service: database migration and its tests
packages/file-core       Format registry, content sniffing, naming rules, record schemas (no DOM)
packages/design-system   Tokens (src/tokens.ts → generated tokens.css), Tailwind v4 theme
packages/ui              Primitives: Button, Menu, Dialog, Tooltip, Segmented, Toast, CommandPalette…
docs/                    Product, design, architecture and decision records
```

Design tokens are edited in `packages/design-system/src/tokens.ts`; run
`npm run tokens -w @crate/design-system` to regenerate the CSS. A test fails if they drift, and
every text/background pair is checked for WCAG AA contrast in both themes.

## Project status

**Latest:** live editing on Word, spreadsheets, PDFs and code, encrypted short share links, guest mode (two files, then sign up free), optional Google sign-in with profiles (GIF pictures too) and public feedback, live team editing with an end-to-end encrypted relay, app languages (Hindi, Spanish, French), print or save as PDF, PDF to Word with OCR, spell check, search inside files with OCR, Ask and Extract, PDF forms and compression, cross-sheet formulas and share links. See the [changelog](CHANGELOG.md). Accounts are live on the website (Google sign-in through Supabase's free plan), with a [privacy policy](https://cratefiles.vercel.app/privacy/). Live editing uses a shared relay on Render's free plan (it sleeps when idle, so the first connection can take up to a minute). Team spaces and sync are not built: they need hosted services and the Phase 7 cost plan.

**Status:** Phase 8 (quality and release) done, except the [release checklist](docs/release/release-checklist.md) sign-off: tested in Chromium and WebKit, with a [security review](docs/release/security-review.md), an [accessibility audit](docs/release/accessibility-audit.md) and a [release process](docs/release/release-process.md). Phase 7 (optional cloud) is a [cost plan](docs/architecture/phase-7-cloud-plan.md) waiting for approval. Phase 6 (macOS app) built: a Tauri app around the same web build, with the library in SQLite and files on disk, native Open and Save dialogs, Finder drops and a menu bar (not yet checked end to end by hand; see the Phase 6 notes). Phase 5 (more formats) complete: approximate PowerPoint slide preview with thumbnails, present mode and an exact text outline; ZIP listing with safe extraction; audio and video in the browser's own player; a large-file performance pass. Phase 4 (local editing) complete: edit text, CSV and Crate documents with autosave, crash recovery and conflict protection; edit copies of workbooks; convert and export Word, Markdown and Excel files. Import files by picker, drop or paste; organise them in folders;
search, sort, filter, star, rename, move, duplicate, download, trash and restore. Open PDFs, images, SVG,
text and code, Markdown, JSON/YAML/XML (with a tree), CSV/TSV, workbooks and Word files. Files are never
executed, and everything stays in the browser (IndexedDB + OPFS).

## Docs

- [Master brief](docs/product/master-brief.md) (source of truth)
- [Upgrades notes](docs/architecture/upgrades-p0.md) (annotations, PDF tools, convert, live editing, languages) · [Relay](apps/relay/README.md)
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
  <a href="https://x.com/Ayush277kr">X</a>
</p>
