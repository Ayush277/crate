# Accessibility audit

Audited 11 Dec 2026 for version 0.1.0 (Phase 8). Target: WCAG 2.1 AA.

## How it was checked

**Automated (runs on every change):** axe-core through Playwright, rules `wcag2a`, `wcag2aa` and `wcag21aa`, failing on serious or critical issues.

| What | Where |
|---|---|
| Every page, light and dark: home, formats, open source, shortcuts, the app's Home, Recent, Starred, Library, Trash, and the five Settings sections (26 checks) | `shell.spec.ts` |
| Command palette and the shortcuts dialog while open, after their open animation settles | `shell.spec.ts` |
| A full library in list and grid view, light and dark; a file page; Trash with items | `files.spec.ts` |
| Each viewer and editor with a file open: PDF, images, text, Markdown, JSON tree, CSV grid, documents, sheets, slides, ZIP, media | `viewers`, `editing`, `formats` specs |

These run in Chromium and in WebKit (Safari's engine), plus Pixel 7 and iPhone 15 layouts for the mobile tests. All pass.

**Keyboard (E2E tests):** skip link first (Option-Tab in Safari), sidebar and tabs, two-key shortcuts, segmented controls with arrow keys, command palette, the library grid (arrows, Home/End, Shift and ⌘ selection, F2 rename, Delete, Enter to open, context menu by keyboard), focus back on the row after renaming (fixed for Safari in this phase), JSON tree navigation, the sheet grid, slide navigation, and recovery prompts.

**By reading the code (this audit):** reduced motion, focus styles and live regions.

## Results

| Check | Result |
|---|---|
| Automated rules above | Pass, no serious or critical issues |
| Keyboard: everything reachable and usable without a mouse | Pass in the tested flows; tab close buttons are mouse-only by design (Delete or ⌥W closes a tab, which keeps the tablist valid) |
| Visible focus | Pass: one focus ring token (`--shadow-focus`) on controls; an inset accent ring on grid rows |
| Reduced motion | Pass: the design system shortens transitions under `prefers-reduced-motion`, and the save indicator, drop zone and file page drop their animations |
| Colour contrast | Pass in both themes for text and controls (axe); status never relies on colour alone (save state, import results and warnings all have text) |
| Reflow | No horizontal page scroll at phone width (E2E test on Pixel 7 and iPhone 15 layouts). Not yet checked at 320 px or 400 % zoom |
| Live regions | Toasts, import progress, save status and errors are announced (`role="status"` or `role="alert"`) |
| Names and roles | Icon buttons have labels; the library is an ARIA grid; slides are labelled "Slide 3 of 12: title" |

## Not done, said plainly

- **No screen reader session.** VoiceOver, NVDA and JAWS haven't been run through the app. axe checks names, roles and structure, not whether the result is pleasant to use. This is the largest gap.
- **The rendered content of files isn't fully accessible.** PDF pages are images on canvas with no text layer, so their text can't be read aloud or selected. Slides are pictures of slides; the outline view gives their text and notes.
- **Mac app:** the menu bar uses native menus (accessible by default), but the window hasn't been tried with VoiceOver.
- **Speech input and switch control** haven't been tried.
- **IME input can't start a sheet cell edit by typing** (Enter, F2 or double-click works), noted in Phase 4.

## Follow-ups

1. A VoiceOver pass in Safari and the Mac app, and NVDA in Firefox, over: import, browse, open, edit and save, rename, move, trash.
2. A text layer for PDFs, so their text can be read and selected.
3. Start a sheet edit from IME input.
4. Check reflow at 320 px and at 400 % zoom.
