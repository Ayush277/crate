# Decision log

| # | Decision | Status |
|---|---|---|
| 0001 | Visual direction A "Paper & Graphite", with file-family hues and keyboard-first model | **Accepted** (10 Dec 2026) |
| 0002 | Next.js static export (`output: 'export'`, trailing slashes); the app is client-rendered so one build runs on web and in Tauri | **Accepted**, implemented in Phase 1 |
| 0003 | Web storage: IndexedDB for metadata, OPFS for file bytes (IndexedDB Blobs as fallback); optional linked folder (Chromium) later | **Accepted**, implemented in Phase 2 (linked folder not yet) |
| 0004 | CodeMirror 6 over Monaco for Developer Studio (weight, Tauri compatibility) | **Accepted**, used read-only for viewers in Phase 3 |
| 0005 | SheetJS CE from cdn.sheetjs.com (pinned, ≥0.20) for all spreadsheet I/O; no Univer Pro | **Accepted**, xlsx 0.20.3 from cdn.sheetjs.com |
| 0006 | Tiptap MIT packages only; DOCX import Mammoth, export `docx` | **Accepted**, implemented in Phase 4 |
| 0007 | Geist + Geist Mono (OFL) self-hosted via the `geist` package; Lucide icons | **Accepted**, implemented in Phase 1 |
| 0008 | ~~Drizzle (not Prisma) for desktop SQLite~~ **No ORM:** `rusqlite` in Rust, with records stored as the same JSON the web app validates | **Accepted**, changed in Phase 6 |
| 0009 | ~~pnpm~~ **npm workspaces** without Turborepo until build times justify it (no global install needed) | **Accepted**, changed in Phase 1 |
| 0010 | Web tab shortcuts use ⌥/Alt because browsers reserve ⌘T/⌘W; native ⌘ mapping in Tauri | Accepted |
| 0011 | Two-key "G then …" sequences for navigation (safe in every browser) | Accepted |
| 0012 | Preferences in localStorage, validated with Zod; file metadata will use IndexedDB | Accepted |
| 0013 | Files and folders addressed by query string (`/app/file/?id=`) because the static export has no dynamic routes | Accepted |
| 0014 | Format is detected from content (first 4 KB) and the extension; the browser MIME type is informational only | Accepted |
| 0015 | PDF.js assets (worker, fonts, CMaps, WASM, ICC) are copied from `pdfjs-dist` into `public/vendor/pdfjs/` at build time; no CDN, so opening a file never contacts another site | Accepted |
| 0016 | SVG is rendered only through `<img>` (browsers run no scripts and load nothing external there) instead of sanitising markup into the DOM | Accepted |
| 0017 | Text viewers decode UTF-8/UTF-16 and fall back to Windows-1252 with a notice; they show at most the first 10 MB | Accepted |
| 0018 | Imported workbooks open read-only; editing makes a copy, because SheetJS CE can't write styles, charts or macros | Accepted |
| 0019 | Crate documents are `.cratedoc` JSON (`{format, version, content}`) holding the editor's document tree | Accepted |
| 0020 | Autosave writes a draft per change and saves after a pause; saves refuse to overwrite a newer version (conflict → copy) | Accepted |
| 0021 | PPTX preview with `@jvmr/pptx-to-html` (MIT, pinned), each slide in an `<iframe sandbox="">` with a CSP that allows only inline styles and `data:` images; the text outline comes from Crate's own parser, so it stays exact when the preview isn't. See the [spike](../architecture/spikes/pptx-viewing.md) | Accepted |
| 0022 | ZIP: Crate reads the central directory itself (Blob slices, so nothing is unpacked to list) and inflates single entries with `fflate`, stopping at the declared size and checking CRC-32. Unsafe paths, links, encrypted entries and likely bombs are never extracted | Accepted |
| 0023 | Audio and video use the browser's own `<audio>`/`<video>` with no transcoding, so support is exactly the browser's codecs | Accepted |
| 0024 | Large libraries: import updates reach the UI in 250 ms batches, the palette ranks matches itself and renders a capped number of files, and library rows are memoised. Virtualising the library list is deferred until libraries well past 5,000 files need it | Accepted |
| 0025 | The Mac app is a Tauri 2 shell around the static web build; platform differences sit behind `LibraryBackend` and `src/lib/desktop/` | Accepted |
| 0026 | The Mac app's page never names a file path: Open, Save and Finder drops hand it one-time tokens; only Crate's own commands are granted, with no shell, file system or HTTP plugins | Accepted |
| 0027 | Ad-hoc signing only; Developer ID signing and notarisation wait for the paid Apple Developer Program 💰 | Accepted |
| 0028 | Cloud features are not built until the [cost plan](../architecture/phase-7-cloud-plan.md) is approved. If they are, the recommended ₹0 start is Cloudflare R2 + Neon Postgres + an API on Workers, which replaces the brief's Express API | Proposed |
| 0029 | Everyday checks run Chromium; WebKit, Firefox and iPhone layouts run as `e2e:matrix` and in CI. Firefox runs only in CI because it doesn't start on the macOS 27 build machine | Accepted |
| 0030 | The website gets its Content Security Policy from a meta tag, allowing inline scripts (Next.js boot data) but nothing from or to other sites | Accepted |
| 0031 | Library bytes in IndexedDB are ArrayBuffers, not Blobs (Safari private windows refuse Blobs); drafts record their tab so recovery ignores drafts from tabs still open | Accepted |
| 0032 | One version number for the whole repo, held in `version.ts` and enforced by a test | Accepted |
| 0033 | PDF annotations live beside the PDF (IndexedDB store `annotations` on the web, an SQLite table on the Mac), keyed by file id, in page points at scale 1 with the page's rotation applied, so they stay aligned at any zoom. The PDF itself is never changed | Accepted |
| 0034 | Annotated copies are written with `@cantoo/pdf-lib` (MIT, pinned; a maintained fork of pdf-lib). Notes become PDF comments; text Helvetica can't draw becomes a comment rather than "?" characters | Accepted |
| 0035 | "New" asks for a name and a folder. It makes only formats Crate can open and edit: Crate document, Excel workbook, text, Markdown and JSON. No new presentations, since Crate can't edit them | Accepted |
| 0036 | Focus mode hides the sidebar, title bar, tabs and details for the open file; full screen uses the browser's Fullscreen API or the Mac window, and is offered only where it works | Accepted |
| 0037 | PDF tools (rearrange, turn, remove, extract, split, merge) use `@cantoo/pdf-lib` and always write new files beside the original. No compression, unlocking or OCR: Crate can't do them well locally, so they aren't offered | Accepted |
| 0038 | Convert… runs on the device and offers only conversions Crate performs (`lib/convert/convert.ts`): spreadsheets ↔ XLSX/ODS/CSV/TSV and to JSON; JSON ↔ YAML, JSON → CSV; Word, Markdown and text ↔ Crate documents, Markdown, HTML and text; images → PNG/JPEG/WebP (WebP only where the browser can write it) and PDF; PDF → page images and text. No document → PDF (it needs a layout engine Crate doesn't have) and no OCR | Accepted |
| 0039 | The assistant pane is manual: Crate has no AI built in, connects to no provider and sends nothing. Provider buttons are plain links that open in the browser; the user copies the prompt (shown in full first) and pastes the answer back. Provider sites are never embedded. A real integration would need a paid API key or provider approval, so it waits for a decision | Accepted |
| 0040 | Drive connections start as connected folders: any folder on the computer, read-only (File System Access API in Chromium browsers; Rust commands in the Mac app, addressed by connection id and path segments, never following links or leaving the folder). Cloud drives are reached through the folder their own desktop app syncs. Signing in to Google Drive, Dropbox or OneDrive directly needs Crate registered with each provider (and a paid security review for Google Drive's full-access scope), so it isn't built | Accepted |
| 0041 | No accounts. Settings → Account & sync says what is stored where and that sync needs the Phase 7 plan approved first; no sign-in screen or button exists until a real backend does | Accepted |
| 0042 | Annotations can be written into the PDF itself ("Save to this PDF", after a confirmation that they become permanent); Crate's stored annotation list is then cleared so marks aren't drawn twice. Saving a marked-up copy is still offered. Text selection uses pdf.js's own text layer | Accepted |
| 0043 | Spreadsheet formulas are recalculated by a small engine written for Crate (`lib/sheets/formula.ts`): references, ranges, operators and ~35 common functions. Formulas it can't calculate (other sheets, names, unlisted functions) keep their last result rather than guessing. Full engines were rejected: HyperFormula is GPL or paid; formula.js and similar are incomplete without a dependency graph. Inserting or deleting rows and columns moves references, as spreadsheets do | Accepted |
| 0044 | Word files can be edited in place by rebuilding them from the document editor (Mammoth in, `docx` out). Because that drops Word-only layout, the person is told exactly what is lost and offered "Edit a copy" before the first edit | Accepted |
| 0045 | PowerPoint editing is text-only and surgical: only changed `a:p` paragraphs are rewritten inside the deck's XML (JSZip), so layout, media and animations stay byte-for-byte. Adding slides, moving shapes and creating notes pages aren't offered | Accepted |
| 0046 | Notes are real notes in each format: PDF sticky notes, Excel cell comments, and a `note` mark in Crate documents exported as Word comments. Right-click opens them; Shift+right-click keeps the browser menu in documents | Accepted |
| 0047 | The marketing site follows the Accretion reference's composition (floating nav, centred hero, full dark product frame, light-to-dark horizon, bento grid, sticky story, FAQ, oversized wordmark footer) with Crate's own copy, colour (blue, not orange), backdrop and product fragments. No logo strip, testimonials or metrics, because the brief forbids invented social proof | Accepted |
| 0048 | The assistant's Browser tab opens ChatGPT, Gemini or Claude (an https allowlist) in a Tauri child webview in the Mac app, which needs Tauri's `unstable` feature. The child webview has no IPC permissions and its pop-ups open in the default browser. Web builds can't frame these sites (they send `frame-ancestors`/`X-Frame-Options`), so they open in a window beside Crate. Supersedes 0039's "never embedded" | Accepted |
| 0049 | Pinned items and folder colours are preferences on the device (`prefs.pinned`, `prefs.folderColours`), not library data, capped at 20 pins | Accepted |
| 0050 | Side by side is a `with=` parameter on the file URL (up to three extra file ids), so it survives reloads and tabs without new storage | Accepted |
| 0051 | PDF bookmarks are kept per file in local storage and written as a PDF outline in exported copies | Accepted |
| 0052 | Slide duplicate, move and delete edit `presentation.xml`, relationships and content types directly; duplicates don't copy speaker notes. Spreadsheet charts are images, because SheetJS CE can't write charts into XLSX | Accepted |
| 0053 | Web builds dock AI sites in a popup window placed over the assistant panel, because every major AI chat site forbids framing; Crate can focus, re-place and close the window but not read it. No proxy or header-stripping, which would break sign-in and the sites' security | Accepted |
| 0054 | The PDF eraser cuts freehand strokes where it passes (`eraseAt` in file-core) and removes other marks whole; pieces get new ids so undo restores the original | Accepted |
| 0055 | Pointer motion runs from one listener (`PointerFx`) driving `data-spot`, `data-tilt`, `data-magnet` and `data-depth`, only for a fine pointer and never with reduced motion | Accepted |
| 0056 | Sign-in and pricing are shown as "Coming soon": a disabled Sign in and a Pricing page with no prices. No sign-in form exists until a backend does. Amends 0041 | Accepted |
| 0057 | Smooth scrolling uses Lenis (MIT): on the window for the website, and per scrolling panel in the app (`allowNestedScroll: "smooth"`), never for text fields, editors or iframes. The landing page preview is a small interactive replica with a scripted demo, not a recording | Accepted |
