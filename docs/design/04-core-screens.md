# Core screen specifications

Each spec lists purpose, layout, primary actions, states, keyboard and responsive behaviour. Every
control listed must work when shipped; anything not yet built is hidden, or labelled "Coming later".

## 1. Home (`/app`)

- **Purpose:** first action in under 5 seconds: open a file or return to recent work.
- **Layout:** page title "Home" (20px). Drop zone row (full width, 120px, dashed `--border`, "Drop files or press ⌘O").
  Below: "Continue" (last 4 opened, with position restored, e.g. "Page 12 of 48"), then Recent (list, 10 rows), Starred.
- **Empty state (first run):** drop zone grows to 280px, three buttons: Open files, New document, New spreadsheet.
  One line explaining local storage. No fake sample files are added automatically; "Load sample files" is an explicit button that imports a real bundled corpus.
- **States:** importing (per-file progress row with cancel), import failed (reason + "Show details").

## 2. Library (`/app/library`)

- **Toolbar (40px):** search field (filters live as you type, `/` focuses), type filter chips, sort menu (Name, Type, Size, Modified, Opened; asc/desc), view toggle (List/Grid), "Import" primary button.
- **List view:** columns: [glyph] Name · Kind · Size (right-aligned, tabular) · Modified · Location (Browser / Linked folder / Mac). 32px rows, sticky header, virtualised beyond 200 rows. Click header to sort.
- **Grid view:** 160px tiles; real thumbnail for images/PDF page 1, format glyph otherwise; name 2 lines max.
- **Selection:** click, ⇧click range, ⌘click toggle, ⌘A, arrow keys. Bulk bar slides in at bottom: Star, Move, Duplicate, Download, Move to Trash.
- **Context menu:** Open, Open in new tab, Rename (F2 / Enter on macOS), Duplicate, Move to…, Star, Download, Show details, Move to Trash.
- **No results:** "No files match "invoice" in Spreadsheets" + Clear filters.

## 3. Import overlay

- Dragging files anywhere over the window shows a full-window overlay ("Drop to add 3 files to Library").
- Each file is size-checked, signature-sniffed and hashed. Results: Added · Duplicate (offer Keep both / Skip) · Unsupported (still stored, opens in "Info only" view) · Too large (limit shown).

## 4. Inspector (⌘I)

Name (editable), format + family glyph, support labels (`View` `Edit` `Export`), size, created/modified/opened,
where it is stored, SHA-256 (copyable), known limitations for this format, Star, Reveal in Finder (macOS).

## 5. Command palette (⌘K)

640px wide, centered at 20% from top, `shadow-3`. Sections: Files (fuzzy by name), Commands, Settings.
Each row shows the shortcut. Enter runs, ⌘Enter opens in new tab, Esc closes. Empty query shows recent files and top commands.

## 6. Spreadsheet Studio (xlsx, xls, ods, csv)

- **Layout:** formula/value bar (cell ref in Geist Mono + value), grid, sheet tabs at the bottom, status bar (Sum / Count / Avg of selection).
- **Grid:** 24px rows, 11px column headers, frozen header row toggle, resizable columns/rows, virtualised both axes.
- **Edit (Phase 4):** type to replace, Enter/Tab move, F2 edit in place, ⌘Z/⌘⇧Z, sort & filter by column.
- **Fidelity banner:** when the workbook has features Crate does not preserve (formulas shown as cached values, charts, pivot tables, macros, conditional formats), a `--warn` banner lists them before the first edit and on export: "Saving as XLSX will keep values and basic formats. Charts (2) and pivot tables (1) will be removed." The user must confirm.

## 7. Document Studio (Crate docs, docx, odt, md, txt)

- **Crate docs:** 720px reading column on white, 16/26 Geist; floating format toolbar on selection; `/` block menu (headings, lists, table, link, divider). Autosave every edit with status "Saving… / Saved / Couldn't save: Retry".
- **DOCX/ODT import:** opens as read-only preview with a bar: "Preview. Make an editable Crate copy" (lists what conversion drops: tracked changes, comments, headers/footers, complex layout).
- **Export:** Markdown, HTML, DOCX (structure-level), TXT.

## 8. PDF Studio

Thumbnail rail (toggle), continuous pages, zoom (Fit width, Fit page, 50–400%), page field "12 / 48",
text search with hit count and next/prev, rotate view. Password-protected PDFs: prompt locally; never stored.

## 9. Developer Studio (json, xml, yaml, sql, log, md, source)

CodeMirror editor with line numbers, search/replace, fold; for JSON/YAML/XML a Tree / Raw toggle, Format,
Validate (errors listed with line:col, clicking jumps), Copy path (`$.items[3].sku`). Files over 5 MB open
read-only with a notice; logs over 50 MB open in a tail/paged view. Nothing is executed.

## 10. Presentation Studio (pptx, odp) — view only

Slide rail, slide canvas at 16:9, Present (full screen, arrow keys, Esc), and a "Text outline" tab
showing extracted text per slide as a reliable fallback when rendering is imperfect.

## 11. Media & archives

Images (fit / 1:1, zoom, EXIF summary), SVG rendered only as `<img>` from a sanitised blob, audio/video with
native controls and a codec-unsupported state, ZIP listing (name, size, ratio) with per-file "Extract to Library" under size/count/ratio limits.

## 12. Settings

Appearance (Light / Dark / System, density), Storage (real usage, persistence status, export all, delete all),
Shortcuts (list, searchable), Formats (the registry table with honest labels), About & licences.

## Cross-cutting states

| State | Pattern |
|---|---|
| Loading | Skeleton of the real layout after 150ms; determinate progress for imports and large parses, with Cancel |
| Empty | One sentence + one useful action |
| Error | What happened, why if known, what to do: "This XLSX is password protected. Crate can't open encrypted workbooks yet." |
| Unsaved | Dot in tab, title "Edited", close prompts Save / Discard / Cancel |
| Destructive | Move to Trash with Undo toast (8s); Delete forever requires confirm dialog naming the count |

## Responsive behaviour

| Width | Behaviour |
|---|---|
| ≥1280 | Sidebar + main + optional inspector |
| 1024–1279 | Inspector becomes overlay sheet |
| 768–1023 | Sidebar collapses to 52px rail; tabs scroll horizontally |
| <768 | Single column; sidebar is a drawer; tabs become a "3 open" switcher; studios go view-first (editing grids limited to value edits) |

## macOS specifics

Native menu bar (File, Edit, View, Go, Window, Help) mirroring palette commands; ⌘O/⌘S/⌘W/⌘, conventions;
titlebar with inset traffic lights and draggable region; Finder drag-in; "Reveal in Finder"; native save
dialog for Export. Vibrancy is not used (keeps visual parity with web).
