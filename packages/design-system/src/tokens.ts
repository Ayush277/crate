/**
 * Crate design tokens — "White sheet on a quiet desk".
 *
 * This file is the single source of truth. `src/tokens.css` is generated from it
 * (`npm run tokens -w @crate/design-system`) and a unit test fails if the two drift.
 */

export type Theme = "light" | "dark";
export type ThemedValue = Readonly<Record<Theme, string>>;

/** Semantic colours. Components use these through CSS variables, never raw hex. */
export const colors = {
  "bg-app": { light: "#F1F2F4", dark: "#0D0E10" },
  "bg-surface": { light: "#FFFFFF", dark: "#151619" },
  "bg-raised": { light: "#FFFFFF", dark: "#1D1E23" },
  "bg-sunken": { light: "#EFF0F3", dark: "#0F1013" },
  "bg-hover": { light: "#14152B0B", dark: "#FFFFFF0F" },
  "bg-selected": { light: "#2747D912", dark: "#7088FF24" },
  "border-subtle": { light: "#E7E8EC", dark: "#26272D" },
  border: { light: "#D9DBE1", dark: "#33343C" },
  "border-strong": { light: "#B0B3BD", dark: "#4C4E59" },
  text: { light: "#15161C", dark: "#EDEEF2" },
  "text-2": { light: "#4D505B", dark: "#A8AAB6" },
  "text-3": { light: "#636671", dark: "#8E909D" },
  accent: { light: "#2747D9", dark: "#7088FF" },
  "accent-hover": { light: "#1E3AB8", dark: "#8B9DFF" },
  "accent-ink": { light: "#FFFFFF", dark: "#0B0F2A" },
  ok: { light: "#1D7A4C", dark: "#4CC38A" },
  warn: { light: "#9A6110", dark: "#E0A64A" },
  danger: { light: "#C2362B", dark: "#F07167" },
  // The bell's colours, bright enough to tell apart at a glance. Each -ink is for a number on them.
  "signal-bad": { light: "#D92D20", dark: "#FF6B60" },
  "signal-bad-ink": { light: "#FFFFFF", dark: "#2A0502" },
  "signal-soon": { light: "#F5B80B", dark: "#FFC93C" },
  "signal-soon-ink": { light: "#221900", dark: "#221900" },
  "signal-good": { light: "#16804A", dark: "#3DD68C" },
  "signal-good-ink": { light: "#FFFFFF", dark: "#00210F" },
  // Syntax colours for code and data viewers. Each passes AA on surface and sunken backgrounds.
  "syntax-keyword": { light: "#6B46C9", dark: "#B9A1FF" },
  "syntax-string": { light: "#1B7046", dark: "#5FD196" },
  "syntax-number": { light: "#A84716", dark: "#F59E6E" },
  "syntax-property": { light: "#2C55B8", dark: "#8EADFF" },
  "syntax-tag": { light: "#A6302A", dark: "#F5857C" },
} as const satisfies Record<string, ThemedValue>;

/** File-family hues. Functional only: glyphs ≤ 20px, always beside the extension. */
export const fileFamilies = {
  sheet: { light: "#1F8A55", dark: "#4FCB8C" },
  doc: { light: "#3567D6", dark: "#7FA2FF" },
  slide: { light: "#D2602A", dark: "#F2915F" },
  pdf: { light: "#C7372D", dark: "#F2766C" },
  code: { light: "#7553D6", dark: "#A98CFF" },
  media: { light: "#16879A", dark: "#4CC6D8" },
  archive: { light: "#8A6A3C", dark: "#C9A46D" },
  other: { light: "#736D62", dark: "#8A857B" },
} as const satisfies Record<string, ThemedValue>;

export type FileFamily = keyof typeof fileFamilies;

/** The hairline comes from the border colour, so every theme gets edges in its own tone. */
export const shadows = {
  "elev-0": { light: "0 0 0 1px var(--border-subtle)", dark: "0 0 0 1px var(--border-subtle)" },
  "elev-1": {
    light: "0 0 0 1px var(--border-subtle), 0 1px 2px #14152B12",
    dark: "0 0 0 1px var(--border-subtle), 0 1px 2px #00000059",
  },
  "elev-2": {
    light: "0 0 0 1px #14152B12, 0 2px 6px -1px #14152B12, 0 14px 32px -10px #14152B29",
    dark: "0 0 0 1px var(--border), 0 4px 10px -2px #00000073, 0 16px 32px -8px #00000099",
  },
  "elev-3": {
    light: "0 0 0 1px #14152B14, 0 10px 24px -8px #14152B24, 0 36px 72px -20px #14152B47",
    dark: "0 0 0 1px var(--border), 0 16px 32px -8px #000000A6, 0 36px 72px -16px #000000BF",
  },
} as const satisfies Record<string, ThemedValue>;

/** Theme-independent tokens. */
export const scalars = {
  "radius-xs": "4px",
  "radius-sm": "8px",
  "radius-md": "10px",
  "radius-lg": "14px",
  "radius-xl": "18px",
  "motion-press": "80ms",
  "motion-fast": "140ms",
  "motion-base": "200ms",
  "motion-slow": "280ms",
  "ease-out": "cubic-bezier(.2,.8,.2,1)",
  "ease-in-out": "cubic-bezier(.4,0,.2,1)",
  "sidebar-w": "244px",
  "sidebar-rail-w": "60px",
  "titlebar-h": "48px",
  "tabstrip-h": "40px",
  "toolbar-h": "40px",
  "z-sticky": "10",
  "z-dropdown": "20",
  "z-overlay": "30",
  "z-dialog": "40",
  "z-toast": "50",
  "z-palette": "60",
} as const satisfies Record<string, string>;

export const densities = {
  compact: { "row-h": "30px", "control-h": "28px" },
  default: { "row-h": "38px", "control-h": "32px" },
  comfortable: { "row-h": "46px", "control-h": "36px" },
} as const;

export type Density = keyof typeof densities;

/** Type scale: [size px, line-height px]. */
export const typeScale = {
  "2xs": [11, 14],
  xs: [12, 16],
  sm: [13, 18],
  md: [14, 20],
  lg: [16, 24],
  xl: [22, 28],
  "display-s": [32, 34],
  "display-m": [44, 46],
  "display-l": [64, 64],
} as const satisfies Record<string, readonly [number, number]>;

/** Text/background pairs that must meet WCAG AA (4.5:1) in both themes. */
export const contrastPairs: ReadonlyArray<readonly [keyof typeof colors, keyof typeof colors]> = [
  ["text", "bg-app"],
  ["text", "bg-surface"],
  ["text-2", "bg-app"],
  ["text-2", "bg-surface"],
  ["text-2", "bg-sunken"],
  ["text-3", "bg-surface"],
  ["text-3", "bg-app"],
  ["text-3", "bg-sunken"],
  ["accent", "bg-surface"],
  ["accent", "bg-app"],
  ["accent-ink", "accent"],
  ["ok", "bg-surface"],
  ["warn", "bg-surface"],
  ["danger", "bg-surface"],
  ["signal-bad-ink", "signal-bad"],
  ["signal-soon-ink", "signal-soon"],
  ["signal-good-ink", "signal-good"],
  ["syntax-keyword", "bg-surface"],
  ["syntax-keyword", "bg-sunken"],
  ["syntax-string", "bg-surface"],
  ["syntax-string", "bg-sunken"],
  ["syntax-number", "bg-surface"],
  ["syntax-number", "bg-sunken"],
  ["syntax-property", "bg-surface"],
  ["syntax-property", "bg-sunken"],
  ["syntax-tag", "bg-surface"],
  ["syntax-tag", "bg-sunken"],
];
