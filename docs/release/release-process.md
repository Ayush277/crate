# Release process

How a Crate version goes out. Nothing here costs money: the website is a static folder, and the Mac app is ad-hoc signed. The steps that need paid accounts are marked 💰 and are skipped until approved.

## Versions

- Semantic versioning: `MAJOR.MINOR.PATCH`. Until 1.0, a minor bump may change stored data, but only with a migration (IndexedDB version, SQLite `user_version`) and never by dropping a user's files.
- One version for everything. `apps/web/src/lib/version.ts` holds it; a unit test fails unless every `package.json`, `tauri.conf.json` and `Cargo.toml` match.
- Each release gets a git tag `vX.Y.Z` and a section in `CHANGELOG.md`.

## Steps

1. **Branch:** `release/vX.Y.Z` from `main`.
2. **Bump the version** in `version.ts` and the manifests (the unit test lists any you miss), then `npm install` to refresh the lockfile.
3. **Changelog:** add the section: what's new, what changed in stored data, known limits.
4. **Checks** (all must pass):
   ```bash
   npm run check          # lint, types, unit tests, build, E2E in Chromium (desktop and Pixel 7)
   npm run e2e:matrix     # WebKit, Firefox and iPhone 15 (Firefox runs in CI; see below)
   npm run desktop:test   # Rust tests
   npm audit --omit=dev
   ```
5. **Mac app:** `npm run desktop:build`, then:
   ```bash
   codesign --verify --deep --strict apps/desktop/src-tauri/target/release/bundle/macos/Crate.app
   ```
   and the hand checks in the checklist below.
6. **Sign-off:** fill in [the checklist](release-checklist.md) in the release pull request.
7. **Merge, tag and publish:**
   - Website: upload `apps/web/out` to any static host. It needs no server; `trailingSlash` routes work on plain file hosting.
   - Mac app: attach `Crate_X.Y.Z_aarch64.dmg` to the GitHub release, with the Gatekeeper note (right-click → Open the first time).
   - 💰 Later: Developer ID signing and notarisation (`APPLE_ID`, `APPLE_TEAM_ID` and an app-specific password as CI secrets), which removes the Gatekeeper step.

## Rollback

- Website: publish the previous `out` folder. Stored data stays; new versions must keep reading data written by older ones (there's no down-migration, so a release that changes storage needs extra care and a test that opens a library written by the previous version).
- Mac app: install the previous `.dmg`. The library refuses to open a database from a newer schema version rather than damage it.

## Browser support

Tested on every release: current Chromium (Chrome, Edge), WebKit (Safari 18 or later) and Firefox, on desktop and phone layouts. Needed features: IndexedDB, `crypto.subtle`, Web Locks (falls back gracefully), and OPFS where present (IndexedDB otherwise).

Firefox can't be started by Playwright on the macOS 27 machine this was built on ("Could not find profile folder", also outside Playwright), so the Firefox run happens in CI on Linux.
