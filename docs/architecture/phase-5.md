# Phase 5: More formats

Built 10 Dec 2026 on branch `phase-5-formats` (not yet committed). The PPTX library choice is explained in the [spike report](spikes/pptx-viewing.md).

## What works

| Area | Behaviour | Tested by |
|---|---|---|
| PowerPoint (.pptx) | Approximate slide preview from `@jvmr/pptx-to-html`: text, shapes, tables, pictures and common charts. Thumbnail rail (drawn lazily), previous/next, slide number, arrow/Page/Home/End/Space keys, full-screen Present. A notice says the preview is approximate and counts slides with SmartArt or media it can't draw | E2E (navigation, axe, sandbox, no network) |
| PowerPoint outline | Crate's own parser reads the slides in presentation order: titles, bullet levels, tables, SmartArt text, speaker notes, hidden slides, and counts of pictures, charts and media. Shown as the Outline view and under each slide; Save outline downloads Markdown | unit (5 tests), E2E (Markdown download) |
| Damaged decks | Truncated or non-ZIP files: "This presentation couldn't be read". A ZIP with no slides: "This file has no slides". If only the preview fails, the outline still opens with a warning | unit, E2E (preview-only failure not tested) |
| Large decks | Over 80 MB opens as an outline first, with "Draw slides anyway". Over 2,000 slides is refused | not tested (no fixture that large) |
| ZIP | Lists entries from the central directory without unpacking anything (ZIP64 supported; names that aren't UTF-8 are read as Windows-1252). Virtualised table with folders, sizes, packed sizes and dates; filter. "Add to library" per file; "Extract all" (up to 500 files and 500 MB) into a new folder next to the archive, keeping its folders | unit (7 tests), E2E (list, filter, add, extract, axe) |
| ZIP safety | Never extracted, and marked in the list: absolute paths, `..`, drive letters, control characters, over-deep or over-long paths; symlinks; encrypted entries; unknown compression; files over 200 MB; likely zip bombs (over 100:1 and over 50 MB). While inflating, output is cut off as soon as it exceeds the declared size, and the CRC-32 is checked. Inner archives are added as files, never opened | unit (lying sizes, bombs, CRC, traversal), E2E (`../escape.txt` never lands) |
| Audio and video | MP3, WAV, OGG, MP4 and WebM in the browser's own `<audio>`/`<video>` controls, from a local object URL. Shows length and video size. Files the browser can't decode say why (codec, damaged data, or stopped) | E2E (WAV, browser-recorded WebM, broken MP4) |

## Performance

Measured on the production build in Chromium on an Apple-silicon Mac, at normal speed and with 4× CPU throttling (roughly a slow laptop). The scripts were run by hand and aren't in CI.

| Scenario | Budget | 1× | 4× |
|---|---|---|---|
| 100k-row CSV (7.2 MB): open | < 3 s | 0.89 s | 0.74 s |
| 100k-row CSV: scroll top to bottom | no frame over 100 ms; last row reachable | p95 16.7 ms, none over 50 ms | p95 33 ms, max 50 ms |
| 9 MB log / 3 MB JSON: open | < 3 s | 0.85 s / 0.82 s | 0.86 s / 0.86 s |
| 10k-entry ZIP: list | < 3 s | 0.84 s | 0.86 s |
| 10k-entry ZIP: scroll | no frame over 100 ms | p95 16.7 ms | p95 33 ms, one frame of 83 ms in 120 |
| 120-slide deck: first slide drawn | < 3 s | 0.83 s | 1.45 s |
| 5,000-file library: load | < 5 s | 1.1 s | 3.7 s |
| 5,000-file library: scroll, search | no frame over 100 ms; search < 1 s | p95 16.8 ms; 0.18 s | p95 16.8 ms; 0.58 s |
| 5,000-file library: click to select / arrow key | < 1 s | 0.46 s / 0.11 s | not measured |
| ⌘K with 5,000 files: open, find a file | < 1 s | 0.53 s, 0.08 s | not measured |
| Import 500 files into a 4,500-file library | < 5 s | 2.1 s | not measured |

The pass found and fixed three problems:

- **Imports were quadratic.** Every imported file re-rendered the whole library, so each batch of 500 took longer than the last (6, 20, 35, 52 s). New files and progress now reach the UI at most every 250 ms. The same batch now takes 0.8–2.1 s.
- **⌘K rendered every file.** cmdk renders all items and hides the ones that don't match, and the palette was cut to the 500 most recent files. Crate now ranks matches itself and renders at most 12 files and folders per group (50 when searching), and every file is searchable again.
- **Selecting re-rendered every row.** Library rows are now memoised, so a click re-renders only the rows that changed (0.95 s → 0.46 s with 5,000 files; arrow keys 0.36 s → 0.11 s).

## Deliberate limits

- The slide preview is approximate: fonts that aren't installed, animations, transitions, SmartArt, embedded audio or video, and some bullet colours, table fills and bold runs can differ or be missing. The outline is exact.
- Decks are view-only; nothing in a deck can be edited, and there is no PPTX export.
- ODT and ODP are still unsupported (stored and downloadable). No library tested in the spike handles them; the brief's "additional document and spreadsheet compatibility" item is not done in this phase.
- Extract all stops at 500 files or 500 MB; single files can still be added from bigger archives. Encrypted ZIPs can't be opened.
- WebM files written by `MediaRecorder` have no duration in their header, so they show "Live or unknown length".
- The library list isn't virtualised. It renders every row, which is fine at 5,000 files but will slow down well beyond that.

## Not tested

- Decks made by real PowerPoint, Keynote or LibreOffice. The fixtures come from python-pptx (`scripts/make-pptx-fixtures.py`); LibreOffice isn't installed on the build machine.
- ZIP64 archives: the reader supports them, but no fixture is over 4 GB or 65,535 entries.
- ZIP names in legacy encodings (the Windows-1252 fallback).
- MP4/H.264 and MP3 playback in tests: Playwright's Chromium has no proprietary codecs, so only WAV, WebM and the error path are covered. Chrome, Edge and Safari play them.
- Browsers other than Chromium, as in earlier phases.

## Checks

`npm run check`: lint, typecheck, 192 unit tests, build, 63 Playwright tests, all passing.
