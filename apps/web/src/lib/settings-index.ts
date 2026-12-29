import type { SettingsSectionId } from "./places.ts";

export interface SettingEntry {
  /** As written on the setting itself, which is how it is found on the page. */
  label: string;
  section: SettingsSectionId;
  words: string;
}

const e = (section: SettingsSectionId, label: string, words = ""): SettingEntry => ({ section, label, words });

/** Every setting, for the search box above Settings. */
export const SETTINGS: readonly SettingEntry[] = [
  e("appearance", "Language", "hindi english french spanish translate"),
  e("appearance", "Theme", "dark light night mode system"),
  e("appearance", "Style", "theme look skin design glass professional plain simple minimal pure white black work office no distractions terminal blocks newspaper retro arcade sketchbook clay blueprint nightfall night sky stars mountains cool"),
  e("appearance", "Typeface", "font fonts letters"),
  e("appearance", "Text size", "font bigger smaller zoom large"),
  e("appearance", "Documents and notes", "font document markdown"),
  e("appearance", "Code and plain text", "font mono monospace"),
  e("appearance", "When Crate opens", "start home last file launch"),
  e("appearance", "Density", "compact spacing rows height"),
  e("appearance", "Colours", "colors preset theme palette"),
  e("appearance", "In dark mode", "night theme second"),
  e("appearance", "Glass", "transparency see-through frosted solid blur"),
  e("appearance", "Background colour", "color tint strength"),
  e("appearance", "Corners", "round sharp square radius"),
  e("appearance", "Accent colour", "color highlight button blue"),
  e("appearance", "Blur previews", "privacy hide pictures"),
  e("appearance", "Add files", "upload import choose"),
  e("appearance", "Welcome note", "tips intro help"),
  e("appearance", "Files open with", "file bar notes toolbar hide"),
  e("appearance", "On a phone, files open", "mobile full screen reading"),
  e("appearance", "Check spelling", "spell dictionary grammar misspelt"),
  e("ai", "Read text inside files", "search index contents"),
  e("ai", "Read scanned pages and pictures", "ocr scan image text"),
  e("ai", "Name new files by what's inside", "rename auto name numbers"),
  e("ai", "Sort new files into folders", "auto sort organise tidy"),
  e("ai", "Look for dates in files", "due date deadline reminder"),
  e("ai", "Choose your AI", "ai claude gemini openrouter openai chatgpt ollama free key api assistant model chat"),
  e("ai", "Claude Code and Codex", "mcp terminal command line connect other ai apps cursor suggest"),
  e("extras", "Money", "menu place add expenses spending budget show hide"),
  e("extras", "Plan", "menu place add planner tasks calendar show hide"),
  e("extras", "Saved", "menu place add youtube videos links read later show hide"),
  e("extras", "Team", "menu place add share approvals show hide"),
  e("extras", "Jobs above an open file", "ready buttons ask ai file bar hide"),
  e("storage", "Your files", "count size space used"),
  e("storage", "Full backup", "zip export save copy download"),
  e("storage", "Copy in Google Drive", "cloud sync free storage"),
  e("storage", "Copies in a folder", "automatic backup daily weekly schedule zip"),
  e("storage", "Restore from a backup", "import recover zip"),
  e("storage", "Duplicate files", "copies clean up free space"),
  e("storage", "Where files are kept", "location folder disk database"),
  e("storage", "Where bytes are kept", "location browser storage indexeddb"),
  e("storage", "Persistent storage", "browser keep protect"),
  e("storage", "Erase all files", "delete remove everything wipe"),
  e("storage", "Reset preferences", "default restore settings"),
  e("shortcuts", "Shortcuts", "keyboard keys hotkey"),
  e("mac", "Show Crate in the menu bar", "mac tray top"),
  e("mac", "Search from anywhere", "mac shortcut spotlight keys"),
  e("mac", "Drop shelf", "mac drag"),
  e("mac", "Copy history", "mac clipboard paste"),
  e("mac", "Widgets on the desktop", "mac glass widget"),
  e("mac", "Open when the Mac starts", "login startup launch"),
  e("mac", "Right-click in Finder", "mac services menu"),
  e("mac", "Snip", "mac screenshot screen capture"),
  e("formats", "Formats", "default app open with word excel pdf types"),
  e("connections", "Connected folders", "folder drive dropbox onedrive icloud"),
  e("account", "Account", "sign in out login profile email"),
  e("account", "Sync and cloud backup", "google drive phone devices"),
  e("account", "Working together", "team share live collaborate"),
  e("account", "What's stored where", "privacy data"),
  e("about", "Crate website", "go to website home page site"),
  e("about", "About & licences", "version copyright open source creator"),
];

const plain = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();

/** Settings that have every word typed, the ones named that way first. `shown` turns a label into the chosen language. */
export function findSettings(query: string, shown: (label: string) => string = (l) => l, from: readonly SettingEntry[] = SETTINGS): SettingEntry[] {
  const words = plain(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  return from
    .flatMap((s) => {
      const name = plain(`${shown(s.label)} ${s.label}`);
      const all = `${name} ${s.words} ${s.section}`;
      if (!words.every((w) => all.includes(w))) return [];
      return { s, rank: name.startsWith(words[0]!) ? 0 : words.every((w) => name.includes(w)) ? 1 : 2 };
    })
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.s);
}

let wanted: string | null = null;
/** The setting to show once its page has opened. */
export const wantSetting = (label: string) => {
  wanted = label;
};
export const takeWanted = (): string | null => {
  const w = wanted;
  wanted = null;
  return w;
};
