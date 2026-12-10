# Release checklist

Copy into the release pull request and tick each line. A line that can't be ticked needs a note saying why and who accepted it.

## Version 0.1.0 (Phase 8), 11 Dec 2026

### Automated

- [x] `npm run check`: lint, types, unit tests, build, E2E in Chromium (desktop and Pixel 7)
- [x] WebKit and iPhone 15: `npm run e2e:matrix` (WebKit projects; 81 of 81 passed)
- [ ] Firefox: runs in CI only (doesn't start on this Mac). **Not yet run: nothing has been pushed.**
- [x] Rust tests: `npm run desktop:test`
- [x] `npm audit --omit=dev`: 0 vulnerabilities
- [ ] `cargo audit`: not installed yet (security review S8)
- [x] Version test: every manifest matches `version.ts`

### Security and accessibility

- [x] [Security review](security-review.md) done; its fixes merged (S1, S3, S4, S5, S6)
- [x] [Accessibility audit](accessibility-audit.md) done; automated checks pass in Chromium and WebKit
- [ ] Screen reader pass (VoiceOver): **not done**, the audit's top follow-up

### Mac app

- [x] `npm run desktop:build` produces `Crate.app` and the `.dmg`
- [x] `codesign --verify --deep --strict` passes (ad-hoc, hardened runtime)
- [x] Launches; the library page loads under the app's security policy; the View menu reaches the page
- [ ] Add Files… opens the Open dialog and imports (fixed after the first try; **rebuilt app not tried yet**)
- [ ] Finder drop imports; folders are skipped with a message
- [ ] Download and export open the Save dialog and write the file
- [ ] Edit, save, quit, reopen: the change is kept
- [ ] Settings → Storage shows the library path, usage and Show in Finder
- [ ] A web link opens in the default browser, not in the app window
- [ ] 💰 Developer ID signature and notarisation (deferred)

### Docs

- [x] README status, roadmap, decision log
- [x] Phase notes ([6](../architecture/phase-6.md), [7 cost plan](../architecture/phase-7-cloud-plan.md)), security review, accessibility audit, this process
- [x] `CHANGELOG.md`

### Sign-off

- [ ] Product owner: ______ (date) — needed before tagging `v0.1.0`
