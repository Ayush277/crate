/**
 * The AIs a person can connect. Crate has none of its own and pays for none: each person brings a
 * free key, a key they pay for, or a model on their own computer. Keys stay on the device and go
 * only to the company they belong to.
 */

export const PROVIDER_IDS = ["openrouter", "gemini", "claude", "openai", "ollama"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type Weight = "light" | "heavy";
export type Mode = "auto" | "fast" | "smart";

export interface Provider {
  id: ProviderId;
  name: string;
  /** The company that receives the text, as people know it. */
  sentTo: string;
  /** Costs the person nothing unless they set up billing there themselves. */
  free: boolean;
  /** One line on what connecting takes and what it costs. */
  about: string;
  keyPage?: string;
  keyHint?: string;
  /** The model for quick questions and the one for real work. OpenRouter's free ones are chosen from its live list. */
  models: { light: string; heavy: string };
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    sentTo: "OpenRouter and the company running the model",
    free: true,
    about: "Free models. Sign in once, no card. 50 free requests a day.",
    keyPage: "https://openrouter.ai/keys",
    keyHint: "sk-or-…",
    models: { light: "", heavy: "" },
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    sentTo: "Google",
    free: true,
    about: "A free key from Google AI Studio. Google sets the daily limit.",
    keyPage: "https://aistudio.google.com/apikey",
    keyHint: "Paste the key",
    models: { light: "gemini-3.5-flash-lite", heavy: "gemini-helium" },
  },
  claude: {
    id: "claude",
    name: "Claude",
    sentTo: "Anthropic",
    free: false,
    about: "Your own Anthropic API key. Anthropic bills you for what you use.",
    keyPage: "https://platform.claude.com/settings/keys",
    keyHint: "sk-ant-…",
    models: { light: "claude-haiku-5-5", heavy: "claude-opus-5-6" },
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    sentTo: "OpenAI",
    free: false,
    about: "Your own OpenAI API key. OpenAI bills you for what you use.",
    keyPage: "https://platform.openai.com/api-keys",
    keyHint: "sk-…",
    models: { light: "gpt-6-luna", heavy: "gpt-6.2-sol" },
  },
  ollama: {
    id: "ollama",
    name: "On this computer",
    sentTo: "nobody",
    free: true,
    about: "A model running with Ollama. Free, and nothing leaves your computer.",
    keyPage: "https://ollama.com/download",
    models: { light: "", heavy: "" },
  },
};

/** Free services may keep what they're sent, so Crate says it before anything goes. */
export const FREE_WARNING: Partial<Record<ProviderId, string>> = {
  openrouter: "Some free models may keep your text and use it to improve themselves. Don't send private papers with them.",
  gemini: "With a free key, Google may use your text to improve its products. Don't send private papers with it.",
};

/** One line for under the chat box: where the text goes. */
export function whereItGoes(id: ProviderId): string {
  if (id === "ollama") return "Stays on this computer.";
  return `Your question and text from the attached files go to ${PROVIDERS[id].sentTo}.`;
}
