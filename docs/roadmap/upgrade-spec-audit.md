# Product upgrade spec: audit and status

Checked on 2026-12-13 against `Crate_Product_Upgrade_Specification.md` and the feature list sent with it. This file lists what Crate already did, what this round added, and what is still to do or blocked, with the reason.

**Testing:** tests run on Saturdays only. This round was checked with typecheck (tsc), eslint and `npm run build`. New test files were written but **not run yet**: `lib/voice.test.ts`, `lib/meetings.test.ts`, `lib/canvas/model.test.ts`, `lib/docs/math.test.ts`. No browser or end-to-end checks were done. Adding the `canvas` format may change format-count expectations in the file-core tests. Check that on Saturday.

Key: ✅ done · 🟡 partly done · ⏳ not started · ⛔ blocked (reason given)

## Section 2: file icons

| Item | Status | Notes |
|---|---|---|
| A clear, modern icon for each file kind | ✅ | New `FileTypeIcon`: a tinted page with a folded corner and a mark for each kind (doc, text, Markdown, sheet, CSV, slides, PDF, image, audio, video, code, data, archive, canvas, other). Used in lists, grid, palette, tabs, sidebar pins, canvas cards, the pin picker and connected files |
| Custom icons (emoji, PNG, GIF, JPEG, WebP) for files and folders | ✅ | Right-click → Change icon…. Pictures up to 256 KB. Animated GIFs play. Stored on this device only, so other devices show the standard icon |

## Section 3: text and Markdown

| Item | Status | Notes |
|---|---|---|
| Opens ready to type, with no View/Edit click | ✅ | `.txt`, `.md`, `.log` and `.canvas` open in edit mode |
| Enter continues bullets and numbered lists | ✅ | Markdown, through CodeMirror's Markdown keymap. Plain `.txt` has no list syntax, so it isn't continued there |
| Tab / Shift+Tab indent list items | ✅ | Markdown |
| Fonts, sizes, lined or grid paper for `.txt` | ✅ | The new **Look** menu: Mono, Sans, Serif, Rounded, Handwritten; 12–24 px; plain, lined or grid paper. This changes how the text looks on this device. The file stays plain text |
| Colours, images, scribbles inside `.txt` | ⛔→🟡 | Plain text can't store formatting or pictures. Fallback: **Notebook copy** makes a Crate document (headings, lists, colours, pictures, drawings) and leaves the `.txt` as it is |
| Doodle / drawing | ✅ (documents) | Already in documents (drawing dialog) and the planner |
| Maths solver | 🟡 | In documents, type a sum and then `=` (for example `1250 × 12 =`) and the answer appears. Supports + − × ÷ ^ %, brackets, sqrt, round, sin, log and similar. ⌘Z undoes it. No algebra or step-by-step solving |
| Notion-style banner, page icon, pinned files | ✅ | Documents: Add banner (10 gradients or your own picture up to 1.5 MB, which can be moved up or down), Add icon, and Pin a file (up to 12; one click opens it). Stored in the document. Word and Markdown exports leave them out |
| Outline / typography presets for documents | 🟡 | The document outline, headings folding and tabs already existed. No new typography presets this round |

## Section 4: spreadsheet (Google Sheets and Excel parity)

| Item | Status | Notes |
|---|---|---|
| Column resize, double-click autofit | ✅ | Already done |
| **Row resize by dragging** | ✅ new | Drag the bottom edge of a row number. If several rows are selected, they all resize. Double-click resets the row. Dragged heights last for this session; saved files keep automatic heights |
| Fill handle, freeze, hide, merge, borders, format painter, number formats, conditional formatting, validation, pivot, charts, XLOOKUP, named ranges, remove duplicates | ✅ | Already done |
| Add, rename, duplicate and delete sheets | ✅ | Already done |
| **Reorder sheets** | ✅ new | Right-click a sheet tab → Move left / Move right. Formulas follow because they name sheets |
| Sheet tab colours | ⏳ | The spreadsheet writer Crate uses can't save tab colours, so a colour would be lost on save |
| Zoom | ⏳ | The grid is virtualised, and zoom needs careful measurement work. Postponed until it can be tested in a browser (Saturday) |

## Section 5: presentations (PowerPoint, Google Slides and Canva level)

| Item | Status | Notes |
|---|---|---|
| Existing slide editing (text, layouts, images, themes, notes, present, export) | ✅ | From earlier phases |
| Canva-level free-form design (any object anywhere, shapes, stickers, effects, animations, transitions) | ⏳ | This is a project of its own: a new object model for slides, an editing surface and exporters. It isn't started. A canvas file (Section 7) covers free layout of cards for now |
| When adding a `.pptx`, ask "open as slides or as PDF?" | ⏳ | Small follow-up: a choice at import time |

## Section 6: planner, templates and visual redesign

| Item | Status | Notes |
|---|---|---|
| Templates for to-dos, weekly lists, planners, journals | ✅ | 19 templates in the catalogue |
| Template studio (design your own, for every file type) | 🟡 | You can save any file as a template. There is no visual studio yet |
| "Framer-level" redesign of the planner, templates and buttons | 🟡 | Added this round: 4 new themes (Sunset, Ocean, Lavender, Graphite; all pass the contrast bars), banner and page-icon visuals, a hand-drawn welcome overview, and smoother hover and scale transitions in new components. A full restyle of the planner and template gallery isn't done |
| Tab pinning and coloured, named tab groups | ✅ | Already done (right-click a tab) |
| Auto-save | ✅ | Every editor saves as you go and keeps recovery drafts |
| First-run tour with blur and a feature list | ✅ new | A sketchbook-style page over a blurred app lists 9 features, with **Skip** or **Show me around** (the guided tour). Replay it from Settings |

## Section 7: Obsidian-style canvas and connections

| Item | Status | Notes |
|---|---|---|
| Canvas files with cards that can be connected | ✅ new | New file kind **Canvas** (`.canvas`, the JSON Canvas format, which Obsidian also opens). Cards for notes, library files (double-click to open), web links and groups. Drag from an edge dot to connect, or drop the connection on empty space to make a new connected card. Connections can have labels (suggestions such as "depends on"), arrows (one way, both ways or none), a style (solid, dashed or dotted) and a colour. You can pan, zoom (⌘-scroll or pinch), fit everything or the selection, use the minimap, search cards, select several (Shift or a Shift-drag box), align and distribute, duplicate, group (⌘G), undo and redo. Deleting a card never deletes the file |
| Backlinks / connected files | ✅ new | Details → **Connected files** lists the canvases a file is on, the files it's connected to there (with the connection's label), the documents that pin it, and, for a canvas or document, the files on it. It reads the 150 most recent canvases and documents |
| Pinned folders and files in a drop-down | ✅ | The sidebar Pinned section already existed. It now shows custom icons |
| A graph of the whole library | ⏳ | Canvases cover hand-made maps. An automatic graph of everything isn't built |

## Section 8: meeting notes

| Item | Status | Notes |
|---|---|---|
| Meeting notes with live transcript | ✅ | ⌘K → Meeting notes…, New → Meeting notes…, or the Planner header. You must tick a consent box before starting. Start, Pause, Resume and Stop, with a visible "Transcribing" banner. Transcript lines can be edited |
| Saved to a chosen folder as `Meeting Name — YYYY-MM-DD — HH-mm.md` | ✅ | The folder you pick is remembered. Saving again updates the same note instead of making a duplicate. Front matter holds the date, start, end, platform and attendees |
| AI structuring (summary, decisions, action items, open questions) | ✅ | Uses the AI you set up and is labelled as AI-written. Nothing is sent until you press Structure |
| Earlier meetings list | ✅ | |
| **Pop up automatically when you join Meet or Teams** | ⛔ | A web page can't see other tabs or apps, so Crate can't tell when you join a call. That needs a browser extension or the Mac app with permissions. Fallback: one click from ⌘K, New or the Planner |
| Record the other people in the call | ⛔ | Browser speech recognition hears only your microphone. Capturing call audio needs tab or system audio capture plus a speech-to-text service, which isn't free. Fallback: the microphone transcript, which picks up speakers' audio if you aren't using headphones |

## Section 9: voice input everywhere

| Item | Status | Notes |
|---|---|---|
| Mic button to speak instead of typing | ✅ | In Ask, document comments and notes, the document toolbar, text and Markdown toolbars, and Planner quick add. Inserts at the cursor. Spoken commands such as "new line", "full stop" and "comma" work |
| Language choice | ✅ | Settings → Search & AI → Voice (10 languages) |
| Privacy note | ✅ | Settings says which company processes the speech: Google in Chrome and Edge, Apple in Safari. Firefox has no browser speech recognition |

## Section 10: other file types

| Item | Status | Notes |
|---|---|---|
| Image rotate, flip, full screen | ✅ new | Toolbar. These change the view only, not the file |
| Image crop | ⏳ | |
| Audio/video playback speed | ✅ new | 0.5× to 2× |
| Video captions | ⏳ | |
| PDF thumbnails, annotations, signatures, tools | ✅ | Already done |
| PDF text search, bookmarks, page rotate | 🟡 | Text layer and page tools exist. In-viewer search with highlights isn't done |

## Section 11: interaction polish

🟡 New components use hover lift, scale and fade transitions that respect reduced-motion settings. Older screens haven't been restyled.

## What's left, in suggested order

1. Saturday: run vitest (including the 4 new test files) and Playwright, and fix the 15 end-to-end tests that were already failing.
2. Sheet zoom, then sheet tab colours if the writer can keep them.
3. The `.pptx` import choice: "open as slides or as PDF".
4. Planner and template gallery visual redesign, and a template studio.
5. Free-form, Canva-style slide editor with animations. This is large and should be its own project.
6. A browser extension for automatic meeting detection, if wanted. It's outside the web app.
