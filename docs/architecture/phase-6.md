# Phase 6: macOS app

Built 11 Dec 2026 on branch `phase-6-macos`. **The built app has only been opened once by hand; the full check of the real app is still to do (see "Not yet verified").**

## Shape

`apps/desktop` is a Tauri 2 project. Its window loads the same static build as the website (`apps/web/out`), so every viewer and editor is shared. A small platform layer in the web app (`src/lib/desktop/`) switches a few things when it runs inside the app:

| | Browser | Mac app |
|---|---|---|
| Library records | IndexedDB | SQLite: `~/Library/Application Support/io.github.ayush277.crate/library/library.sqlite3` |
| File contents | OPFS or IndexedDB | Plain files in `library/files/<id>`, written to a temporary file and renamed into place |
| Add files | File input, drop, paste | Native Open dialog (⌘O), Finder drop, paste |
| Download and export | Browser download | Native Save dialog |
| Menus | Palette and shortcuts | A real menu bar: Crate, File, Edit, View, Go, Window, Help. Items run the same actions as the palette |
| Links to websites | Open in a new tab | Open in the default browser; the app window never leaves the app |

The library code doesn't know which one it is using: `LibraryStore` (browser) and `DesktopStore` (Mac) both implement `LibraryBackend`, and the rest of the app, including import, conflict checks and drafts, is shared.

## Security model

- **The page never names a path.** Files chosen in the Open dialog or dropped from Finder get a one-time read token; a Save dialog location gets a one-time write token. A compromised page can't read or write anything else on disk. Folders and symbolic links are skipped, and anything over 1 GB isn't read.
- **Library ids are checked** (`[A-Za-z0-9_-]`, at most 64 characters), so an id can never point outside the library folder.
- **Only Crate's own 19 commands are allowed**, each granted to the main window by name (`capabilities/default.json`). There are no shell, file system or HTTP plugins. A Rust test fails if a command isn't granted.
- **Content Security Policy:** scripts only from the app itself (Tauri hashes the inline ones), no `eval` (WebAssembly is allowed for PDF.js), images and media from the app, `data:` and `blob:` only, network only to Tauri's own IPC. `object-src`, `base-uri` and `form-action` are `'none'`.
- **Navigation:** only the bundled app (and the dev server in debug builds) loads in the window; web and mail links open in the default browser through `/usr/bin/open`, and new-window requests are refused.
- **Saves are atomic:** contents go to a temporary file that is synced and renamed; a save made from an outdated copy is refused, as in the browser (Phase 4). Leftover temporary files are swept on start.

## Building

```bash
npm run desktop:build   # web build, then Crate.app and a .dmg in apps/desktop/src-tauri/target/release/bundle
npm run desktop:dev     # dev server plus a debug window with hot reload
npm run desktop:test    # Rust unit tests
```

Needs Rust (stable) and the Xcode command line tools. The app is ad-hoc signed (`signingIdentity: "-"`), which is free and lets it run on the Mac that built it. **It isn't signed with a Developer ID or notarised** (that needs the paid Apple Developer Program 💰), so on another Mac Gatekeeper blocks it until the person right-clicks → Open, or allows it in System Settings → Privacy & Security.

Release build: `Crate.app` 8.2 MB, `Crate_0.1.0_aarch64.dmg` 5.9 MB (Apple silicon only; an Intel or universal build needs `--target universal-apple-darwin`).

## Tests

| What | How |
|---|---|
| Rust library store: round trip, reopening, id checks, conflicts, short writes, deletes, erase, crash sweep, newer-schema refusal | 6 Rust tests (`store.rs`) |
| Grants: read once, never folders or links, write only to chosen places, a read grant can't write | 3 Rust tests (`grants.rs`) |
| Navigation guard and command permissions | 2 Rust tests (`lib.rs`) |
| `DesktopStore` and the native helpers against a fake of the Rust commands (argument names, error shapes, rollback, conflicts, Save dialog) | 8 Vitest tests |
| The shared web app | The full Playwright suite, unchanged |

## Not yet verified

- **The real app end to end.** The roadmap asks for the E2E suite against the desktop build, but WebDriver can't drive WKWebView on macOS (`tauri-driver` supports Linux and Windows only). So far: the release build launches, the page renders under the CSP, and View → Command Palette reaches the page. That first check found a real bug: the commands weren't granted, so Add Files did nothing. It's fixed and has a test, but a rebuilt app hasn't been tried yet.
- Still to try by hand: Add Files… (Open dialog), Finder drop, Save/export dialogs, editing and saving, Settings → Storage (path, usage, Show in Finder), menus, external links, quitting and reopening with files kept.
- Intel Macs and macOS 13 (the minimum set in the bundle); tested on macOS 27 on Apple silicon only.

## Deliberate limits

- Dropped or chosen folders are skipped (with a message), not imported with their structure.
- Files are copied into the library; Crate doesn't edit files where they are in Finder.
- One window. Tabs work as on the web.
- Keyboard shortcuts in the Shortcuts dialog are the web ones (⌥-based); the menus show their own ⌘ shortcuts.
- No auto-update; installing a new version means replacing the app.
