# Upgrades: P0 (and Focus mode from P1)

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
| PDF | PNG or JPEG image of each page (144 dpi, up to 300 pages), text |

CSV values that look like plain numbers or TRUE/FALSE become real values in a workbook; IDs with leading zeros and text starting with "=" stay text. Not offered: documents to PDF (needs a layout engine), SVG, PowerPoint and OpenDocument text sources, OCR.

**Assistant pane** (P1; `components/assistant/assistant-pane.tsx`) — the Assistant button on a file's page opens a resizable pane (drag the edge, or focus it and use the arrow keys) beside the file; the file view isn't remounted, so its page, scroll and edits stay put. Sessions are tabs, kept in this browser's local storage. "Add selection" takes text selected in the preview; "Add file text" takes up to 20,000 characters of a text file or Crate document. The prompt shows exactly what would be shared. Provider links (ChatGPT, Gemini, Claude) open in the browser and say they aren't connected. On narrow windows the pane covers the file and closes with its X.

## Limits

- No text selection or text-anchored highlights yet: highlights are drawn, not attached to text.
- No ink smoothing beyond point thinning; no pressure.
- Annotations aren't shared between two copies of the same bytes (they follow the file record, not the hash).
- The Mac app's new annotation and full-screen commands haven't been checked in a rebuilt app yet.
- Convert: the spreadsheet, JSON/YAML and document conversions have unit tests; image and PDF conversions use the browser canvas and haven't been run in a browser yet.
- Tests: unit tests for the model, storage (web and Mac) and export pass. `e2e/annotations.spec.ts` exists; its last run passed 2 of 4 (the two failures were in the test's own selectors, one since fixed). Browser end-to-end runs were paused at the user's request.

## Not built (needs decisions)

None of P1 remains. P2: drive connections, optional login.
