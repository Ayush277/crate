# Roadmap status

Where Crate stands against the [feature roadmap](feature-roadmap.md). The roadmap is the master list and stays unchanged; this page tracks progress.

Audited 13 December 2026 by reading the code (`apps/web`, `packages`) and running the tests (321 unit tests passing). A feature is only marked **Existing** if it works in the running app today.

| Status | Meaning |
|---|---|
| ✅ Existing | Works end to end today |
| 🟡 Partial | Some of it works; the gaps are listed |
| ⬜ Not started | Nothing built yet |
| ⛔ Blocked | Needs a paid service, a backend Crate doesn't have, or something a browser or provider doesn't allow; the reason is given |

## 1. Product-wide

| Item | Status | Notes |
|---|---|---|
| Design system | ✅ | Tokens in `packages/design-system`, primitives in `packages/ui`, with a WCAG AA contrast test for both themes |
| Keyboard, focus, labels, reduced motion | 🟡 | Shortcuts for every command, roving focus in lists and tabs, focus rings. Not yet audited screen by screen |
| Responsive and touch | 🟡 | End-to-end tests run on iPhone layouts. Tablets and touch drag are not designed for |
| Empty, loading, error and saving states | 🟡 | Present in the library and editors. Offline and conflict states exist only for drafts and live editing |
| Limits for large files | ✅ | Import limits and hash limits in `file-core`; large sheets use a virtual grid |
| Safe handling of imported content | ✅ | Nothing inside a file is run: no scripts, macros or remote images |
| Tests | 🟡 | 331 Vitest unit tests pass. The Playwright end-to-end suite already had 15 failing tests before this round: an old homepage heading, the Details panel, PDF annotation tools, and accessibility checks on the marketing pages. They need fixing before more editor work |

## 2. Workspace, navigation and Library

| Item | Status | Notes |
|---|---|---|
| 2.1 Four-tab rail (Pages, AI Chats, Meetings, Notifications) | ⬜ | The sidebar lists Home, Library, Recent, Starred, Shared, Trash, Ask, Team and Settings. Crate has no meetings or notifications to show |
| 2.1 Library page with search, sort, filters, breadcrumbs | ✅ | `/app/library` |
| 2.1 List and grid views | ✅ | |
| 2.2 Nested folders | ✅ | Folders can be coloured |
| 2.2 Create, rename, move, duplicate, delete | ✅ | |
| 2.2 Multi-select with bulk actions | ✅ | Tick boxes, plus Shift and ⌘ click |
| 2.2 Pinned files | ✅ | Pinned to the sidebar (up to 20) |
| 2.2 Recent | ✅ | Recently opened, and (added) a Recently edited section on Home |
| 2.2 Archive | ✅ | **Added in this round.** Hidden from Home, Library, Recent, Starred and search; shown under Archived; can be restored |
| 2.2 Covers, banners and custom icons | ⬜ | |
| 2.3 Pin tabs | ✅ | **Added in this round** |
| 2.3 Tab groups (name, colour, collapse, move) | ✅ | **Added in this round** |
| 2.3 Tabs kept across sessions | ✅ | Saved per device |
| 2.3 No duplicate tabs for the same file | ✅ | **Added in this round.** "Open in new tab" switches to the file if it is already open |

## 3. Notion-style pages

| Item | Status | Notes |
|---|---|---|
| 3.1 Block documents | 🟡 | The Crate document editor (TipTap) has headings, lists, tables, images, code, links, checklists and highlights. There are no callouts, embeds or chart blocks |
| 3.1 Collapsible headings, inline tabs, synced blocks, page properties | 🟡 | Heading 1–3 fold and unfold (remembered in the document, dividers end a section, Fold all / Unfold all). "Show Heading 1 sections as tabs" gives clickable, keyboard-navigable tabs with an add-tab button. Up to three summary tiles per document. No synced blocks, covers, icons or page properties |
| 3.2 Block virtualisation | 🟡 | Documents over 150 blocks let the browser skip layout and drawing of off-screen blocks (`content-visibility`); blocks stay in the page, so editing, selection and search are unaffected. Find searches the whole document and opens folded headings or tabs to show a match. Blocks aren't unmounted |
| 3.3 Database tables, status chips, KPI tiles, copy buttons, column permissions | 🟡 | Status chips with live counts that filter at once: Planner (All, To do, In progress, Done) and dashboard tables (any column). KPI tiles in dashboards and summary tiles on documents. Copy buttons on details (ID, dates, location, hash) and dashboard table cells, shown on hover/focus and always on touch. Personal column visibility: choose columns in table widgets, hide columns in the grid. ⛔ Column permissions: Crate keeps files on the device with no server holding the data, so hiding a column can't be enforced; not built |
| 3.4 Dashboards | 🟡 | For spreadsheets: up to 12 widgets (number/KPI tiles with targets, live charts, sortable table views), 1–4 per row, one global filter with value counts that marks widgets it can't filter, add/edit/resize/reorder (drag or menu), suggested starter dashboard, responsive. Saved on the file's library entry on this device, not inside the .xlsx. Not yet for documents or tables of other kinds |
| 3.5 Custom mini-app blocks | 🟡 | Interactive blocks in documents: HTML/JS in a sandboxed frame (scripts only, opaque origin, no network), a three-message bridge, block-owned JSON data up to 100 KB, read-only access to the document's tables after the person allows it. Starters: time-boxer, bill splitter, tally, table totals, blank. Web only: the Mac app's security policy blocks scripts in documents, and the block says so. Blocks can't write to tables |

## 4. AI

| Item | Status | Notes |
|---|---|---|
| 4.1 Reusable Skills, `@skill` | ✅ | Saved instructions with `{{inputs}}`, five starters, import/export. Type `@name` in Ask (confirm before it runs) or in a document (opens a Run window; nothing changes until Insert or Replace). Private to this device: no shared or team skills, as there is no server |
| 4.2 Assistant panel | 🟡 | ChatGPT, Gemini, Claude, Perplexity and Copilot. In the Mac app they open inside the panel; in a browser, in a window docked over it |
| 4.2 Assistant inside the page | ⛔ | These sites refuse to be shown inside another site's page. The roadmap says not to work around that, so the docked window is the supported fallback |

## 5–7. Planner, Template Studio, notebook

| Item | Status | Notes |
|---|---|---|
| 5 Planner and doodle area | ✅ | **Added.** Planner page (G then D): day view with an hour-by-hour schedule, week and month views, a Someday list and overdue tasks. Quick add understands dates, times, priority and repeats (“Call Sam tomorrow 3pm !high”). Tasks have notes, priority, status, length, daily/weekday/weekly/monthly repeats, reminders and linked files. Drag tasks onto hours, days or Someday; the task editor does the same without dragging, for touch. Four planner templates, and save any day as your own. A doodle pad per day, savable to the Library as a PNG. Reminders show while Crate is open (and as system notifications if allowed); they can't fire when Crate is closed |
| 6 Template Studio | 🟡 | **Added.** Templates page with 16 templates (to-do, daily/weekly/monthly planners, journal, habit tracker, meeting notes, study planner, project brief and tracker, budget, report, sales dashboard, lecture notes, README, weekly review), categories, search, a preview of what's inside, recently used, and Save as template for any file. Not yet: presentation templates (Crate can't create slides), editing built-in templates in place, sharing templates |
| 7 Several text files and folders | ✅ | |
| 7 Rich-text notebook mode for `.txt` | ✅ | **Added.** “Notebook copy” on any .txt file makes a Crate document beside it (headings, lists and checkboxes are recognised) and leaves the text file unchanged; the button says why. Documents export back to .txt, Markdown or Word |
| 7 Drawing in notes | ✅ | **Added.** “Add a drawing” in the document toolbar: draw with mouse, pen or finger, inserted as a picture |

## 8. Word-style editor

| Item | Status | Notes |
|---|---|---|
| 8.1 Fonts, sizes, bold, italic, underline, strike, sub and superscript, colours, alignment, line spacing, indents | ✅ | |
| 8.1 Styles, spell check, find and replace | ✅ | No Format Painter or custom styles |
| 8.2 Pagination, page sizes, margins, headers and footers, sections, TOC, footnotes, citations | 🟡 | Page view (A4, Letter, Legal, A5; margins; portrait/landscape; header, footer, page numbers), kept in print, PDF and Word export and read from Word files. Page breaks in the editor are estimated from height. No sections, TOC, footnotes or citations |
| 8.3 Lists, checklists, tables, images, links | 🟡 | No merged cells, image wrapping, equations or mail merge |
| 8.4 Live co-editing with cursors | ✅ | Encrypted, through the relay |
| 8.4 Track changes, comments, comparing, version history | 🟡 | Version history, Compare with now (paragraph and word changes for documents and text, cell changes for spreadsheets), threaded comments. No tracked changes (suggesting mode) yet |

## 9. Excel-style editor

| Item | Status | Notes |
|---|---|---|
| 9.1 Virtual grid, multi-range selection, fill handle, freeze panes, hide, resize, undo, find | ✅ | No split panes, auto-fit or regex find |
| 9.2 Formula engine | ✅ | 141 functions, including references across sheets. Parsed formulas are cached: recalculating 20,000 formulas takes about 16 ms in tests. No formula autocomplete, LAMBDA or a dependency graph for incremental recalculation |
| 9.3 Number formats, fonts, fills, borders, alignment, merge, conditional formatting | ✅ | No Format Painter, gradients, data bars or icon sets |
| 9.4 Sort, filter, validation, charts, pivot summaries | ✅ | Charts: column, bar, line, area, pie, doughnut; live in dashboards. The dashboard filter works like a slicer. No Goal Seek, scatter/combo/waterfall/treemap charts or data connectors |
| 9.5 Macros, plugins, comments, live co-editing | 🟡 | Sheet macros in JavaScript, sandboxed with a 5-second limit, one undo step per run; web only (the Mac app blocks scripts in frames). Comments are in documents, not sheet cells (sheets keep cell notes). No plugins, and no live editing of spreadsheets yet |

## 10. Slides

| Item | Status | Notes |
|---|---|---|
| 10.1 PowerPoint preview, thumbnails, present mode, text edits | 🟡 | Approximate layout. Text and speaker-note edits, slide duplicate, delete and reorder are saved into the .pptx. New presentations and three presentation templates. No layouts, animations, layers or design tools |
| 10.2 Canva-style design tools | ⬜ | |
| 10.3 Present a document, using `---` as slide breaks | ✅ | Splits at dividers, or else at top-level headings. Slide overview, full screen, keys and swipes. Save as PowerPoint (.pptx) with titles, bullets, one table and one picture per slide. The document isn't changed |
| 10.4 Choice between PowerPoint and PDF when opening | ✅ | Asked once per file (can be turned off), plus a PDF copy button. The PDF is a new file; slides are pictures from the preview where the browser allows (not Safari), else text-only pages. No animations or notes |

## 11. PDF

| Item | Status | Notes |
|---|---|---|
| Reader: pages, zoom, search, thumbnails | ✅ | |
| Pen, highlighter, shapes, text, notes, signatures; select, move, delete | ✅ | Annotations are kept beside the PDF until you save them into it |
| Export the annotated PDF | ✅ | |
| Touch and stylus | ✅ | **Added stylus mode:** once a pen touches a page, fingers scroll and only the pen draws (palm rejection), and a second finger can't disturb a stroke. Not tested on a real iPad |

## 12–13. Saving and history

| Item | Status | Notes |
|---|---|---|
| Autosave with recoverable drafts | ✅ | Drafts are written as you type and offered back after a crash |
| Conflict detection | ✅ | Between tabs and windows |
| Version history and restore | ✅ | **Added.** A restore point at most every 5 minutes while editing, the last 20 per file, on this device (files over 25 MB skipped). Restore or download any version from Details; restoring keeps the current contents as a version first |
| Human and AI attribution | 🟡 | Text a skill inserts is marked “written by AI” until you accept it, and a restore point labelled “Before AI: skill” is kept. Only AI edits made through Crate are known; text pasted from elsewhere counts as yours |

## 14–16. Look, onboarding, devices

| Item | Status | Notes |
|---|---|---|
| Light, dark and system themes; density | ✅ | |
| Theme presets, custom colours | 🟡 | **Added.** Six presets (Crate, Slate, Forest, Rose, Midnight, High contrast) in light and dark, a custom accent colour that is adjusted to stay readable, and saved colours. Contrast is tested. Not yet: custom background, sidebar and text colours |
| Product tour | ✅ | **Added.** Ten steps on first visit that dim the page and light up one control at a time, with Next, Previous, Skip and Finish, arrow keys and Escape. Steps whose control isn't on screen (small screens) are skipped. Replay from Settings → Appearance. No illustrations yet |
| Phone layouts | 🟡 | The library and viewers work; editors are desktop-first |
| Tablets and Apple Pencil | ⬜ | |

## 17. Import and export

| Item | Status | Notes |
|---|---|---|
| Excel: .xlsx, .csv (edit); .xls, .ods (open) | ✅ | |
| Word: .docx (edit in place), Markdown, text, PDF to Word | ✅ | No .rtf, .odt or .doc export |
| Originals kept, limits listed before saving | ✅ | |

## 18. Collaboration and security

| Item | Status | Notes |
|---|---|---|
| Live editing with presence | ✅ | Documents, Markdown and text |
| Comments and @mentions | 🟡 | Comment threads on document text with replies, resolve/reopen, @mentions of people in the document or live session, saved in the file and exported to Word as comments. Nobody is notified: there is no server |
| Activity log | ✅ | Settings → Storage. Deletions, restores, moves, AI edits, macros and block permissions, hash-chained with SHA-256 so Verify finds changed or missing entries. Device-local, so it can't prove anything against someone who rewrites the whole log |
| Data connectors for macros and blocks | ⛔ | Sandboxed code has no network on purpose, and reaching other services from the browser needs a server to hold keys and pass requests. Needs the Phase 7 hosted plan |
| Server-side permissions per workspace, file and column | ⛔ | Crate keeps files on the device, so there is no server copy to protect. This needs the Phase 7 hosted plan |

## What's next

Phases 2 to 6 are done (3 to 6 without browser testing, as asked). Phase 6 left out data connectors, shared skills and mention notifications, which all need a server. The roadmap has no Phase 7: the next work is the product upgrade spec, tracked in [upgrade-spec-audit.md](upgrade-spec-audit.md). Tests run on Saturdays only; other days are checked with typecheck, lint and build. The 15 end-to-end tests that were already failing still need fixing.
