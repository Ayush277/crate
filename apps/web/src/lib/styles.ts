import { atOnce, defaultLook, type Look } from "./themes";

/**
 * Styles change how Crate is built, not only its colours: its lines, corners, shadows, type, buttons and
 * what's selected (app/app/styles.css). Each has colours made for it (STYLE_PRESETS in lib/themes.ts),
 * and any of the colour themes can be used with any style.
 */
export const STYLE_IDS = ["glass", "pro", "terminal", "blocks", "newspaper", "retro", "arcade", "sketch", "clay", "blueprint", "nightfall"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export interface Style {
  id: StyleId;
  name: string;
  note: string;
  /** Its typeface, unless another one is picked. */
  font: string;
  /** Its typeface runs wide or small, so text is set a little smaller or bigger to match. */
  scale?: number;
  /** Too decorative to read at length or to line up figures: open files keep Crate's usual typeface. */
  display?: true;
  /** The light it's made for. Either works. */
  best: "light" | "dark" | null;
}

const SANS = "ui-sans-serif, system-ui, sans-serif";
export const STYLES: readonly Style[] = [
  { id: "glass", name: "Glass", note: "Clear panes on one flat colour. Crate's own.", font: `"Inter Crate", ${SANS}`, best: null },
  { id: "pro", name: "Professional", note: "Clean white or soft black. Nothing moves, glows or asks for attention.", font: `"Inter Crate", ${SANS}`, best: null },
  { id: "terminal", name: "Terminal", note: "Glowing text on black, square boxes and a blinking cursor.", font: `"JetBrains Mono Crate", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`, scale: 0.95, display: true, best: "dark" },
  { id: "blocks", name: "Blocks", note: "Thick outlines, hard shadows and loud colour.", font: `"Space Grotesk Crate", ${SANS}`, best: "light" },
  { id: "newspaper", name: "Newspaper", note: "Big serif headlines and thin rules on cream paper.", font: `"Source Serif 4 Crate", ui-serif, Georgia, serif`, scale: 1.04, best: "light" },
  { id: "retro", name: "Retro", note: "Grey windows and raised buttons, like a computer in 1995.", font: `Tahoma, Geneva, Verdana, "DejaVu Sans", ${SANS}`, best: "light" },
  { id: "arcade", name: "Arcade", note: "Chunky pixels and bright lights, like a games cabinet.", font: `"Pixelify Sans Crate", ${SANS}`, scale: 1.07, display: true, best: "dark" },
  { id: "sketch", name: "Sketchbook", note: "Pencil lines and handwriting on dotted paper.", font: `"Shantell Sans Crate", ${SANS}`, display: true, best: "light" },
  { id: "clay", name: "Clay", note: "Soft, puffy shapes you could squeeze.", font: `"Nunito Crate", ${SANS}`, scale: 1.02, best: "light" },
  { id: "blueprint", name: "Blueprint", note: "White lines on drafting blue, drawn to a grid.", font: `"IBM Plex Sans Crate", ${SANS}`, best: "dark" },
  { id: "nightfall", name: "Nightfall", note: "Blue glass over mountains at dusk, under the stars.", font: `var(--font-geist-sans), ${SANS}`, best: "dark" },
];
export const styleById = (id: string): Style => STYLES.find((s) => s.id === id) ?? STYLES[0]!;

/** The typeface setting that means "whatever the style uses". */
export const STYLE_FONT = "style";

/** How Crate's own look was set up, kept while another style is on. */
export interface OwnLook {
  theme: "light" | "dark" | "system";
  themePreset: string;
  accent: string;
  appFont: string;
  look: Look;
}

/**
 * The settings that put a style on: its colours, its typeface and the light it's made for. Leaving
 * Crate's own look keeps how that was set up, and going back to it brings all of it back.
 */
export function putOn(id: StyleId, now: OwnLook & { style: StyleId; ownLook: OwnLook | null }): Partial<OwnLook & { style: StyleId; ownLook: OwnLook | null }> {
  if (id === now.style) return {};
  if (id === "glass") return { ...(now.ownLook ?? { themePreset: "crate", accent: "", appFont: "inter", look: defaultLook }), style: id, ownLook: null };
  const { theme, themePreset, accent, appFont, look } = now;
  return {
    style: id,
    themePreset: id,
    accent: "",
    appFont: STYLE_FONT,
    look: { ...defaultLook, own: look.own },
    theme: styleById(id).best ?? theme,
    ownLook: now.style === "glass" ? { theme, themePreset, accent, appFont, look } : now.ownLook,
  };
}

/** Sets the style on the page, which app/app/styles.css goes by. Crate's own is the page without one. */
export function applyStyle(id: StyleId): () => void {
  const root = document.documentElement;
  atOnce(() => {
    if (id === "glass") delete root.dataset.style;
    else root.dataset.style = id;
  });
  return () => {
    delete root.dataset.style;
  };
}

/** Boot-script fragment: the style before anything is painted. Expects `p` to hold the stored settings. */
export const styleBoot = `if(${JSON.stringify(STYLE_IDS.slice(1))}.indexOf(p.style)>=0&&location.pathname.indexOf("/app")===0)document.documentElement.dataset.style=p.style;`;
