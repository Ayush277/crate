# Phased implementation plan (₹0 initial budget)

Each phase ends with a runnable app, passing tests and updated docs. Nothing in Phases 0–6 needs a
paid service. Items that would cost money are marked 💰 and need explicit approval.

| Phase | Scope | Exit criteria (tested) |
|---|---|---|
| **0 · Discovery** ✅ | Reference analysis, directions, tokens, IA, screen specs, risks | Direction and core screens approved |
| **1 · Foundation** ✅ ([notes](../architecture/phase-1.md)) | npm workspaces; `apps/web` (Next.js, `output: 'export'`, TS strict); `packages/design-system` (tokens → CSS vars + Tailwind theme); `packages/ui` (Radix-based Button, Input, Menu, Dialog, Tabs, Tooltip, Toast, Palette); app shell with sidebar, tab strip, ⌘K, theme (inspector moved to Phase 2); marketing home skeleton; ESLint, Vitest, Playwright, GitHub Actions | Shell navigates; theme persists; palette runs real commands; keyboard-only walkthrough passes; axe has no serious issues; no visible control is a placeholder |
| **2 · Local file manager** ✅ ([notes](../architecture/phase-2.md)) | `packages/file-core` (format registry, signature sniffing, hashing); storage adapter (IndexedDB + OPFS); import via picker/drop/paste; Library list/grid; search, sort, type filters; folders; rename, move, duplicate, star, trash/restore/delete forever; inspector panel; tabs persisted | Import → find → open → rename → trash → restore round trip in E2E; data survives reload; storage quota shown truthfully |
| **3 · Viewers** ✅ ([notes](../architecture/phase-3.md)) | PDF (PDF.js), images, SVG (sanitised), text/Markdown, JSON/XML/YAML (CodeMirror read-only + tree), CSV (virtualised grid) | Corpus files open; malformed files show specific errors; limits documented in the registry |
| **4 · Editing** ✅ ([notes](../architecture/phase-4.md)) | Spreadsheet value editing + sort/filter + export (CSV/XLSX via SheetJS) with fidelity banner; Crate docs (Tiptap) with autosave; DOCX import (Mammoth) and export (`docx`); Markdown export; recovery after crash | Edit → save → reload → export → re-import tests per format; no silent loss |
| **5 · More formats** ✅ ([notes](../architecture/phase-5.md), [spike](../architecture/spikes/pptx-viewing.md)) | PPTX view (spike first) + outline fallback; ZIP listing/safe extract; audio/video; large-file performance pass | Spike report; perf budgets met (e.g. 100k-row CSV scrolls smoothly) |
| **6 · macOS** ✅ built ([notes](../architecture/phase-6.md); hand check of the real app pending) | Tauri 2 shell; native open/save; Finder drag-in; menus; SQLite metadata; local unsigned `.app`/`.dmg` | Same E2E suite against the desktop build; 💰 signing/notarisation deferred (Apple Developer Program) |
| **7 · Optional cloud** 📝 cost plan written, waiting for approval ([plan](../architecture/phase-7-cloud-plan.md)) | Accounts, sync, sharing (only if wanted) | 💰 Needs a cost plan before any work |
| **8 · Quality & release** ✅ done; checklist awaiting sign-off ([checklist](../release/release-checklist.md)) | Security review, accessibility audit, browser matrix, docs, release process | Checklist signed off |

### Upgrades (from the addenda; phases not renumbered)

| Priority | Scope | State |
|---|---|---|
| **P0** | PDF annotations with local saving and annotated export; View/Edit switch; details sidebar; new files and folders with name and location | ✅ built ([notes](../architecture/upgrades-p0.md)); browser E2E pending |
| **P1** | Focus and full screen | ✅ built |
| **P1** | PDF tools: rearrange, turn, remove, extract, split, merge | ✅ built; browser E2E pending |
| **P1** | Convert… (see decision 0038) | ✅ built; browser E2E pending |
| **P1** | AI split pane (manual copy and paste; see decision 0039) | ✅ built; browser E2E pending |
| **P2** | Connected folders, read-only, including cloud drives' synced folders and external drives (decision 0040) | ✅ built; browser E2E and Mac hand check pending |
| **P2** | Direct Google Drive / Dropbox / OneDrive sign-in; optional login and sync | Optional Google sign-in with profiles and feedback is built on Supabase's free plan (decision 0072). Drive access and sync are not built: they need provider registration and the Phase 7 cost plan approved (decisions 0040, 0041) |
| **Team** | Live editing of Crate documents, Markdown and text through an end-to-end encrypted relay; edit and view links; Team page (decision 0069) | ✅ built and checked in the browser with three people. No hosted relay: teams run `npm run relay` or host it. Spreadsheets not live yet |
| **Team, next** | Accounts, team spaces with named members, a hosted relay, comments and version history | Not built: needs accounts and a hosted service, so the Phase 7 cost plan first |
| **P1** | App languages: Hindi, Spanish, French (decision 0070) | ✅ built for navigation, menus, Library and Settings; longer messages still English |
| **P1** | Print or save as PDF; PDF to Word, Crate document or text with OCR; spell check (decision 0071) | ✅ built |

## Proposed first Phase 1 slice (after approval)

1. Workspace + tooling + CI (½ day).
2. Tokens and fonts, light/dark, verified contrast (½ day).
3. UI primitives with tests (1–2 days).
4. App shell + routes + palette + shortcuts registry (1–2 days).
5. Marketing home skeleton using the same tokens (1 day).
