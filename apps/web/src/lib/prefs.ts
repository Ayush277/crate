import { defaultGraph, graphSchema } from "./graph/options.ts";
import { z } from "zod";
import { fontVarsBoot } from "./fonts";
import { STYLE_FONT, STYLE_IDS, styleBoot } from "./styles";
import { defaultLook, themeVars, themeVarsBoot } from "./themes";

export const PREFS_KEY = "crate.prefs.v1";

const lookSchema = z.object({
  own: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#7C3AED"),
  darkPreset: z.string().max(32).catch(""),
  glass: z.enum(["clear", "frosted", "solid"]).catch("clear"),
  tint: z.enum(["none", "soft", "strong"]).catch("soft"),
  corners: z.enum(["sharp", "normal", "round"]).catch("normal"),
});

export const prefsSchema = z.object({
  theme: z.enum(["system", "light", "dark"]).catch("system"),
  density: z.enum(["compact", "default", "comfortable"]).catch("default"),
  /** A colour preset from lib/themes.ts. */
  themePreset: z.string().max(32).catch("crate"),
  /** More on the look (see Look in lib/themes.ts). */
  look: lookSchema.catch(defaultLook),
  /** How Crate is built: its lines, corners, type and buttons (lib/styles.ts). */
  style: z.enum(STYLE_IDS).catch("pro"),
  /** 2 since Professional became the look Crate starts with (see `dressed`). */
  looks: z.number().catch(2),
  /** How Crate's own look was set up, while another style is on. */
  ownLook: z.object({ theme: z.enum(["light", "dark", "system"]), themePreset: z.string().max(32), accent: z.string().regex(/^(#[0-9a-fA-F]{6})?$/), appFont: z.string().max(32), look: lookSchema }).nullable().catch(null),
  /** A custom accent colour (#RRGGBB), or "" for the preset's own. */
  accent: z.string().regex(/^(#[0-9a-fA-F]{6})?$/).catch(""),
  /** Accent colours saved for later. */
  savedAccents: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(12).catch([]),
  /** Typefaces for the app, for documents and notes, and for code (ids from lib/fonts.ts), and how big the app's text is. */
  appFont: z.string().max(32).catch("inter"),
  docFont: z.string().max(32).catch("app"),
  codeFont: z.string().max(32).catch("geist-mono"),
  textSize: z.enum(["small", "default", "large", "larger"]).catch("default"),
  /** Where Crate starts: the file or page left open last time, or Home. */
  startAt: z.enum(["last", "home"]).catch("last"),
  sidebarCollapsed: z.boolean().catch(false),
  libraryView: z.enum(["list", "compact", "grid", "gallery"]).catch("list"),
  /** Home's files: which ones, in what order, and how they're drawn (apart from the Library's own view). */
  homeTab: z.enum(["recent", "starred", "added", "edited", "all"]).catch("recent"),
  homeSort: z.enum(["latest", "oldest", "name", "nameDesc", "largest", "smallest", "kind"]).catch("latest"),
  homeView: z.enum(["list", "compact", "grid", "gallery"]).catch("gallery"),
  /** How many times each tool was opened, so the ones used most come first. */
  toolUses: z.record(z.string(), z.number()).catch({}),
  sortKey: z.enum(["name", "modified", "size", "kind"]).catch("name"),
  sortDir: z.enum(["asc", "desc"]).catch("asc"),
  inspector: z.boolean().catch(false),
  assistant: z.boolean().catch(false),
  /** The file page's top section (location, name and actions); hidden gives the file more room. */
  fileHeader: z.boolean().catch(true),
  /** Grey notes above files (what saving keeps, how formulas work). Warnings always show. */
  fileTips: z.boolean().catch(true),
  /** On a phone, an opened file fills the screen with nothing around it. */
  phoneRead: z.boolean().catch(true),
  assistantWidth: z.number().int().min(300).max(900).catch(400),
  /** Files and folders pinned to the sidebar, by id, in order. */
  pinned: z.array(z.string().min(1).max(64)).max(20).catch([]),
  /** Folder id → colour id (see lib/pins.ts). */
  folderColours: z.record(z.string(), z.string().max(16)).catch({}),
  /** Links drawn between files in the graph, as pairs of file ids (see lib/graph/links.ts). */
  fileLinks: z.array(z.tuple([z.string().min(1).max(64), z.string().min(1).max(64)])).max(5000).catch([]),
  /** The graph's filters, groups, look and forces. */
  graph: graphSchema.catch(defaultGraph),
  /** Add files opens the file picker straight away, without the sheet that explains what's supported. */
  addDirect: z.boolean().catch(false),
  /** Blur the pictures of files' contents in lists until pointed at, for shared screens. */
  blurPreviews: z.boolean().catch(false),
  /** Places added to the menu (EXTRAS in lib/places.ts). Null until Crate has looked at which ones are in use. */
  extraPlaces: z.array(z.string().max(20)).max(20).nullable().catch(null),
  /** The line above an open file with the jobs that suit it. */
  fileJobs: z.boolean().catch(true),
  /** The sidebar groups that are folded away. */
  navClosed: z.array(z.string().max(20)).max(20).catch([]),
  /** How PDFs open: a comfortable reading size, the whole page, the page's width, or a fixed zoom. */
  pdfView: z.union([z.enum(["auto", "page", "width"]), z.number().min(0.25).max(4)]).catch("auto"),
  /** Spreadsheets: the row of formatting tools above the grid. */
  sheetTools: z.boolean().catch(true),
  /** Reading: the page's colour, and how text is set. */
  readPaper: z.enum(["auto", "warm", "grey", "night"]).catch("auto"),
  readSize: z.number().min(0.8).max(2).catch(1),
  readFace: z.enum(["sans", "serif"]).catch("sans"),
  readSpacing: z.enum(["tight", "normal", "loose"]).catch("normal"),
  readWidth: z.enum(["narrow", "normal", "wide"]).catch("normal"),
  /** PDFs with two pages side by side. */
  pdfSpread: z.boolean().catch(false),
  /** Read aloud: how fast, and the chosen voice ("" picks one for the text's language). */
  readSpeed: z.number().min(0.5).max(2).catch(1),
  readVoice: z.string().max(200).catch(""),
  /** Auto-scroll, 1 (slow) to 10. */
  scrollSpeed: z.number().int().min(1).max(10).catch(3),
  /** Read the text inside files on this device so search finds words in them. */
  readText: z.boolean().catch(true),
  /** New files whose names say nothing (94856.xlsx) get one from the words inside them. Needs readText. */
  autoName: z.boolean().catch(true),
  /** New files added to the top of the library go into the folder they belong in (bills, college…). */
  autoSort: z.boolean().catch(true),
  /** Due dates and last dates found inside files: shown on Home and said when they're close. Needs readText. */
  fileDates: z.boolean().catch(true),
  /** The browser's own spell check in documents, notes, plain text and sheet cells. */
  spellcheck: z.boolean().catch(true),
  /** The language of Crate's own menus and messages (decision 0070). */
  language: z.enum(["en", "hi", "es", "fr"]).catch("en"),
  /** Live editing (decision 0069): the name and colour others see, and the relay to use for new live files. */
  liveName: z.string().max(60).catch(""),
  liveColor: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#2f6fdb"),
  relayUrl: z.string().max(300).catch(""),
  /** Read scanned PDF pages and pictures with OCR (slower; also on this device). */
  ocr: z.boolean().catch(true),
  /** The AI this person connected (lib/ai/providers.ts). "none" until they pick one. */
  aiProvider: z.enum(["none", "openrouter", "gemini", "claude", "openai", "ollama"]).catch("none"),
  /** Auto uses a quick model to talk and a strong one for work on files. */
  aiMode: z.enum(["auto", "fast", "smart"]).catch("auto"),
  /** An exact model chosen for one of them, by its id there. */
  aiModels: z.record(z.string(), z.string().max(120)).catch({}),
  /** OpenRouter: only models that promise not to keep what they're sent. */
  aiNoKeep: z.boolean().catch(false),
  claudeModel: z.string().min(1).max(64).catch("claude-opus-5-5"),
  ollamaModel: z.string().min(1).max(64).catch("llama3.2"),
  ollamaUrl: z.string().url().max(200).catch("http://localhost:11434"),
});

export type Prefs = z.infer<typeof prefsSchema>;
export type ThemePref = Prefs["theme"];
export type DensityPref = Prefs["density"];

export const defaultPrefs: Prefs = {
  theme: "system",
  density: "default",
  themePreset: "pro",
  look: defaultLook,
  style: "pro",
  looks: 2,
  ownLook: null,
  accent: "",
  savedAccents: [],
  appFont: STYLE_FONT,
  docFont: "app",
  codeFont: "geist-mono",
  textSize: "default",
  startAt: "last",
  sidebarCollapsed: false,
  libraryView: "list",
  homeTab: "recent",
  homeSort: "latest",
  homeView: "gallery",
  toolUses: {},
  sortKey: "name",
  sortDir: "asc",
  inspector: false,
  assistant: false,
  fileHeader: true,
  fileTips: true,
  phoneRead: true,
  assistantWidth: 400,
  pinned: [],
  folderColours: {},
  fileLinks: [],
  graph: defaultGraph,
  addDirect: false,
  blurPreviews: false,
  extraPlaces: null,
  fileJobs: true,
  navClosed: [],
  pdfView: "auto",
  sheetTools: true,
  readPaper: "auto",
  readSize: 1,
  readFace: "sans",
  readSpacing: "normal",
  readWidth: "normal",
  pdfSpread: false,
  readSpeed: 1,
  readVoice: "",
  scrollSpeed: 3,
  readText: true,
  autoName: true,
  autoSort: true,
  fileDates: true,
  spellcheck: true,
  language: "en",
  liveName: "",
  liveColor: "#2f6fdb",
  relayUrl: "",
  ocr: true,
  aiProvider: "none",
  aiMode: "auto",
  aiModels: {},
  aiNoKeep: false,
  claudeModel: "claude-opus-5-5",
  ollamaModel: "llama3.2",
  ollamaUrl: "http://localhost:11434",
};

type Stored = Partial<Pick<Prefs, "looks" | "style" | "themePreset" | "accent" | "appFont">>;
/**
 * Professional became the look Crate starts with on 30 December 2026. Someone who never touched the look
 * they had gets it too; anyone who chose a style, a colour or a typeface keeps what they chose.
 */
const untouched = (p: Stored) => !p.looks && (p.style ?? "glass") === "glass" && (p.themePreset ?? "crate") === "crate" && !p.accent && (p.appFont ?? "inter") === "inter";
function dressed(p: Stored): Stored {
  return p.looks ? p : untouched(p) ? { ...p, looks: 2, style: "pro", themePreset: "pro", appFont: STYLE_FONT } : { style: "glass", themePreset: "crate", appFont: "inter", ...p, looks: 2 };
}

/** Parses stored JSON. Unknown or corrupt values fall back field by field, never throw. */
export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return defaultPrefs;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return defaultPrefs;
    return prefsSchema.parse({ ...defaultPrefs, ...dressed(parsed) });
  } catch {
    return defaultPrefs;
  }
}

export function loadPrefs(): Prefs {
  try {
    return parsePrefs(window.localStorage.getItem(PREFS_KEY));
  } catch {
    return defaultPrefs;
  }
}

/** Returns false when storage is unavailable (private mode, blocked site data). */
export function savePrefs(p: Prefs): boolean {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

/** Boot-script fragment: the look somebody starts with, inside the app only. Mirrors `dressed`. */
const lookBoot = `var fresh=!p.looks&&(p.style||"glass")==="glass"&&(p.themePreset||"crate")==="crate"&&!p.accent&&(p.appFont||"inter")==="inter"&&location.pathname.indexOf("/app")===0;if(fresh)p.style="pro";`;

/**
 * Inline script run before first paint so the page never flashes the wrong theme.
 * Kept dependency-free; mirrors parsePrefs + resolveTheme.
 */
export const themeBootScript = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  PREFS_KEY,
)})||"{}");${lookBoot}var t=p.theme==="light"||p.theme==="dark"?p.theme:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var d=p.density==="compact"||p.density==="comfortable"?p.density:"default";document.documentElement.dataset.theme=t;document.documentElement.dataset.density=d;if(fresh){var pv=${JSON.stringify({ light: themeVars("pro", "light", ""), dark: themeVars("pro", "dark", "") })}[t];for(var v in pv)document.documentElement.style.setProperty(v,pv[v]);}else{${themeVarsBoot}}${fontVarsBoot}${styleBoot}}catch(e){}})();`;
