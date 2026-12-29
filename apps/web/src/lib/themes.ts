import { contrastRatio } from "@crate/design-system";

/**
 * Theme presets and a custom accent colour, layered over the design-system tokens as CSS
 * variables on <html>. Every preset passes the same contrast bars as the base theme (see
 * themes.test.ts), and a custom accent is darkened or lightened until it does too.
 */

export type Mode = "light" | "dark";
type Vars = Partial<Record<"--bg-app" | "--bg-surface" | "--bg-raised" | "--bg-sunken" | "--bg-selected" | "--border-subtle" | "--border" | "--border-strong" | "--text" | "--text-2" | "--text-3" | "--accent" | "--accent-hover" | "--accent-ink" | "--icon-accent" | "--ok" | "--warn" | "--danger" | "--desk" | "--page" | "--scene", string>>;

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  light: Vars;
  dark: Vars;
}

/** The base theme's surface and text colours, for contrast checks against presets that keep them. */
export const BASE: Record<Mode, Required<Pick<Vars, "--bg-app" | "--bg-surface" | "--text" | "--text-2" | "--text-3" | "--accent" | "--accent-ink">>> = {
  light: { "--bg-app": "#F1F2F4", "--bg-surface": "#FFFFFF", "--text": "#15161C", "--text-2": "#4D505B", "--text-3": "#636671", "--accent": "#2747D9", "--accent-ink": "#FFFFFF" },
  dark: { "--bg-app": "#0D0E10", "--bg-surface": "#151619", "--text": "#EDEEF2", "--text-2": "#A8AAB6", "--text-3": "#8E909D", "--accent": "#7088FF", "--accent-ink": "#0B0F2A" },
};

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = (rgb: number[]) => `#${rgb.map((v) => clamp(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const fromHex = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Mixes `hex` toward white (t > 0) or black (t < 0). */
export function shade(hex: string, t: number): string {
  const rgb = fromHex(hex);
  return toHex(rgb.map((v) => (t >= 0 ? v + (255 - v) * t : v * (1 + t))));
}
/** `a` with some of `b` in it. */
function mix(a: string, b: string, t: number): string {
  const [x, y] = [fromHex(a), fromHex(b)];
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
}

/** Every colour of a theme, worked out from its background and accent, with text kept readable on both. */
function fromTwo(app: string, accent: string, mode: Mode): Vars {
  const light = mode === "light";
  const surface = light ? "#FFFFFF" : shade(app, 0.035);
  const text = (base: string, tint: number) => {
    let c = mix(base, accent, tint);
    for (let i = 0; i < 20 && Math.min(contrastRatio(c, app), contrastRatio(c, surface)) < 4.8; i++) c = shade(c, light ? -0.06 : 0.06);
    return c;
  };
  const a = readableAccent(accent, surface, mode);
  return {
    "--bg-app": app,
    "--bg-surface": surface,
    "--bg-raised": light ? "#FFFFFF" : shade(app, 0.07),
    "--bg-sunken": shade(app, light ? -0.04 : -0.3),
    "--border-subtle": shade(app, light ? -0.065 : 0.1),
    "--border": shade(app, light ? -0.13 : 0.15),
    "--border-strong": shade(app, light ? -0.28 : 0.26),
    "--text": mix(light ? "#121216" : "#F0F0F4", accent, 0.05),
    "--text-2": text(light ? "#4B4B55" : "#ABABB7", 0.1),
    "--text-3": text(light ? "#61616C" : "#8E8E9B", 0.1),
    "--accent": a.accent,
    "--accent-hover": a.hover,
    "--accent-ink": a.ink,
    "--bg-selected": `${a.accent}${light ? "14" : "24"}`,
    "--icon-accent": a.accent,
  };
}
const made = (id: string, name: string, description: string, light: [string, string], dark: [string, string]): ThemePreset => ({ id, name, description, light: fromTwo(...light, "light"), dark: fromTwo(...dark, "dark") });

export const THEME_PRESETS: ThemePreset[] = [
  { id: "crate", name: "Crate", description: "Clear glass on a flat, pale blue. The default.", light: {}, dark: {} },
  {
    id: "paper",
    name: "Paper",
    description: "Warm paper and ink blue. How Crate looked at first.",
    light: {
      "--bg-app": "#F6F4EF", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#EEEBE4",
      "--border-subtle": "#E7E3DA", "--border": "#D9D4C8", "--border-strong": "#BAB4A6",
      "--text": "#18171A", "--text-2": "#57534B", "--text-3": "#686256",
    },
    dark: {
      "--bg-app": "#141311", "--bg-surface": "#1C1B18", "--bg-raised": "#24231F", "--bg-sunken": "#100F0D",
      "--border-subtle": "#2A2925", "--border": "#36342F", "--border-strong": "#4A4842",
      "--text": "#EDEAE3", "--text-2": "#A9A49A", "--text-3": "#968F84",
    },
  },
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
    id: "sunset",
    name: "Sunset",
    description: "Warm sand with a burnt-orange accent.",
    light: { "--bg-app": "#FBF5EF", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#F4EADF", "--border-subtle": "#EFE3D6", "--border": "#E3D2C0", "--border-strong": "#C4AB92", "--text": "#201710", "--text-2": "#5E4C3D", "--text-3": "#6E5A49", "--accent": "#C2410C", "--accent-hover": "#A3360A", "--accent-ink": "#FFFFFF", "--bg-selected": "#C2410C14" },
    dark: { "--bg-app": "#16110D", "--bg-surface": "#1E1813", "--bg-raised": "#271F19", "--bg-sunken": "#100C09", "--border-subtle": "#2E251D", "--border": "#3C3026", "--border-strong": "#574739", "--text": "#F3EAE1", "--text-2": "#BBA999", "--text-3": "#9E8C7C", "--accent": "#FF9F5A", "--accent-hover": "#FFB57E", "--accent-ink": "#2A1404", "--bg-selected": "#FF9F5A24" },
  },
  {
    id: "ocean",
    name: "Ocean",
    description: "Sea-glass surfaces and a deep teal accent.",
    light: { "--bg-app": "#F0F6F7", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#E3EEF0", "--border-subtle": "#DAE8EB", "--border": "#C7DADE", "--border-strong": "#9FB9BF", "--text": "#0E1D21", "--text-2": "#41575C", "--text-3": "#52686D", "--accent": "#0E7490", "--accent-hover": "#0B5D74", "--accent-ink": "#FFFFFF", "--bg-selected": "#0E749014" },
    dark: { "--bg-app": "#0A1416", "--bg-surface": "#101C1F", "--bg-raised": "#162629", "--bg-sunken": "#060E10", "--border-subtle": "#1C2D31", "--border": "#263B40", "--border-strong": "#3B565C", "--text": "#E2EFF1", "--text-2": "#9DB5BA", "--text-3": "#82999E", "--accent": "#3DD6E8", "--accent-hover": "#6BE1EF", "--accent-ink": "#031A1E", "--bg-selected": "#3DD6E824" },
  },
  {
    id: "lavender",
    name: "Lavender",
    description: "Soft lilac with a bright violet accent.",
    light: { "--bg-app": "#F7F5FB", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#EEEAF6", "--border-subtle": "#E7E2F1", "--border": "#D8D0E8", "--border-strong": "#B4A8CC", "--text": "#1A1526", "--text-2": "#524A66", "--text-3": "#645B78", "--accent": "#7C3AED", "--accent-hover": "#6527D1", "--accent-ink": "#FFFFFF", "--bg-selected": "#7C3AED14" },
    dark: { "--bg-app": "#13111A", "--bg-surface": "#1A1723", "--bg-raised": "#221E2E", "--bg-sunken": "#0D0B12", "--border-subtle": "#2A2538", "--border": "#363047", "--border-strong": "#4F4766", "--text": "#EEEAF7", "--text-2": "#B3AACA", "--text-3": "#978EAE", "--accent": "#C4A5FF", "--accent-hover": "#D4BCFF", "--accent-ink": "#1C0B3D", "--bg-selected": "#C4A5FF24" },
  },
  {
    id: "graphite",
    name: "Graphite",
    description: "Monochrome zinc, black on white and white on black.",
    light: { "--bg-app": "#F4F4F5", "--bg-surface": "#FFFFFF", "--bg-raised": "#FFFFFF", "--bg-sunken": "#EBEBED", "--border-subtle": "#E4E4E7", "--border": "#D4D4D8", "--border-strong": "#A1A1AA", "--text": "#09090B", "--text-2": "#3F3F46", "--text-3": "#52525B", "--accent": "#18181B", "--accent-hover": "#3F3F46", "--accent-ink": "#FFFFFF", "--bg-selected": "#18181B12", "--icon-accent": "#2747D9" },
    dark: { "--bg-app": "#09090B", "--bg-surface": "#121214", "--bg-raised": "#18181B", "--bg-sunken": "#050506", "--border-subtle": "#222226", "--border": "#2E2E33", "--border-strong": "#46464D", "--text": "#FAFAFA", "--text-2": "#B4B4BB", "--text-3": "#94949C", "--accent": "#F4F4F5", "--accent-hover": "#FFFFFF", "--accent-ink": "#09090B", "--bg-selected": "#F4F4F51F", "--icon-accent": "#7088FF" },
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
  made("black", "Black", "Plain white, or true black for OLED screens, with Crate's blue.", ["#FAFAFA", "#2747D9"], ["#000000", "#8FA2FF"]),
  made("sky", "Sky", "Clear daylight blue.", ["#EFF6FC", "#0B74C4"], ["#0B1219", "#66BEFF"]),
  made("arctic", "Arctic", "Cold blue-greys, easy on the eyes for long hours.", ["#EDF1F6", "#3F6FA0"], ["#1B212B", "#8FBCE6"]),
  made("storm", "Storm", "Quiet blue-grey with almost no colour.", ["#EEF0F3", "#475569"], ["#14181D", "#A9B8CC"]),
  made("mint", "Mint", "Fresh green with a touch of blue.", ["#F0F7F4", "#0F8A6A"], ["#0C1512", "#5FE3BE"]),
  made("olive", "Olive", "Dry leaves and moss.", ["#F5F6EC", "#5C6B12"], ["#12130B", "#C2D35A"]),
  made("neon", "Neon", "Terminal green on near black.", ["#F3F7F2", "#1D7D2E"], ["#060807", "#5BFF7F"]),
  made("gold", "Gold", "Honey and old paper.", ["#FAF6E9", "#8F6400"], ["#15120A", "#F2C14E"]),
  made("coffee", "Coffee", "Milk and roasted brown.", ["#F7F2EC", "#7A4A21"], ["#15110D", "#D9A775"]),
  made("coral", "Coral", "Warm red-orange, like a reef.", ["#FCF3F0", "#D1432F"], ["#17100E", "#FF8A73"]),
  made("cherry", "Cherry", "Deep red on the palest pink.", ["#FBF2F3", "#B5172F"], ["#160D0F", "#FF6B7D"]),
  made("sakura", "Sakura", "Blossom pink.", ["#FDF1F6", "#C43379"], ["#180F14", "#FFA6CF"]),
  made("plum", "Plum", "Rich magenta-purple.", ["#F8F2F8", "#93278F"], ["#160F17", "#EE8BE8"]),
  made("dusk", "Dusk", "Purple evenings with a pink light.", ["#F5F1F8", "#7547A8"], ["#1E1B29", "#F0A8C8"]),
];

const set = (v: [app: string, surface: string, raised: string, sunken: string, subtle: string, line: string, strong: string, text: string, text2: string, text3: string, accent: string, hover: string, ink: string, selected: string], more: Vars = {}): Vars => ({
  "--bg-app": v[0], "--bg-surface": v[1], "--bg-raised": v[2], "--bg-sunken": v[3], "--border-subtle": v[4], "--border": v[5], "--border-strong": v[6],
  "--text": v[7], "--text-2": v[8], "--text-3": v[9], "--accent": v[10], "--accent-hover": v[11], "--accent-ink": v[12], "--bg-selected": v[13], "--icon-accent": v[10], ...more,
});
/** Each style's own colours (lib/styles.ts), under the style's id. --desk is what lies behind the panes, --page the
 * panes themselves in Professional, and --scene how Nightfall's picture is laid over the desk. */
export const STYLE_PRESETS: ThemePreset[] = [
  {
    id: "pro",
    name: "Professional",
    description: "The colours made for the Professional style.",
    light: set(["#FFFFFF", "#FFFFFF", "#FFFFFF", "#F5F5F5", "#E9E9E9", "#D9D9D9", "#8C8C8C", "#0A0A0A", "#454545", "#636363", "#0A0A0A", "#333333", "#FFFFFF", "#0A0A0A12"], { "--desk": "#FFFFFF", "--page": "#FFFFFF" }),
    // Shades, not black: the menu is the darkest, the page a step lighter, and what floats a step above that.
    dark: set(["#121214", "#18181B", "#202024", "#0F0F11", "#27272B", "#36363C", "#7C7C87", "#EFEFF1", "#B9B9C1", "#9A9AA4", "#F4F4F6", "#D8D8DE", "#121214", "#FFFFFF1A"], { "--desk": "#121214", "--page": "#18181B" }),
  },
  {
    id: "terminal",
    name: "Terminal",
    description: "The colours made for the Terminal style.",
    light: set(["#E9EDE0", "#F6F8F0", "#FBFCF7", "#E1E6D6", "#C9D1B8", "#A9B594", "#7C8A66", "#10200E", "#35492F", "#465A3F", "#1B6B1B", "#145214", "#FFFFFF", "#1B6B1B1F"], { "--desk": "#D5DCC6" }),
    dark: set(["#050805", "#080D08", "#0C130C", "#030503", "#16281A", "#24452A", "#3F7A49", "#C9F7C5", "#86CB88", "#6DB071", "#4AF626", "#8BFF6E", "#031003", "#4AF62629"], { "--desk": "#020402" }),
  },
  {
    id: "blocks",
    name: "Blocks",
    description: "The colours made for the Blocks style.",
    light: set(["#FFF6D8", "#FFFFFF", "#FFFFFF", "#FFF1C2", "#E3DBC0", "#1A1A1A", "#1A1A1A", "#141414", "#3A3A3A", "#4D4726", "#5B3DF5", "#4526DB", "#FFFFFF", "#5B3DF529"], { "--desk": "#FFD23F" }),
    dark: set(["#120F1A", "#1B1626", "#241D33", "#0F0C15", "#3A3052", "#F3EEFF", "#F3EEFF", "#F7F3FF", "#C9BFE0", "#B1A6CC", "#C8F031", "#D9FA5E", "#14180A", "#C8F03129"], { "--desk": "#4A25C8" }),
  },
  {
    id: "newspaper",
    name: "Newspaper",
    description: "The colours made for the Newspaper style.",
    light: set(["#F1EBDC", "#F8F4E9", "#FCF9F0", "#EAE2CF", "#DDD4BF", "#BDB196", "#2A241A", "#17130C", "#4A4335", "#5F5744", "#8C1C13", "#6E140D", "#FFFFFF", "#8C1C1317"], { "--desk": "#F8F4E9" }),
    dark: set(["#14120E", "#1A1813", "#211E18", "#0F0D0A", "#2C2820", "#4A4436", "#CFC6B2", "#F1EADB", "#BDB39E", "#9F957F", "#F0A08F", "#F7BDB0", "#2A0B06", "#F0A08F24"], { "--desk": "#1A1813" }),
  },
  {
    id: "retro",
    name: "Retro",
    description: "The colours made for the Retro style.",
    light: set(["#D3D0C7", "#C9C6BD", "#C9C6BD", "#FFFFFF", "#ABA89F", "#7F7C74", "#3C3C3C", "#000000", "#1F1F1F", "#363636", "#000080", "#0000A8", "#FFFFFF", "#00008026"], { "--desk": "#008080", "--ok": "#0B5A2E", "--warn": "#6B3F00", "--danger": "#9C1006" }),
    dark: set(["#2D3035", "#35383D", "#3D4147", "#1C1E21", "#4A4E55", "#5D626A", "#9096A0", "#F4F5F7", "#CDD1D8", "#B9BEC7", "#7DB0FF", "#A0C6FF", "#00112E", "#7DB0FF2E"], { "--desk": "#0A3A3A", "--ok": "#6FDBA6", "--warn": "#F2BF6B", "--danger": "#FF9188" }),
  },
  {
    id: "arcade",
    name: "Arcade",
    description: "The colours made for the Arcade style.",
    light: set(["#EAF7FF", "#FFFFFF", "#FFFFFF", "#E1F3FF", "#C9E3F3", "#2B2D6E", "#2B2D6E", "#1B1B4B", "#3D3F78", "#4A4C84", "#D6246E", "#B01656", "#FFFFFF", "#D6246E24"], { "--desk": "#7CC8FF" }),
    dark: set(["#160D38", "#1C1145", "#261859", "#0C0720", "#32227A", "#5B3FD0", "#8E74FF", "#FFF8E7", "#C9BCFF", "#A597E8", "#FFE14D", "#FFEC80", "#1B1033", "#FFE14D2E"], { "--desk": "#080416" }),
  },
  {
    id: "sketch",
    name: "Sketchbook",
    description: "The colours made for the Sketchbook style.",
    light: set(["#F8F3E6", "#FFFEFA", "#FFFEFA", "#F4EEDD", "#E0D7BF", "#5A5750", "#2B2A33", "#2B2A33", "#4F4D57", "#62606B", "#2A62D0", "#1F4EAD", "#FFFFFF", "#FFD84D66"], { "--desk": "#F3ECD9" }),
    dark: set(["#1F2D28", "#24342E", "#2B3D36", "#1A2622", "#3A4F47", "#A9BDB3", "#E8EFE9", "#F4F3EA", "#C6D1C8", "#A7B7AD", "#FFD66B", "#FFE299", "#2A2106", "#FFD66B33"], { "--desk": "#182420" }),
  },
  {
    id: "clay",
    name: "Clay",
    description: "The colours made for the Clay style.",
    light: set(["#EBE5F9", "#F5F1FD", "#FCFAFF", "#E3DBF5", "#E0D8F3", "#CFC4EA", "#A79AD0", "#2A2142", "#51476E", "#5F557D", "#6A45EC", "#5733D3", "#FFFFFF", "#6A45EC1F"], { "--desk": "#D9CFF4" }),
    dark: set(["#211B31", "#2B2440", "#352C4E", "#1B1629", "#3D3358", "#4F4470", "#75689F", "#F1ECFF", "#C3B9DF", "#ADA1CD", "#BBA6FF", "#CDBDFF", "#1B0F3D", "#BBA6FF2E"], { "--desk": "#161122" }),
  },
  {
    id: "blueprint",
    name: "Blueprint",
    description: "The colours made for the Blueprint style.",
    light: set(["#E9F0FB", "#F7FAFF", "#FFFFFF", "#DCE7F8", "#C4D5F0", "#7C9FDB", "#1B4FA8", "#0B2A63", "#2C4F92", "#44629C", "#1B4FA8", "#143F8A", "#FFFFFF", "#1B4FA81C"], { "--desk": "#EEF4FD" }),
    dark: set(["#0C3A8A", "#0F4196", "#1650AF", "#0A3177", "#3A69BC", "#7FA6E8", "#D6E5FF", "#FFFFFF", "#D9E6FF", "#BBD0F8", "#FFFFFF", "#DCE8FF", "#0C3A8A", "#FFFFFF2B"], { "--desk": "#0B3682", "--ok": "#8DF0BE", "--warn": "#FFD980", "--danger": "#FFB0A8" }),
  },
  {
    id: "nightfall",
    name: "Nightfall",
    description: "The colours made for the Nightfall style.",
    light: set(["#EDF2FF", "#FBFCFF", "#FFFFFF", "#E1E9FC", "#D3DEF8", "#B6C6EF", "#6C88D2", "#0A1433", "#36446B", "#4A5880", "#2450E0", "#1A3DB8", "#FFFFFF", "#2450E01C"], { "--desk": "#B9D0FF", "--scene": "normal" }),
    dark: set(["#080E24", "#0E1636", "#141E46", "#050918", "#1C2853", "#2A3A72", "#6E8CE6", "#F3F6FF", "#BCC8EA", "#9AA8D2", "#82A6FF", "#A6C0FF", "#04102E", "#82A6FF2E"], { "--desk": "#050A22", "--scene": "normal" }),
  },
];

/** The person's own theme: everything from one colour they pick. */
export const OWN_THEME = "own";
export function ownPreset(colour: string): ThemePreset {
  const c = isHex(colour) ? colour : BASE.light["--accent"];
  return made(OWN_THEME, "Your own", "Made from a colour you pick.", [mix("#FFFFFF", c, 0.07), c], [mix("#0A0A0C", c, 0.08), c]);
}

export const presetById = (id: string, own = "") => (id === OWN_THEME ? ownPreset(own) : (THEME_PRESETS.find((p) => p.id === id) ?? STYLE_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0]!));

// ---- Glass, colour behind it, and corners ---------------------------------------------------

export type Glass = "clear" | "frosted" | "solid";
export type Tint = "none" | "soft" | "strong";
export type Corners = "sharp" | "normal" | "round";
/** Choices on top of the colours. */
export interface Look {
  /** The colour "Your own" is made from. */
  own: string;
  /** Another theme for dark mode; empty for the same one. */
  darkPreset: string;
  glass: Glass;
  tint: Tint;
  corners: Corners;
}

export const defaultLook: Look = { own: "#7C3AED", darkPreset: "", glass: "clear", tint: "soft", corners: "normal" };

const GLASS: Record<Exclude<Glass, "clear">, Record<string, string>> = {
  frosted: { "--glass-sheet": "color-mix(in srgb, var(--solid-surface) 74%, transparent)", "--glass-tile": "color-mix(in srgb, var(--solid-raised) 84%, transparent)", "--glass-float": "93%" },
  solid: { "--glass-sheet": "var(--solid-surface)", "--glass-tile": "var(--solid-raised)", "--glass-float": "100%" },
};
const TINT: Record<Exclude<Tint, "soft">, Record<Mode, string>> = { none: { light: "0%", dark: "0%" }, strong: { light: "20%", dark: "16%" } };
const RADII = ["--radius-xs", "--radius-sm", "--radius-md", "--radius-lg", "--radius-xl"];
const CORNERS: Record<Exclude<Corners, "normal">, number[]> = { sharp: [1, 2, 3, 4, 6], round: [6, 12, 15, 20, 26] };

export function lookVars(look: Look, mode: Mode): Record<string, string> {
  return {
    ...(look.glass === "clear" ? {} : GLASS[look.glass]),
    ...(look.tint === "soft" ? {} : { "--glass-tint": TINT[look.tint][mode] }),
    ...(look.corners === "normal" ? {} : Object.fromEntries(RADII.map((r, i) => [r, `${CORNERS[look.corners as Exclude<Corners, "normal">][i]}px`]))),
  };
}

// ---- Colour maths -------------------------------------------------------------------------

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
export function themeVars(presetId: string, mode: Mode, customAccent: string, look?: Look): Record<string, string> {
  const preset = presetById((mode === "dark" && look?.darkPreset) || presetId, look?.own);
  const vars: Record<string, string> = { ...preset[mode], ...(look ? lookVars(look, mode) : {}) };
  if (isHex(customAccent)) {
    const surface = vars["--bg-surface"] ?? BASE[mode]["--bg-surface"];
    const a = readableAccent(customAccent, surface, mode);
    vars["--accent"] = a.accent;
    vars["--accent-hover"] = a.hover;
    vars["--accent-ink"] = a.ink;
    vars["--bg-selected"] = `${a.accent}${mode === "light" ? "14" : "24"}`;
    vars["--icon-accent"] = a.accent;
  }
  return vars;
}

/** Every variable any preset can set, so switching presets clears the old ones. */
export const THEMED_VARS = [...new Set([...THEME_PRESETS, ...STYLE_PRESETS].flatMap((p) => [...Object.keys(p.light), ...Object.keys(p.dark)]).concat(["--accent", "--accent-hover", "--accent-ink", "--bg-selected", "--glass-sheet", "--glass-tile", "--glass-float", "--glass-tint", ...RADII]))];

/**
 * Pressing a theme puts on all of it: an accent picked earlier gives way, and in the dark it goes to the
 * dark theme when there's a separate one, so what you pressed is what you see.
 */
export function pickTheme(id: string, dark: boolean, now: { look: Look }): { themePreset?: string; accent: string; look?: Look } {
  return dark && now.look.darkPreset ? { look: { ...now.look, darkPreset: id }, accent: "" } : { themePreset: id, accent: "" };
}

/** Changes the page's colours at once. Fading them would run through every nested part in turn, and look stuck. */
export function atOnce(change: () => void) {
  const root = document.documentElement;
  root.dataset.changing = "";
  change();
  void getComputedStyle(root).opacity; // settles every colour while nothing may fade
  delete root.dataset.changing;
}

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
export const themeVarsBoot = `var tv=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_VARS_KEY)})||"null");if(tv&&tv.mode===t){for(var k in tv.vars)if(k.indexOf("--radius")||location.pathname.indexOf("/app")===0)document.documentElement.style.setProperty(k,tv.vars[k]);}`;
