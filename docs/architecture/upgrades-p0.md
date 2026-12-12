# Upgrades from the addenda (P0, P1, P2)

From the Feature Upgrade and PDF Reader Annotation addenda. Phases are not renumbered.

## What was built

**PDF annotations** (`packages/file-core/src/annotations.ts`, `components/viewers/pdf-annotations.tsx`)
- Tools: select and move, pen, marker, highlighter, eraser (removes whole marks), text, sticky notes, and shapes (rectangle, ellipse, line, arrow, highlight area, underline, strike through). Seven colours, three sizes. Undo and redo (200 steps), delete selected, keyboard shortcuts (V P M H E T N, ⌘Z, ⇧⌘Z, Delete, Escape).
- Coordinates are page points at scale 1 with rotation applied, so marks stay put through zoom, fit and resize.
- Stored per file id beside the PDF: IndexedDB store `annotations` (DB version 3) on the web, the `annotations` table (schema version 2) on the Mac through three new commands. Deleting a file forever or erasing the library removes them.
- Status is always visible: Loading, Saved, Saving…, Not saved with "Try again". Leaving the page while unsaved asks first. Unreadable stored data locks editing until "Start over"; a file whose bytes changed since annotating shows a warning.
- Export (`lib/pdf/annotated-export.ts`): "Download a copy" or "Save a copy to the library" as "<name> (annotated).pdf". The original is never touched. Notes become PDF comments; text in characters Helvetica can't draw is added as a comment, and the user is told. Encrypted PDFs can't be exported; the annotations are kept.

**View and Edit** — the file page has a View / Edit switch (Annotate for PDFs). Formats Crate can only show say "View only" with a reason.

**Details sidebar** — page count and first page size for PDFs, pixel dimensions for images and video, duration for audio and video, read from the file (`lib/library/facts.ts`) and left out when they can't be read. "Stored in" now says "Library folder on this Mac" for the Mac app, with Show library in Finder. The file page's details panel can be hidden.

**New files and folders** — New asks for a name and a location: Document, Spreadsheet, Text file, Markdown file, JSON file. New folder also chooses its location.

**Focus mode** (P1) — hides everything but the open file; Exit focus button or Escape. Full screen in browsers with the Fullscreen API (not iPhone Safari) and in the Mac app.

**PDF tools** (P1; `lib/pdf/tools.ts`, `components/pdf-tools/`) — from a PDF's page (PDF tools) or its menu (PDF tools…):
- Pages: thumbnails to drag or move with buttons, turn left or right, remove; saved as "<name> (edited).pdf".
- Extract: ranges like "1-3, 5, 8-" into one new PDF.
- Split: every N pages, or one PDF per range (at most 100 files at once).
- Merge: select two or more PDFs in the library, then Merge N PDFs…; choose the order, name and folder.
- Every result is a new file; the original is unchanged. Bookmarks aren't kept, Crate annotations stay with the original, and password-protected PDFs are refused with a clear message. No compression, unlocking or OCR is offered.

**Convert…** (P1; `lib/convert/convert.ts`, `components/convert/convert-dialog.tsx`) — from a file's page or the menu for one or more selected files. Each source format lists only targets Crate produces, with a note on what's lost; the user picks the name (or a new folder for many files) and the location. Progress is shown; results that lost something list exactly what.

| From | To |
|---|---|
| XLSX, XLS, ODS, CSV, TSV | XLSX, ODS, CSV, TSV (first sheet), JSON (first sheet, first row as field names) |
| JSON | YAML, CSV (lists of objects or rows only) |
| YAML | JSON |
| Crate document | Word, Markdown, HTML, text |
| Word (.docx) | Crate document, Markdown, HTML, text |
| Markdown | Crate document, HTML |
| Text | Crate document |
| PNG, JPEG, GIF, WebP | PDF, PNG, JPEG, WebP (where the browser can write WebP); several images can become one PDF |
| PDF | Word, Crate document or text (scanned pages read with OCR, up to 30), PNG or JPEG image of each page (144 dpi, up to 300 pages) |

CSV values that look like plain numbers or TRUE/FALSE become real values in a workbook; IDs with leading zeros and text starting with "=" stay text. Not offered: SVG, PowerPoint and OpenDocument text sources. Documents, Markdown and sheets become PDFs through Print or save as PDF (the browser's print dialog) rather than Convert.

**Assistant pane** (P1; `components/assistant/assistant-pane.tsx`) — the Assistant button on a file's page opens a resizable pane (drag the edge, or focus it and use the arrow keys) beside the file; the file view isn't remounted, so its page, scroll and edits stay put. Sessions are tabs, kept in this browser's local storage. "Add selection" takes text selected in the preview; "Add file text" takes up to 20,000 characters of a text file or Crate document. The prompt shows exactly what would be shared. Provider links (ChatGPT, Gemini, Claude) open in the browser and say they aren't connected. On narrow windows the pane covers the file and closes with its X.

**Connected folders** (P2; `lib/connections/`, `components/connections/`, `src-tauri/src/connections.rs`) — Connected in the sidebar, Settings → Connections. Connect a folder; browse its folders and files (hidden files and links left out, 5,000 items per folder); "Open a copy" or "Copy in" puts the file in the library folder "From <name>". Nothing in the connected folder is ever written. In browsers this uses the File System Access API (Chrome, Edge; not Safari or Firefox, which are told so), and access is asked for again after a restart. In the Mac app the folder is chosen in a native dialog, remembered in SQLite (schema version 3), named by the kind of place (Google Drive folder, External drive…) but never by path, and shown in Finder on request. A folder that moved or whose drive was unplugged says so, with Try again.

**Account & sync** — Settings explains that Crate needs no account, what is stored where, and that sync and provider sign-in aren't available and why. There is no sign-in control.

**Office-style editing (this round)**

- PDF (`viewers/pdf-viewer.tsx`, `pdf-text-layer.css`): pages are keyed per load so an old document's pages are never reused (the cause of the `sendWithPromise` crash); toggling Annotate no longer re-reads the file. Each page has pdf.js's text layer. "Save to this PDF" runs the annotated export into the same file record (`saveContent`) and clears the stored list. Right-click: Add note here; with a selection, highlight / underline / strike-through rectangles taken from the selection's client rects.
- Spreadsheets (`lib/sheets/formula.ts`, `book.ts` `recalc`, `shiftRefs`, `noteText`, `withNote`, `sheetNameProblem`; `editors/sheet-editor.tsx`): every edit to a workbook sheet recalculates in dependency order with cycle detection (`#CYCLE!`). Renamed sheets carry their original name (`origin`) so merges and widths still apply on save, and formulas on other sheets follow the new name.
- Documents (`lib/docs/schema.ts`, `word.ts`, `editors/doc-editor.tsx`, `docx-viewer.tsx`): TextStyleKit (font family, size, colour), Highlight (multicolour), TextAlign, and a `note` mark. Word export writes colour, size (half-points), font, shading for highlights, paragraph alignment and comments. A `.docx` opened with Edit loads through Mammoth into the same editor and autosaves through `exportDocx`.
- PowerPoint (`lib/slides/edit.ts`): `readEditable` lists text boxes and notes paragraphs per slide; `applyTextEdits` rewrites only those paragraphs, keeps the first run's `a:rPr`, and leaves every other part untouched (tested).
- Library and tabs: `closeOthers` / `closeRight` in the tabs reducer (both reopenable); New folder dialog with a file checklist; Details toggle defaults to hidden.

**Team, languages, print and spell check (decision 0069–0071)**

- Live editing (`apps/relay`, `lib/live/`, `components/live/`): a file's Live button starts a room on the relay chosen in Team; edit and view links carry the room's AES-GCM key (and, for edit links, an ECDSA signing key) in the `#fragment`. Documents share a Yjs XML fragment through Tiptap's Collaboration and CollaborationCaret; Markdown and text share a Y.Text through `y-codemirror.next`. The relay checks signatures and epochs, rate-limits, compacts long logs, and keeps rooms in memory or `RELAY_DATA`. Each member's copy autosaves into their own library; the shared state is kept in IndexedDB `crate-live`, so editing works offline and merges later. Joining is `/app/live/#…`; Team is `/app/team/`.
- Languages (`lib/i18n/`): `t("English text")` with Hindi, Spanish and French dictionaries; `<html lang>` follows the setting.
- Print (`lib/print.ts`): a hidden iframe with HTML Crate builds itself, scripts and embeds removed.
- PDF to Word (`lib/convert/convert.ts` `pdfText`, `pageParagraphs`): the search text reader with OCR, one page break per page, joining only lines that look wrapped.
- Spell check: the browser's own checker via `spellcheck`, in prose only; Settings → Appearance → Check spelling.

## Limits

- PDF highlights from a selection are rectangles over the text, not text-anchored annotations; they don't follow reflowed text (PDFs don't reflow).
- The formula engine has no lookup functions (VLOOKUP, XLOOKUP, INDEX/MATCH), dates beyond TODAY, array formulas or cross-sheet references; those cells keep their last calculated value.
- Editing a Word file rebuilds it: page setup, headers and footers, styles, footnotes, tracked changes and Word's own comments are lost (the person is told first).
- PowerPoint: text only. No new slides, reordering, shapes or notes pages.
- No ink smoothing beyond point thinning; no pressure.
- Annotations aren't shared between two copies of the same bytes (they follow the file record, not the hash).
- The Mac app's new annotation, full-screen and connected-folder commands haven't been checked in a rebuilt app yet (their Rust tests pass).
- Convert: the spreadsheet, JSON/YAML and document conversions have unit tests; image and PDF conversions use the browser canvas and haven't been run in a browser yet.
- Tests: unit tests for the model, storage (web and Mac) and export pass. `e2e/annotations.spec.ts` exists; its last run passed 2 of 4 (the two failures were in the test's own selectors, one since fixed). Browser end-to-end runs were paused at the user's request.

- Live editing: anyone with a link can join until the owner stops sharing (no accounts); links can't be narrowed to named people; spreadsheets, PDFs and slides aren't live; no relay is hosted for users.
- Translations cover navigation, menus, Library and Settings; editors' toolbars, dialogs and longer messages are still English.

## Not built (needs decisions)

- Direct sign-in to Google Drive, Dropbox or OneDrive: needs Crate registered with each provider (accounts Crate's owner must create) and, for Google Drive, a paid security assessment.
- Accounts and sync: need the Phase 7 cost plan approved.
- A real AI integration: needs a paid API key or provider approval.
