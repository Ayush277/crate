# Three visual directions for Crate

All three keep Accretion's principles (one accent, real product as the hero, quiet depth, dense
interior) and differ in temperament. All fonts are SIL OFL 1.1 and on Google Fonts (₹0).

## A. Paper & Graphite  *(recommended)*

A calm, document-first workspace. Files feel like well-kept paper in a good folder.

- **Ground:** warm paper `#F6F4EF` (app chrome), white `#FFFFFF` for the document/sheet canvas.
- **Ink:** graphite `#18171A`, secondary `#57534B`.
- **Accent:** Crate cobalt `#2747D9`: selection, focus, primary action, links. Nothing else.
- **Type:** Geist (UI + display) and Geist Mono (paths, sizes, cell refs, code).
- **Shape:** 6px controls, 10–12px panels, hairline borders, layered low shadows.
- **Dark theme:** warm charcoal `#141311`, cobalt lifts to `#7088FF`.
- **Feels like:** Craft's reading comfort + Finder's order + Linear's precision.

## B. Night Shift

A keyboard-first, dark-first power tool. Raycast/Linear temperament.

- **Ground:** charcoal `#0F0F11`, raised `#18181B`.
- **Ink:** `#ECECEF`, secondary `#9A9AA3`.
- **Accent:** phosphor green `#3DDC97`.
- **Type:** Inter + JetBrains Mono.
- **Shape:** 8px radii, 1px light borders on dark, command palette as the main entry point.
- **Feels like:** a developer tool.
- **Why not first:** office documents and spreadsheets are read on white paper; a dark-first identity
  fights the content most people bring. Green also collides with "saved/success" semantics.

## C. Format Index

Swiss/editorial. White, black, hairline rules instead of cards; colour only encodes file type.

- **Ground:** pure white; ink `#111111`.
- **Accent:** none; six file-family hues carry all colour (sheets green, docs blue, slides orange, PDF red, code violet, media teal).
- **Type:** IBM Plex Sans + IBM Plex Mono.
- **Shape:** 0–2px radii, 1px rules, table-like layouts everywhere.
- **Feels like:** Finder list view crossed with a printed catalogue.
- **Why not first:** without a single action colour, primary actions and selection become ambiguous; can feel austere for a consumer product.

## Recommendation: A, borrowing one system from C and one from B

Choose **Paper & Graphite** because:

1. Crate's content is documents, sheets, PDFs and slides, which are designed on white. A paper-toned
   shell lets the white canvas read as "the file" and the chrome as "the workspace".
2. One action colour (cobalt) gives unambiguous selection in grids, lists and text, where selection
   is the most frequent state in the product.
3. It is closest to Accretion's warmth and restraint without copying its orange or its dark product.
4. Geist is OFL, has a matching mono for file sizes and cell references, and renders well at 11–13px.

Borrowed:
- From **C**: the file-family hue system, limited to 16px format glyphs and filter chips (functional colour only).
- From **B**: the keyboard-first model (⌘K palette, documented shortcuts) and a fully designed dark theme.

**Approval needed:** confirm direction A (or pick B/C) before Phase 1 tokens are implemented.
