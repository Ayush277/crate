/**
 * The app's own words in other languages. English text is the key, so anything not yet translated
 * shows in English instead of breaking. Files' contents are never translated. {name} placeholders
 * are filled in after translating.
 */
import { useShell } from "@/components/shell/shell-context";
import { es } from "./es";
import { fr } from "./fr";
import { hi } from "./hi";

export type Lang = "en" | "hi" | "es" | "fr";
export const LANGS: { id: Lang; label: string; english: string }[] = [
  { id: "en", label: "English", english: "English" },
  { id: "hi", label: "हिन्दी", english: "Hindi" },
  { id: "es", label: "Español", english: "Spanish" },
  { id: "fr", label: "Français", english: "French" },
];
export const DICTS: Record<Exclude<Lang, "en">, Record<string, string>> = { hi, es, fr };

export type Vars = Record<string, string | number>;
export function translate(lang: Lang, text: string, vars?: Vars): string {
  const s = lang === "en" ? text : (DICTS[lang][text] ?? text);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

export type T = (text: string, vars?: Vars) => string;
export function useT(): T {
  const { prefs } = useShell();
  return (text, vars) => translate(prefs.language, text, vars);
}
