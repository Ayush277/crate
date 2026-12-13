import { contrastRatio } from "@crate/design-system";

/**
 * Theme presets and a custom accent colour, layered over the design-system tokens as CSS
 * variables on <html>. Every preset passes the same contrast bars as the base theme (see
 * themes.test.ts), and a custom accent is darkened or lightened until it does too.
 */

export type Mode = "light" | "dark";
type Vars = Partial<Record<"--bg-app" | "--bg-surface" | "--bg-raised" | "--bg-sunken" | "--bg-selected" | "--border-subtle" | "--border" | "--border-strong" | "--text" | "--text-2" | "--text-3" | "--accent" | "--accent-hover" | "--accent-ink", string>>;

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  light: Vars;
  dark: Vars;
}

/** The base theme's surface and text colours, for contrast checks against presets that keep them. */
export const BASE: Record<Mode, Required<Pick<Vars, "--bg-app" | "--bg-surface" | "--text" | "--text-2" | "--text-3" | "--accent" | "--accent-ink">>> = {
  light: { "--bg-app": "#F6F4EF", "--bg-surface": "#FFFFFF", "--text": "#18171A", "--text-2": "#57534B", "--text-3": "#686256", "--accent": "#2747D9", "--accent-ink": "#FFFFFF" },
  dark: { "--bg-app": "#141311", "--bg-surface": "#1C1B18", "--text": "#EDEAE3", "--text-2": "#A9A49A", "--text-3": "#8A857B", "--accent": "#7088FF", "--accent-ink": "#0B0F2A" },
};

export const THEME_PRESETS: ThemePreset[] = [
  { id: "crate", name: "Crate", description: "Warm paper and ink blue. The default.", light: {}, dark: {} },
  {
    id: "slate",
    name: "Slate",
    description: "Cool greys with a calm blue, like most modern work apps.",
    light: {
      "--bg-app": "#F3F5F8", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#EAEEF3",
      "--border-subtle": "#E2E7EE", "--border": "#D3DAE3", "--border-strong": "#AEB8C6",
      "--text": "#111827", "--text-2": "#4B5563", "--text-3": "#5F6B7A",
      "--accent": "#2563EB", "--accent-hover": "#1D4ED8", "--accent-ink": "#FFFFFF", "--bg-selected": "#2563EB14",
    },
    dark: {
      "--bg-app": "#0F1318", "--bg-surface": "#161B22", "--bg-raised": "#1D232C", "--bg-sunken": "#0B0E12",
      "--border-subtle": "#232A33", "--border": "#2F3742", "--border-strong": "#465160",
      "--text": "#E6EAF0", "--text-2": "#A3ADBA", "--text-3": "#8691A0",
      "--accent": "#6EA0FF", "--accent-hover": "#8DB4FF", "--accent-ink": "#08101F", "--bg-selected": "#6EA0FF24",
    },
  },
  {
    id: "forest",
    name: "Forest",
    description: "Soft sage surfaces and a deep green accent.",
    light: {
      "--bg-app": "#F2F5F0", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#E8EEE5",
      "--border-subtle": "#E0E7DC", "--border": "#CFD9CA", "--border-strong": "#A9B8A2",
      "--text": "#152015", "--text-2": "#4A5747", "--text-3": "#5C6A58",
      "--accent": "#1F7A4D", "--accent-hover": "#18633E", "--accent-ink": "#FFFFFF", "--bg-selected": "#1F7A4D14",
    },
    dark: {
      "--bg-app": "#111611", "--bg-surface": "#171E17", "--bg-raised": "#1E271E", "--bg-sunken": "#0C100C",
      "--border-subtle": "#242E24", "--border": "#2F3B2F", "--border-strong": "#465746",
      "--text": "#E5ECE3", "--text-2": "#A4B1A1", "--text-3": "#869483",
      "--accent": "#5CCB8F", "--accent-hover": "#79D8A4", "--accent-ink": "#08170F", "--bg-selected": "#5CCB8F24",
    },
  },
  {
    id: "rose",
    name: "Rose",
    description: "Blush neutrals with a raspberry accent.",
    light: {
      "--bg-app": "#FAF4F4", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#F3E9EA",
      "--border-subtle": "#EEE2E3", "--border": "#E2D2D4", "--border-strong": "#C2ABAE",
      "--text": "#1F1416", "--text-2": "#5E4B4E", "--text-3": "#6F5B5E",
      "--accent": "#C0265B", "--accent-hover": "#A11E4B", "--accent-ink": "#FFFFFF", "--bg-selected": "#C0265B14",
    },
    dark: {
      "--bg-app": "#171112", "--bg-surface": "#1F1719", "--bg-raised": "#281E20", "--bg-sunken": "#110C0D",
      "--border-subtle": "#302427", "--border": "#3D2E31", "--border-strong": "#57444A",
      "--text": "#F1E7E8", "--text-2": "#B8A5A8", "--text-3": "#9A878A",
      "--accent": "#FF7AA2", "--accent-hover": "#FF97B6", "--accent-ink": "#24060F", "--bg-selected": "#FF7AA224",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Deep navy in dark mode and crisp white in light, with a violet accent.",
    light: {
      "--bg-app": "#F5F5FA", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#ECECF5",
      "--border-subtle": "#E4E4F0", "--border": "#D4D4E4", "--border-strong": "#AFAFC7",
      "--text": "#14142B", "--text-2": "#4D4D68", "--text-3": "#60607C",
      "--accent": "#6D4AE0", "--accent-hover": "#5938C7", "--accent-ink": "#FFFFFF", "--bg-selected": "#6D4AE014",
    },
    dark: {
      "--bg-app": "#0B0D1A", "--bg-surface": "#121527", "--bg-raised": "#191C33", "--bg-sunken": "#080914",
      "--border-subtle": "#1F2340", "--border": "#2A2F52", "--border-strong": "#40466E",
      "--text": "#E7E8F5", "--text-2": "#A6A9C7", "--text-3": "#8A8DAD",
      "--accent": "#A08CFF", "--accent-hover": "#B5A6FF", "--accent-ink": "#120A33", "--bg-selected": "#A08CFF24",
    },
  },
  {
    id: "contrast",
    name: "High contrast",
    description: "Pure black and white with strong borders, for the clearest reading.",
    light: {
      "--bg-app": "#FFFFFF", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#F2F2F2",
      "--border-subtle": "#8A8A8A", "--border": "#5C5C5C", "--border-strong": "#000000",
      "--text": "#000000", "--text-2": "#1F1F1F", "--text-3": "#333333",
      "--accent": "#0033CC", "--accent-hover": "#002699", "--accent-ink": "#FFFFFF", "--bg-selected": "#0033CC1F",
    },
    dark: {
      "--bg-app": "#000000", "--bg-surface": "#000000", "--bg-raised": "#0D0D0D", "--bg-sunken": "#000000",
      "--border-subtle": "#8A8A8A", "--border": "#B3B3B3", "--border-strong": "#FFFFFF",
      "--text": "#FFFFFF", "--text-2": "#E6E6E6", "--text-3": "#CCCCCC",
      "--accent": "#8FB3FF", "--accent-hover": "#B3CCFF", "--accent-ink": "#000000", "--bg-selected": "#8FB3FF33",
    },
  },
];

export const presetById = (id: string) => THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0]!;

// ---- Colour maths -------------------------------------------------------------------------

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = (rgb: number[]) => `#${rgb.map((v) => clamp(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const fromHex = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Mixes `hex` toward white (t > 0) or black (t < 0). */
export function shade(hex: string, t: number): string {
  const rgb = fromHex(hex);
  return toHex(rgb.map((v) => (t >= 0 ? v + (255 - v) * t : v * (1 + t))));
}

export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);

/**
 * A custom accent made readable: in light mode it's darkened, in dark mode lightened, until it
 * stands out from the surface (3:1, as for controls) and its text reaches 4.5:1. Returns the
 * colours to use and whether the original had to change.
 */
export function readableAccent(hex: string, surface: string, mode: Mode): { accent: string; hover: string; ink: string; adjusted: boolean } {
  let accent = hex.toUpperCase();
  const step = mode === "light" ? -0.06 : 0.06;
  const inkFor = (a: string) => (contrastRatio("#FFFFFF", a) >= contrastRatio("#111111", a) ? "#FFFFFF" : "#111111");
  let adjusted = false;
  for (let i = 0; i < 20; i++) {
    const ink = inkFor(accent);
    if (contrastRatio(accent, surface) >= 3 && contrastRatio(ink, accent) >= 4.5) break;
    accent = shade(accent, step);
    adjusted = true;
  }
  return { accent, hover: shade(accent, mode === "light" ? -0.12 : 0.15), ink: inkFor(accent), adjusted };
}

/** The CSS variables to set on <html> for a preset, mode and optional custom accent. Empty for the plain default. */
export function themeVars(presetId: string, mode: Mode, customAccent: string): Record<string, string> {
  const preset = presetById(presetId);
  const vars: Record<string, string> = { ...preset[mode] };
  if (isHex(customAccent)) {
    const surface = vars["--bg-surface"] ?? BASE[mode]["--bg-surface"];
    const a = readableAccent(customAccent, surface, mode);
    vars["--accent"] = a.accent;
    vars["--accent-hover"] = a.hover;
    vars["--accent-ink"] = a.ink;
    vars["--bg-selected"] = `${a.accent}${mode === "light" ? "14" : "24"}`;
  }
  return vars;
}

/** Every variable any preset can set, so switching presets clears the old ones. */
export const THEMED_VARS = [...new Set(THEME_PRESETS.flatMap((p) => [...Object.keys(p.light), ...Object.keys(p.dark)]).concat(["--accent", "--accent-hover", "--accent-ink", "--bg-selected"]))];

/** Last applied variables, read by the boot script so the first paint already has them. */
export const THEME_VARS_KEY = "crate.themeVars.v1";

export function applyThemeVars(mode: Mode, vars: Record<string, string>) {
  const root = document.documentElement;
  for (const v of THEMED_VARS) root.style.removeProperty(v);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  try {
    if (Object.keys(vars).length) localStorage.setItem(THEME_VARS_KEY, JSON.stringify({ mode, vars }));
    else localStorage.removeItem(THEME_VARS_KEY);
  } catch {
    /* private mode */
  }
}

/** Boot-script fragment: re-applies the stored variables when the mode still matches. Expects `t` to hold the resolved mode. */
export const themeVarsBoot = `var tv=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_VARS_KEY)})||"null");if(tv&&tv.mode===t){for(var k in tv.vars)document.documentElement.style.setProperty(k,tv.vars[k]);}`;
