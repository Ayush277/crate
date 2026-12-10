# Accretion reference: design analysis

Inspected 10 Dec 2026 at 1440×900 and 375×812, with computed styles read from the live page.
Accretion is a Framer SaaS template for a project-management product. We take its principles, not
its branding, copy, illustrations, layouts or task-board concepts.

## What the page is made of

| Layer | Observation (measured) |
|---|---|
| Ground | Warm off-white `#F8F6F1` for light bands; near-black `#0A0A0A`–`#171717` for dark bands. |
| Neutrals | A strict grey ramp (Tailwind *neutral*): `#FAFAFA #E5E5E5 #D4D4D4 #A1A1A1 #737373 #525252 #404040 #171717 #0A0A0A`. No tinted greys. |
| Accent | One hot orange (`#FF6207`, `#E26B08`, `#CE3000` for pressed) used only on the primary CTA, the "NEW" badge, the AI section headline and one feature tile. |
| Status colours | Pink `#DB2777`, purple `#9333EA`, green `#16A34A` appear only as tiny count badges in the product mock. Colour = information. |
| Type | One family (Switzer) everywhere. H1 56/56 weight 600, H2 40/40 600, lead 20/28 400 in `#525252`, body 16/22.4, nav 14, product UI 11–12 weight 500. Display line-height is 1.0. |
| Radii | Cards 15–16px, inner panels 12px, small controls 7–9px, nav and buttons ~fully rounded on marketing chrome only. |
| Shadows | Layered, almost invisible stacks (5 layers, 1–5% black) plus 1px rings. Dark tiles use a 4px ring the colour of the ground to "cut" them out. |
| Motion | Nav bar compacts on scroll (full width → small centred pill). Sections fade/slide in. Sticky left-hand feature list with a swapping visual on the right. Rive animations in a few tiles. |

## Page structure

1. Floating dark nav (logo, 5 anchors, one orange CTA).
2. Hero: badge, two-line headline, one-line lead, one dark CTA, warm radial "well" graphic.
3. **Full product frame** directly under the hero: a dark, dense, realistic app (sidebar with counts, breadcrumb, view tabs, filter/sort/group toolbar, columns of cards with dates, priorities, avatars).
4. Logo strip, then a warm-to-black horizon transition into the dark half of the page.
5. Bento grid of capabilities (mobile, scale, collaboration, automation) with mini product fragments rather than icons.
6. Four smaller capability items with line icons.
7. Sticky scroll story: left list of four benefits, right canvas swaps the product fragment.
8. AI section, integrations grid grouped by category with counts, testimonials, pricing, FAQ accordion, closing CTA, footer with oversized wordmark.

## Principles worth translating to Crate

1. **Show the product, not adjectives.** The most important image is a real, dense, believable app frame. Crate's hero should show a real workspace with real file types open.
2. **One accent, used sparingly.** Colour is reserved for the primary action and for meaning (status). Everything else is a neutral ramp.
3. **Typographic hierarchy from weight and size, one family.** Tight display leading, generous lead text, small 500-weight UI labels.
4. **Light frame, dense interior.** Marketing chrome is airy; the product inside is compact (11–13px, 28–32px rows).
5. **Bands of light and dark** give rhythm without decorative cards everywhere.
6. **Fragments instead of feature cards.** Each capability is illustrated by a working slice of UI.
7. **Quiet depth.** Elevation comes from hairline rings and multi-layer low-opacity shadows, not blur or glow.
8. **Mobile is a re-composition**, not a shrink: the hero frame becomes a phone frame, nav becomes a menu button.

## What Crate should not take

- Branding, the logo mark, the orange, the radial "well" illustration, copy, testimonials, pricing tables.
- Board/timeline/project concepts: Crate is about files and formats, not tasks.
- Fabricated social proof (logo strips, "4.9/5", "+82 clients", "29% faster"). The brief forbids invented metrics.
- Pill-shaped controls inside the app; the brief asks to avoid excessive pills.
- Switzer: it is under the Fontshare ITF Free Font License, which is free but not open-source. Crate uses SIL OFL fonts to keep licensing simple.
