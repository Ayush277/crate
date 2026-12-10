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
| 0008 | Drizzle (not Prisma) for desktop SQLite | Proposed |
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
