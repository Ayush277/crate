/** Colours a folder can be given, as in Google Drive. Stored per device with the other preferences. */
export const FOLDER_COLOURS = [
  { id: "red", name: "Red", hex: "#e5484d" },
  { id: "orange", name: "Orange", hex: "#f76b15" },
  { id: "yellow", name: "Yellow", hex: "#e2a336" },
  { id: "green", name: "Green", hex: "#30a46c" },
  { id: "teal", name: "Teal", hex: "#12a594" },
  { id: "blue", name: "Blue", hex: "#0090ff" },
  { id: "purple", name: "Purple", hex: "#8e4ec6" },
  { id: "pink", name: "Pink", hex: "#d6409f" },
  { id: "grey", name: "Grey", hex: "#8b8d98" },
] as const;

export type FolderColourId = (typeof FOLDER_COLOURS)[number]["id"];

export const colourHex = (id: string | undefined): string | null => FOLDER_COLOURS.find((c) => c.id === id)?.hex ?? null;

/** Up to this many files and folders can be pinned to the sidebar. */
export const MAX_PINS = 20;

export function togglePin(pins: readonly string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id].slice(-MAX_PINS);
}
