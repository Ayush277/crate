/**
 * Crate design tokens — direction A, "Paper & Graphite".
 *
 * This file is the single source of truth. `src/tokens.css` is generated from it
 * (`npm run tokens -w @crate/design-system`) and a unit test fails if the two drift.
 */

export type Theme = "light" | "dark";
export type ThemedValue = Readonly<Record<Theme, string>>;

/** Semantic colours. Components use these through CSS variables, never raw hex. */
export const colors = {
  "bg-app": { light: "#F6F4EF", dark: "#141311" },
  "bg-surface": { light: "#FFFFFF", dark: "#1C1B18" },
  "bg-raised": { light: "#FFFFFF", dark: "#24231F" },
  "bg-sunken": { light: "#EEEBE4", dark: "#100F0D" },
  "bg-hover": { light: "#18171A0A", dark: "#FFFFFF0D" },
  "bg-selected": { light: "#2747D914", dark: "#7088FF24" },
  "border-subtle": { light: "#E7E3DA", dark: "#2A2925" },
  border: { light: "#D9D4C8", dark: "#36342F" },
  "border-strong": { light: "#BAB4A6", dark: "#4A4842" },
  text: { light: "#18171A", dark: "#EDEAE3" },
  "text-2": { light: "#57534B", dark: "#A9A49A" },
  "text-3": { light: "#686256", dark: "#8A857B" },
  accent: { light: "#2747D9", dark: "#7088FF" },
  "accent-hover": { light: "#1E3AB8", dark: "#8B9DFF" },
  "accent-ink": { light: "#FFFFFF", dark: "#0B0F2A" },
  ok: { light: "#1D7A4C", dark: "#4CC38A" },
  warn: { light: "#9A6110", dark: "#E0A64A" },
  danger: { light: "#C2362B", dark: "#F07167" },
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

export const shadows = {
  "elev-0": { light: "0 0 0 1px #E7E3DA", dark: "0 0 0 1px #2A2925" },
  "elev-1": {
    light: "0 0 0 1px #18171A0F, 0 1px 1px #18171A0A, 0 2px 4px -1px #18171A0A",
    dark: "0 0 0 1px #FFFFFF12, 0 1px 2px #00000066",
  },
  "elev-2": {
    light: "0 0 0 1px #18171A14, 0 4px 8px -2px #18171A14, 0 12px 24px -6px #18171A1A",
    dark: "0 0 0 1px #FFFFFF14, 0 4px 8px -2px #00000080, 0 12px 24px -6px #00000099",
  },
  "elev-3": {
    light: "0 0 0 1px #18171A14, 0 16px 32px -8px #18171A29, 0 32px 64px -16px #18171A29",
    dark: "0 0 0 1px #FFFFFF1A, 0 16px 32px -8px #000000A6, 0 32px 64px -16px #000000B3",
  },
} as const satisfies Record<string, ThemedValue>;

/** Theme-independent tokens. */
export const scalars = {
  "radius-xs": "3px",
  "radius-sm": "6px",
  "radius-md": "8px",
  "radius-lg": "12px",
  "radius-xl": "16px",
  "motion-press": "80ms",
  "motion-fast": "140ms",
  "motion-base": "200ms",
  "motion-slow": "280ms",
  "ease-out": "cubic-bezier(.2,.8,.2,1)",
  "ease-in-out": "cubic-bezier(.4,0,.2,1)",
  "sidebar-w": "232px",
  "sidebar-rail-w": "52px",
  "titlebar-h": "44px",
  "tabstrip-h": "36px",
  "toolbar-h": "40px",
  "z-sticky": "10",
  "z-dropdown": "20",
  "z-overlay": "30",
  "z-dialog": "40",
  "z-toast": "50",
  "z-palette": "60",
} as const satisfies Record<string, string>;

export const densities = {
  compact: { "row-h": "28px", "control-h": "28px" },
  default: { "row-h": "32px", "control-h": "32px" },
  comfortable: { "row-h": "40px", "control-h": "36px" },
} as const;

export type Density = keyof typeof densities;

/** Type scale: [size px, line-height px]. */
export const typeScale = {
  "2xs": [11, 14],
  xs: [12, 16],
  sm: [13, 18],
  md: [14, 20],
  lg: [16, 24],
  xl: [20, 26],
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
