# Security review

Reviewed 11 Dec 2026 for version 0.1.0 (Phase 8), by reading the code and running the tests named below. This is a self-review, not an external audit.

## Threat model

Crate opens files people get from anywhere. The main risk is a **hostile file**: one built to run code, read other files, reach the network or exhaust memory when Crate opens it. Second is **another site or page** trying to reach Crate's data, and in the Mac app, a compromised page trying to reach the rest of the disk.

Out of scope: someone with access to the unlocked computer or browser profile (they can read the library as the user can), and the trustworthiness of the browser and macOS themselves.

## Findings

| # | Area | Finding | Status |
|---|---|---|---|
| S1 | Web | No Content Security Policy on the website: a static export can't send headers. | **Fixed** in Phase 8: a meta-tag policy allows nothing from or to other sites (`connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`). An E2E test checks it blocks a request to another site and that no page breaks it, in Chromium and WebKit. |
| S2 | Web | The policy allows inline scripts, because Next.js inlines its boot data. An injected inline script could run, but couldn't send anything anywhere. | Accepted. The Mac app pins inline scripts by hash. Hashing them on the web needs a build step that rewrites the policy; tracked below. |
| S3 | Web | Document export parsed its HTML into an element of the live page, where images load even when it's never shown. The HTML comes from the editor's own schema, so no handler attributes can appear. | **Fixed** in Phase 8: parsed in an inert document instead. |
| S4 | Editing | Opening a file in a second tab while the first had unsaved edits offered the first tab's live draft as "unsaved changes from a closed tab". Restoring replaced the first tab's saved version. Found by the new WebKit run. | **Fixed** in Phase 8: drafts record their tab, and recovery is offered only when that tab is gone (Web Locks). Unit tests, and the WebKit two-tab E2E test. |
| S5 | Storage | Safari can't store Blobs in IndexedDB in private windows, so imports failed there. Not a vulnerability, but a data-loss risk. | **Fixed** in Phase 8: bytes are stored as ArrayBuffers; older Blobs are still read. |
| S6 | Mac app | Every Crate command was missing from the window's permissions, so the first build's Add Files did nothing. Fail-closed, not a hole. | **Fixed** in Phase 6, with a Rust test that each command is granted. |
| S7 | Mac app | Not signed with a Developer ID or notarised (needs the paid Apple Developer Program). People can't verify who built it. | Accepted for now 💰. Ad-hoc signed with the hardened runtime. |
| S8 | Dependencies | `npm audit`: 0 known vulnerabilities (11 Dec 2026). Rust crates aren't audited: `cargo audit` isn't installed. | Open: add `cargo audit` (free) to CI. |
| S9 | Two tabs | Drafts are keyed by file, so two tabs editing one file overwrite each other's draft (not their saves). | Accepted: the conflict check stops lost saves, and the second tab keeps its version as a copy. |

## Controls, and where they are tested

### Hostile files

| Control | Tested by |
|---|---|
| No file is executed. Downloads are served as `application/octet-stream`. | Phase 2 E2E |
| Names sanitised: no path separators or control characters, at most 200 characters. | file-core unit tests |
| Type from the file's bytes, not its name; a mismatch is shown, not trusted. | file-core unit tests, E2E |
| Markdown: raw HTML dropped, remote images not loaded. | viewers E2E |
| SVG shown only as an image: its scripts and remote loads never run. | viewers E2E |
| PDF.js in its worker, XFA off, no PDF scripts; fonts, CMaps and decoders served by Crate (no CDN). | viewers E2E |
| YAML aliases capped at 100 expansions (stops "billion laughs"); XML through `DOMParser`, which doesn't fetch entities or DTDs. | unit tests |
| Slides drawn in a sandboxed iframe (`sandbox=""`) with its own policy: no scripts, no network. | formats E2E |
| ZIP entries with unsafe paths (`..`, absolute, drive letters), symlinks, encrypted entries, bombs (over 100:1 and over 50 MB) or files over 200 MB are never extracted; inflation stops past the declared size; CRC-32 checked; archives inside archives aren't opened. | unit tests, formats E2E |
| Imports capped per batch (`MAX_FILES_PER_IMPORT`), Mac reads capped at 1 GB per file. | unit tests, Rust tests |

### The page and the network

| Control | Tested by |
|---|---|
| Nothing in Crate uses the network: no analytics, no CDN, no accounts. | Content Security Policy test |
| Web policy (S1) and Mac app policy (`tauri.conf.json`, header, inline scripts hashed). | E2E (web); Mac app checked by hand only |
| Library data lives in the origin's IndexedDB and OPFS, which other sites can't read. | Browser guarantee |

### Mac app

| Control | Tested by |
|---|---|
| The page never names a path: Open, Save and Finder drops issue one-time tokens; folders and symlinks are skipped. | Rust tests (`grants.rs`) |
| Library ids are checked, so none can point outside the library folder. | Rust tests (`store.rs`) |
| Only Crate's 19 commands, granted by name; no shell, file system or HTTP plugins. | Rust test |
| Only the bundled app loads in the window; other links open in the default browser; new windows refused. | Rust test |
| Atomic writes; outdated saves refused; leftovers swept on start. | Rust tests |
| Hardened runtime; ad-hoc signature verified with `codesign --verify --deep --strict`. | Release checklist |

## Follow-ups

1. Hash inline scripts in the web build so the policy can drop `'unsafe-inline'` for scripts (S2).
2. `cargo audit` in CI (S8).
3. Developer ID signing and notarisation when the Apple Developer Program is approved 💰 (S7).
4. A password-protected PDF in the test corpus (needs a tool such as `qpdf`; see Phase 3).
