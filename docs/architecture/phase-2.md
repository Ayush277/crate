# Phase 2 — Local file manager

Completed 10 Dec 2026, on branch `phase-2-file-manager`.

## What works

| Area | Behaviour | Tested by |
|---|---|---|
| Format registry | `packages/file-core`: 29 formats with per-capability support labels, limits and notes; drives detection, filters, the details panel and `/formats` | unit |
| Detection | Reads the first 4 KB: PDF, PNG, JPEG, GIF, WebP, WAV, ZIP, OLE2, MP3, Ogg, MP4, WebM, text (UTF-8/16), OpenDocument mimetype. Warns when the extension disagrees with the contents. The browser's MIME type is recorded but not trusted | unit, E2E |
| Storage | Metadata in IndexedDB (`crate` DB). Bytes in OPFS when the page can write to it, else Blobs in IndexedDB. Bytes are written before the record; records are deleted before bytes. Invalid records are skipped and counted | unit (fake-indexeddb), E2E |
| Import | File picker, drop anywhere, paste. One file at a time with progress and Cancel; per-file results. Checks size limits and free space first, SHA-256 up to 256 MB, unique names, "same contents as" notes | unit, E2E |
| Library | List and grid views, folders, breadcrumb, search across the library, type filter, sort (menu or column headers), details panel (⌥I) | E2E |
| Actions | Open, open in new tab, rename (F2), move (with conflict renames), duplicate, star, download, trash with Undo, restore, delete forever, empty Trash — from menus, right-click, Shift+F10, toolbar and keys | unit plans, E2E |
| Places | Home (recently opened and added), Recent, Starred, Trash; file page with honest preview placeholder and full details | E2E |
| Palette | Finds files and folders by name; Add files and New folder commands | E2E |
| Settings → Storage | File count and bytes from Crate's records, where bytes live, browser estimate, persistence, Erase all files (confirmed) | E2E |
| Sync | Other open Crate browser tabs reload the library via BroadcastChannel | not yet tested |
| Accessibility | ARIA grid with one tab stop and roving focus; axe clean on library list/grid (both themes), file page, Trash | E2E |

## Safety

- Imported files are never rendered or executed in this phase. Downloads are served as
  `application/octet-stream` from a Blob URL.
- Names are sanitised: no path separators or control characters, 200-character limit.
- Delete forever and Erase ask first and say it can't be undone. Trash has no automatic purge.

## Deliberate limits

- **No previews yet.** Each file page says which phase brings its viewer (Phase 3 for PDF,
  images, text and data; 4 for Office; 5 for slides, archives and media) or that it is unsupported.
- **No drag-to-move inside the library.** Use Move to… or the palette. Planned with Phase 3.
- **Folders can't be downloaded** as a ZIP yet; individual files can.
- **Files live in this browser only.** Another browser or device starts empty; the file page says so.
- **The browser may evict data** under storage pressure unless persistence is granted. Crate asks once after the first import.

## Routes

Files and folders use query strings because the static export has no dynamic routes:
`/app/file/?id=…`, `/app/library/?folder=…`. Tabs keep the query, so a file or folder can be its own tab.

## Commands

```bash
npm run check   # lint → typecheck → 121 unit tests → build → 40 Playwright tests
```
