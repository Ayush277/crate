# Phase 1 — Application foundation

Completed 10 Dec 2026.

## What works

| Area | Behaviour | Tested by |
|---|---|---|
| Static export | `next build` writes `apps/web/out/` (17 pages, trailing-slash URLs) | build, all E2E |
| Design system | Tokens generated from `tokens.ts`; light/dark; three densities | unit: sync, contrast (AA, both themes) |
| Theme | Light / Dark / Match system; no flash on load (inline boot script); follows OS changes live | E2E: palette → dark, reload persists; settings arrow keys |
| Sidebar | Full / rail (≥1024 collapsible with ⌘\, rail at 768–1023) / drawer (<768) | E2E: collapse persists; mobile drawer |
| Tabs | Open, switch, close, reopen (last 10), cycle, arrow-key roving focus, Delete closes, persisted | unit reducer; E2E round trip |
| Command palette | ⌘K / Ctrl+K; places, settings sections, theme, density, tabs, sidebar, help | unit; E2E |
| Shortcuts | One registry drives handler, palette hints, tooltips, dialog (?), Settings and `/shortcuts` | unit matcher; E2E G-then-S |
| Settings | Appearance, Storage (real `navigator.storage` figures, persistence request, reset with confirm), Shortcuts, Formats, About & licences | E2E |
| Marketing | Home, format plan, shortcuts, open-source licences | E2E, axe |
| Accessibility | Skip link, landmarks, roving tabs, labelled controls, focus rings | axe (WCAG 2.1 AA, serious+critical) on 6 pages × 2 themes |

## Deliberate limits in this phase

- **No files yet.** Places show honest empty states marked "Coming later · Phase 2". No import button is shown until import works.
- **Inspector panel deferred** to Phase 2: with no files there is nothing to inspect, and an empty panel would be a placeholder.
- **Tab shortcuts use ⌥ (Alt) on the web.** Browsers reserve ⌘T, ⌘W and ⌘, and pages cannot override them. The Tauri build will map native ⌘ shortcuts through the app menu.
- **Preferences live in `localStorage`** (validated with Zod, corrupt values repaired field by field). File metadata will use IndexedDB in Phase 2.
- **Close buttons on tabs are mouse-only**; keyboard and screen-reader users close tabs with Delete or ⌥W (keeps the tablist valid for assistive tech).

## Changes from the Phase 0 plan

- **npm workspaces instead of pnpm** (decision 0009): pnpm isn't installed on this machine and npm workspaces need no global install. Revisit if install times or hoisting become a problem.
- **TypeScript 6.0, not 7.0**: typescript-eslint and eslint-config-next require `<6.1`.
- **Segmented control is hand-written** rather than Radix Radio Group: Radix moved focus on arrow keys without selecting in our setup. Ours follows the WAI-ARIA radio-group pattern and is tested.
- **`text-3` light darkened** to `#686256` so placeholder text passes AA on the sunken input background.

## Commands

```bash
npm run check   # lint → typecheck → 76 unit tests → build → 25 Playwright tests
```
