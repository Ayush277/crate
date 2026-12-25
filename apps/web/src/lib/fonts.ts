import { STYLE_FONT, styleById } from "./styles";

/** The typefaces offered in Settings → Appearance. They ship with Crate (app/fonts.css), so nothing loads from another site. */
export interface FontChoice {
  id: string;
  name: string;
  note: string;
  /** The CSS family, with fallbacks for letters the typeface doesn't have. */
  css: string;
}

const SANS = "ui-sans-serif, system-ui, sans-serif";
const SERIF = "ui-serif, Georgia, 'Times New Roman', serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export const APP_FONTS: readonly FontChoice[] = [
  { id: "inter", name: "Inter", note: "Clear at small sizes", css: `"Inter Crate", ${SANS}` },
  { id: "geist", name: "Geist", note: "Crate's first typeface", css: `var(--font-geist-sans), ${SANS}` },
  { id: "plex", name: "IBM Plex Sans", note: "Formal, engineered", css: `"IBM Plex Sans Crate", ${SANS}` },
  { id: "source", name: "Source Sans", note: "Quiet, compact", css: `"Source Sans 3 Crate", ${SANS}` },
  { id: "roboto", name: "Roboto", note: "Familiar from Android", css: `"Roboto Crate", ${SANS}` },
  { id: "open", name: "Open Sans", note: "Open and friendly", css: `"Open Sans Crate", ${SANS}` },
  { id: "dm", name: "DM Sans", note: "Modern, geometric", css: `"DM Sans Crate", ${SANS}` },
  { id: "figtree", name: "Figtree", note: "Light and rounded", css: `"Figtree Crate", ${SANS}` },
  { id: "atkinson", name: "Atkinson", note: "Made for low vision", css: `"Atkinson Hyperlegible Next Crate", ${SANS}` },
  { id: "system", name: "System", note: "Your device's own", css: `system-ui, -apple-system, "Segoe UI", sans-serif` },
];

/** Documents and notes: any of the above, or a serif. "app" follows the app's typeface. */
export const DOC_FONTS: readonly FontChoice[] = [
  { id: "app", name: "Same as the app", note: "", css: "inherit" },
  { id: "source-serif", name: "Source Serif", note: "", css: `"Source Serif 4 Crate", ${SERIF}` },
  { id: "lora", name: "Lora", note: "", css: `"Lora Crate", ${SERIF}` },
  { id: "georgia", name: "Georgia", note: "", css: SERIF.replace("ui-serif, ", "") },
  ...APP_FONTS,
];

export const CODE_FONTS: readonly FontChoice[] = [
  { id: "geist-mono", name: "Geist Mono", note: "", css: `var(--font-geist-mono), ${MONO}` },
  { id: "jetbrains", name: "JetBrains Mono", note: "", css: `"JetBrains Mono Crate", ${MONO}` },
  { id: "source-code", name: "Source Code Pro", note: "", css: `"Source Code Pro Crate", ${MONO}` },
  { id: "system-mono", name: "System", note: "", css: MONO },
];

export const TEXT_SIZES = { small: 0.93, default: 1, large: 1.1, larger: 1.2 } as const;
export type TextSize = keyof typeof TEXT_SIZES;

const cssOf = (list: readonly FontChoice[], id: string) => (list.find((f) => f.id === id) ?? list[0]!).css;

/** The CSS variables the choices become. The website keeps its own look, so they're only set inside the app. */
export function fontVars(p: { appFont: string; docFont: string; codeFont: string; textSize: TextSize; style?: string }): Record<string, string> {
  const style = p.appFont === STYLE_FONT ? styleById(p.style ?? "") : null;
  return {
    "--app-font": style ? style.font : cssOf(APP_FONTS, p.appFont),
    "--app-mono": cssOf(CODE_FONTS, p.codeFont),
    "--app-text": String(Math.round((TEXT_SIZES[p.textSize] ?? 1) * (style?.scale ?? 1) * 100) / 100),
    "--doc-font": cssOf(DOC_FONTS, p.docFont),
    // Open files, when the app's own typeface isn't one to read a page in (app/app/styles.css).
    "--file-font": style?.display ? APP_FONTS[0]!.css : "inherit",
  };
}

/** The last ones used, so the first paint already has them. */
export const FONT_VARS_KEY = "crate.fontVars.v1";

export function applyFontVars(vars: Record<string, string>): () => void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  try {
    localStorage.setItem(FONT_VARS_KEY, JSON.stringify(vars));
  } catch {
    /* private mode */
  }
  return () => {
    for (const k of Object.keys(vars)) root.style.removeProperty(k);
  };
}

/** Boot-script fragment: the stored choices, or the default typeface, before anything is painted. */
export const fontVarsBoot = `if(location.pathname.indexOf("/app")===0){var fv=JSON.parse(localStorage.getItem(${JSON.stringify(FONT_VARS_KEY)})||"null")||${JSON.stringify({ "--app-font": APP_FONTS[0]!.css })};for(var f in fv)document.documentElement.style.setProperty(f,fv[f]);}`;
