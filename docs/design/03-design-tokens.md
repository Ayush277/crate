# Design tokens (draft, direction A: Paper & Graphite)

Tokens are CSS custom properties, exposed to Tailwind as theme values in Phase 1
(`packages/design-system`). Names are semantic; components never use raw hex.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg-app` | `#F6F4EF` | `#141311` | Shell, sidebar, marketing light band |
| `--bg-surface` | `#FFFFFF` | `#1C1B18` | Panels, lists, menus, document canvas |
| `--bg-raised` | `#FFFFFF` | `#24231F` | Popovers, dialogs |
| `--bg-sunken` | `#EEEBE4` | `#100F0D` | Inputs, code, table headers |
| `--bg-hover` | `#18171A0A` | `#FFFFFF0D` | Row/button hover |
| `--bg-selected` | `#2747D914` | `#7088FF24` | Selected row, selected cell range |
| `--border-subtle` | `#E7E3DA` | `#2A2925` | Dividers |
| `--border` | `#D9D4C8` | `#36342F` | Inputs, panels |
| `--border-strong` | `#BAB4A6` | `#4A4842` | Focused-within, grid lines on hover |
| `--text` | `#18171A` | `#EDEAE3` | Primary |
| `--text-2` | `#57534B` | `#A9A49A` | Secondary, metadata |
| `--text-3` | `#857F74` | `#7A766D` | Placeholder, disabled-ish (≥4.5:1 on `--bg-surface` checked in Phase 1) |
| `--accent` | `#2747D9` | `#7088FF` | Primary action, selection, focus, links |
| `--accent-hover` | `#1E3AB8` | `#8B9DFF` | |
| `--accent-ink` | `#FFFFFF` | `#0B0F2A` | Text on accent |
| `--focus-ring` | `0 0 0 2px var(--bg-surface), 0 0 0 4px var(--accent)` | same | All focusable controls |
| `--ok` | `#1D7A4C` | `#4CC38A` | Saved, valid |
| `--warn` | `#A86A12` | `#E0A64A` | Unsupported-feature notices |
| `--danger` | `#C2362B` | `#F07167` | Delete, failed save, invalid |

### File-family hues (functional only: glyphs, chips)

| Family | Light | Dark | Formats |
|---|---|---|---|
| `--ff-sheet` | `#1F8A55` | `#4FCB8C` | xlsx, xls, ods, csv, tsv |
| `--ff-doc` | `#3567D6` | `#7FA2FF` | docx, odt, md, txt, Crate doc |
| `--ff-slide` | `#D2602A` | `#F2915F` | pptx, odp |
| `--ff-pdf` | `#C7372D` | `#F2766C` | pdf |
| `--ff-code` | `#7553D6` | `#A98CFF` | json, xml, yaml, sql, log, source |
| `--ff-media` | `#16879A` | `#4CC6D8` | images, svg, audio, video |
| `--ff-archive` | `#8A6A3C` | `#C9A46D` | zip |

Rule: a family hue never fills an area larger than 20×20px and never carries text meaning on its own
(always paired with an extension label).

## Typography

Fonts: **Geist** (400/500/600) and **Geist Mono** (400/500), self-hosted via `next/font`, SIL OFL 1.1.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `text-2xs` | 11 / 14 | 500 | Column headers, badges, status bar |
| `text-xs` | 12 / 16 | 400–500 | Metadata, sidebar counts, tab labels |
| `text-sm` | 13 / 18 | 400–500 | **App base**: lists, menus, buttons, inputs |
| `text-md` | 14 / 20 | 500 | Panel titles, dialog body |
| `text-lg` | 16 / 24 | 400 | Document body (Crate docs), marketing body |
| `text-xl` | 20 / 26 | 600 | App page titles (max size inside the app) |
| `display-s` | 32 / 34 | 600 | Marketing H3 |
| `display-m` | 44 / 46 | 600 | Marketing H2 |
| `display-l` | 64 / 64 | 600 | Marketing H1 (clamp 40→64) |

Tracking: `-0.02em` at ≥20px, `0` below. Numbers in tables use `font-variant-numeric: tabular-nums`.
Inputs on touch devices render at 16px to avoid iOS zoom.

## Space, size, radius

- **Space (4px base):** 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 128.
- **Control heights:** 24 (xs, inline), 28 (sm, toolbars), 32 (md, default), 40 (lg, marketing/touch). Touch targets ≥44px on coarse pointers.
- **Row density:** compact 28, default 32, comfortable 40 (user setting).
- **Layout:** sidebar 232 (collapsible to 52), inspector 300, tab strip 36, toolbar 40, macOS titlebar 44 with 78px traffic-light inset.
- **Radius:** `r-xs 3` (tags, cells' focus), `r-sm 6` (buttons, inputs), `r-md 8` (menus, popovers), `r-lg 12` (panels, dialogs), `r-xl 16` (marketing frames). Fully round only for avatars, toggles, and the spinner.

## Elevation

| Token | Value (light) | Use |
|---|---|---|
| `shadow-0` | `0 0 0 1px var(--border-subtle)` | Flat panels |
| `shadow-1` | `0 0 0 1px #18171A0F, 0 1px 1px #18171A0A, 0 2px 4px -1px #18171A0A` | Cards, thumbnails |
| `shadow-2` | `0 0 0 1px #18171A14, 0 4px 8px -2px #18171A14, 0 12px 24px -6px #18171A1A` | Menus, popovers |
| `shadow-3` | `0 0 0 1px #18171A14, 0 16px 32px -8px #18171A29, 0 32px 64px -16px #18171A29` | Dialogs, palette |

Dark theme replaces shadows with a lighter 1px ring (`#FFFFFF14`) plus a dark drop.

## Motion

| Token | Duration | Easing | Use |
|---|---|---|---|
| `motion-press` | 80ms | linear | Button press |
| `motion-fast` | 140ms | `cubic-bezier(.2,.8,.2,1)` | Hover, fade, tab switch |
| `motion-base` | 200ms | `cubic-bezier(.2,.8,.2,1)` | Menus, popovers, palette |
| `motion-slow` | 280ms | `cubic-bezier(.4,0,.2,1)` | Inspector/sidebar slide, sheet |

`prefers-reduced-motion: reduce` → all transforms off, opacity only, ≤80ms. No looping decoration in
the app. Progress indicators are the only continuous motion.

## Z-order

`base 0 · sticky 10 · dropdown 20 · overlay 30 · dialog 40 · toast 50 · palette 60`.

## Iconography

Lucide (ISC), 16px in app at 1.5px stroke, 20px in marketing. Format glyphs are Crate-drawn: a 16px
rounded square in the family hue with a 2–4 letter extension label.
