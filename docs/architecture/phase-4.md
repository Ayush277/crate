# Phase 4: Local editing

Built 10 Dec 2026 on branch `phase-4-editing`, committed as `0214436`.

## What works

| Area | Behaviour | Tested by |
|---|---|---|
| Saving | Every change is written to a draft in IndexedDB at once, then autosaved to the file after 0.8 s of quiet (at most 5 s while typing). The toolbar always shows Saved, Unsaved changes, Saving… or Couldn't save (with Retry). Leaving with unsaved changes asks first | unit (autosave states, failure, retry, saves during saves), E2E |
| Crash recovery | If a tab closes before saving, the next open asks "Recover unsaved changes?" before the editor loads, so nothing overwrites the draft first | E2E (tab closed without unload) |
| Conflicts | Saves check the file wasn't saved elsewhere since it was opened. If it was, Crate refuses to overwrite and offers "Save my version as a copy" or "Discard mine, load theirs" | unit (store), E2E (two tabs) |
| Text and code | Edit/Done on the file page for text, logs, source, SQL, Markdown, JSON, YAML, XML. CodeMirror with undo and search. Line endings (CRLF/LF) are kept; non-UTF-8 files are converted to UTF-8, with a warning before editing | E2E (CRLF round trip) |
| CSV/TSV | Edited as a table: keyboard cell editing (type, Enter, F2, Tab, Esc, Delete), undo/redo, sort, filter, find, copy and paste (TSV blocks), insert/delete rows and columns, column resizing. Saved with the original delimiter | unit, E2E |
| Workbooks (XLSX, XLS, ODS) | Imported workbooks open read-only, listing what saving would drop (found by inspecting the file: charts, images, pivot tables, macros, conditional formatting, data validation…). "Edit a copy" makes an editable copy; .xls copies become .xlsx. Kept: values, formulas (not recalculated), number formats, merged cells, column widths, comments. Export: sheet as CSV, workbook as .xlsx | unit (SheetJS round trip), E2E (export re-read with SheetJS) |
| Crate documents (.cratedoc) | New document (⌥N, palette, Library → New). Tiptap editor: headings, bold/italic/underline/strike/code, links (http, https, mailto, #anchor only), lists, quotes, code blocks, dividers, tables, images (embedded, ≤ 5 MB). Export to Word, Markdown and plain text; anything an export can't express is listed | unit, E2E (write → reload → export → re-import) |
| Word (.docx) | Preview by converting with Mammoth into the document schema (which drops anything unknown). Lists what isn't kept (headers/footers, comments, tracked changes, charts, SmartArt, equations, text boxes, layout). "Convert to Crate document" | unit, E2E |
| New spreadsheet | Palette and Library → New; an empty .xlsx edited in place | E2E |

## Deliberate limits

- Formulas are shown with their last calculated value and never recalculated. Typing in a formula cell replaces it with a value.
- Sorting and row/column changes are off on sheets with merged cells, because merges would no longer line up.
- Column widths set by dragging aren't saved; there is no keyboard way to resize columns yet.
- No Markdown → Crate document import yet.
- In the sheet grid, starting an edit by typing needs a key press, so IME input (for example Hindi or Japanese) and phone keyboards can't start one. Enter, F2 or double-click opens the cell editor, where they work. A hidden text input behind the grid would fix this.
- Tested in Chromium only, as in Phase 3.

## Checks

`npm run check`: lint, typecheck, 179 unit tests, build, 56 Playwright tests, all passing.
