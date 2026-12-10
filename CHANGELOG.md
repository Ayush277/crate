# Changelog

## 0.1.0 (unreleased; release checklist pending sign-off)

The first complete local-first build: Phases 1–8 of the roadmap.

**Workspace:** app shell with tabs, command palette, keyboard shortcuts, light and dark themes, and density settings. A local library with folders, search, filters, sorting, stars, recent files, trash and drag-and-drop import. Files are identified by their bytes, not their names.

**Viewing:** PDF, images (PNG, JPEG, WebP, GIF, SVG as an image), text and code, Markdown, JSON, YAML, XML, CSV and TSV, Word documents, Excel and other spreadsheets, PowerPoint decks (approximate preview and outline with notes), ZIP archives, audio and video the browser can play.

**Editing:** text and code, CSV, spreadsheets (as an edited copy), and Crate documents with export to Word and Markdown. Autosave, recovery of unsaved changes after a crash, and never overwriting a save made in another tab.

**Mac app:** the same app in a native window, with the library on disk (SQLite and plain files), native Open and Save dialogs, Finder drag-in and a menu bar. Ad-hoc signed; not notarised.

**Optional cloud:** a cost plan only; nothing is built and nothing uses the network.

**Quality (Phase 8):**
- Tested in WebKit (Safari) as well as Chromium; Firefox in CI.
- Fixed: imports failed in Safari private windows (bytes are now stored as ArrayBuffers; libraries from earlier builds still open).
- Fixed: opening a file in a second tab while the first had unsaved edits offered those live edits as "recovered" changes.
- Fixed: after renaming in Safari, focus was lost instead of returning to the file.
- A Content Security Policy for the website; document export parses HTML in an inert document.
- Security review, accessibility audit, release process and checklist.

Known limits are listed in each phase's notes under `docs/architecture/`.
