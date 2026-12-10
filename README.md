# Crate

Everything in one workspace: a local-first file workspace for web and macOS.

**Status:** Phase 1 (application foundation) complete. The shell, design system, command palette,
tabs, settings and a marketing skeleton work. Crate does not open files yet; import arrives in Phase 2.

## Run it

Requires Node 22.18+ (24 recommended, see `.nvmrc`).

```bash
npm install
npm run dev          # http://localhost:3100  (marketing at /, app at /app/)
```

## Check it

```bash
npm run check        # lint, typecheck, unit tests, static build, end-to-end tests
```

Individual steps: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`.
The first end-to-end run needs a browser: `npx playwright install chromium` (inside `apps/web`).

## Layout

```
apps/web                 Next.js app, static export (out/) for web and, later, Tauri
  app/                   Routes: / marketing, /formats, /shortcuts, /open-source, /app/* workspace
  src/components/shell   App shell: sidebar, title bar, tabs, palette, shortcuts
  src/lib                Prefs, shortcut registry, tabs reducer, places, format plan, licences
  e2e/                   Playwright tests (run against the static export)
packages/design-system   Tokens (src/tokens.ts → generated tokens.css), Tailwind v4 theme
packages/ui              Primitives: Button, Menu, Dialog, Tooltip, Segmented, Toast, CommandPalette…
docs/                    Product, design, architecture and decision records
```

Design tokens are edited in `packages/design-system/src/tokens.ts`; run
`npm run tokens -w @crate/design-system` to regenerate the CSS. A test fails if they drift, and
every text/background pair is checked for WCAG AA contrast in both themes.

## Docs

- [Master brief](docs/product/master-brief.md) (source of truth)
- [Phase 1 notes](docs/architecture/phase-1.md)
- [Accretion analysis](docs/design/01-accretion-analysis.md) · [Directions](docs/design/02-visual-directions.md) · [Tokens](docs/design/03-design-tokens.md) · [Core screens](docs/design/04-core-screens.md)
- [Sitemap and IA](docs/product/sitemap-and-ia.md) · [Roadmap](docs/product/roadmap.md)
- [Risks and library evaluation](docs/architecture/risks-and-library-evaluation.md) · [Decision log](docs/decisions/README.md)
