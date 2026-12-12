import { z } from "zod";
import type { Prefs } from "@/lib/prefs";

/**
 * The AI behind "Ask your files" and "Extract to spreadsheet". Crate has no AI service of its
 * own: the person picks one in Settings.
 * - Claude, with their own Anthropic API key, called straight from this device (the key stays in
 *   this browser's storage and is sent only to api.anthropic.com).
 * - Ollama, a model running on their own computer: nothing leaves the device.
 * Only the passages Crate shows next to the question are sent, never whole libraries.
 */

export type AiSettings = Pick<Prefs, "aiProvider" | "claudeModel" | "ollamaModel" | "ollamaUrl">;

const KEY = "crate.ai.anthropicKey";

export function getClaudeKey(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
export function setClaudeKey(key: string): void {
  try {
    if (key.trim()) window.localStorage.setItem(KEY, key.trim());
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the key just isn't remembered */
  }
}

export class AiError extends Error {}

export function aiReady(s: AiSettings): { ok: true } | { ok: false; reason: string } {
  if (s.aiProvider === "none") return { ok: false, reason: "Choose an AI in Settings → Search & AI first." };
  if (s.aiProvider === "claude" && !getClaudeKey()) return { ok: false, reason: "Add your Anthropic API key in Settings → Search & AI first." };
  return { ok: true };
}

export const providerLabel = (s: AiSettings) => (s.aiProvider === "claude" ? `Claude (${s.claudeModel})` : s.aiProvider === "ollama" ? `Ollama (${s.ollamaModel}, on this computer)` : "No AI chosen");

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

async function claude() {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // The key is the person's own, typed into this browser; it never passes through Crate.
  return { Anthropic, client: new Anthropic({ apiKey: getClaudeKey(), dangerouslyAllowBrowser: true }) };
}

async function explain(e: unknown, s: AiSettings): Promise<AiError> {
  if (e instanceof AiError) return e;
  if (e instanceof DOMException && e.name === "AbortError") return new AiError("Stopped.");
  if (s.aiProvider === "claude") {
    const { Anthropic } = await claude();
    if (e instanceof Anthropic.AuthenticationError) return new AiError("Anthropic didn't accept the API key. Check it in Settings → Search & AI.");
    if (e instanceof Anthropic.PermissionDeniedError) return new AiError("This API key can't use that model. Pick another in Settings → Search & AI.");
    if (e instanceof Anthropic.NotFoundError) return new AiError(`Anthropic doesn't know the model “${s.claudeModel}”. Check the name in Settings → Search & AI.`);
    if (e instanceof Anthropic.RateLimitError) return new AiError("Anthropic says the key is over its rate limit. Wait a moment and try again.");
    if (e instanceof Anthropic.APIConnectionError) return new AiError("Couldn't reach Anthropic. Check the internet connection.");
    if (e instanceof Anthropic.APIError) return new AiError(`Anthropic returned an error (${e.status ?? "no status"}): ${e.message}`);
  }
  if (s.aiProvider === "ollama" && e instanceof TypeError)
    return new AiError(`Couldn't reach Ollama at ${s.ollamaUrl}. Is it running? On the website, start it with OLLAMA_ORIGINS set to this site's address.`);
  return new AiError(e instanceof Error ? e.message : String(e));
}

/** Streams an answer, calling `onText` with the text so far. Resolves with the whole answer. */
export async function chat(s: AiSettings, system: string, turns: ChatTurn[], onText: (all: string) => void, signal?: AbortSignal): Promise<string> {
  const ready = aiReady(s);
  if (!ready.ok) throw new AiError(ready.reason);
  try {
    if (s.aiProvider === "claude") {
      const { client } = await claude();
      const stream = client.beta.messages.stream(
        {
          model: s.claudeModel,
          max_tokens: 16000,
          system,
          messages: turns,
          output_config: { effort: "medium" },
          // On a safety decline, Anthropic retries on a fallback model it picks.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal },
      );
      stream.on("text", (_delta, all) => onText(all));
      const msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") throw new AiError("Claude declined to answer this question.");
      return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    }
    const res = await fetch(new URL("/api/chat", s.ollamaUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: s.ollamaModel, stream: true, messages: [{ role: "system", content: system }, ...turns] }),
      signal,
    });
    if (!res.ok || !res.body) throw new AiError(res.status === 404 ? `Ollama doesn't have the model “${s.ollamaModel}”. Run: ollama pull ${s.ollamaModel}` : `Ollama returned an error (${res.status}).`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let all = "";
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const part = JSON.parse(line) as { message?: { content?: string }; error?: string };
        if (part.error) throw new AiError(`Ollama: ${part.error}`);
        all += part.message?.content ?? "";
        onText(all);
      }
    }
    return all;
  } catch (e) {
    throw await explain(e, s);
  }
}

/** One structured answer, checked against `schema` before it is used. */
export async function structured<T extends z.ZodType>(s: AiSettings, system: string, prompt: string, schema: T, signal?: AbortSignal): Promise<z.infer<T>> {
  const ready = aiReady(s);
  if (!ready.ok) throw new AiError(ready.reason);
  try {
    if (s.aiProvider === "claude") {
      const { client } = await claude();
      const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
      const msg = await client.beta.messages.parse(
        {
          model: s.claudeModel,
          max_tokens: 16000,
          system,
          messages: [{ role: "user", content: prompt }],
          output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal },
      );
      if (msg.stop_reason === "refusal") throw new AiError("Claude declined to read this file.");
      if (msg.parsed_output == null) throw new AiError("Claude's answer didn't match the columns.");
      return schema.parse(msg.parsed_output);
    }
    const res = await fetch(new URL("/api/chat", s.ollamaUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: s.ollamaModel,
        stream: false,
        format: z.toJSONSchema(schema),
        options: { temperature: 0 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
      signal,
    });
    if (!res.ok) throw new AiError(res.status === 404 ? `Ollama doesn't have the model “${s.ollamaModel}”. Run: ollama pull ${s.ollamaModel}` : `Ollama returned an error (${res.status}).`);
    const body = (await res.json()) as { message?: { content?: string } };
    const parsed = schema.safeParse(JSON.parse(body.message?.content ?? "null"));
    if (!parsed.success) throw new AiError("The model's answer didn't match the columns.");
    return parsed.data;
  } catch (e) {
    throw await explain(e, s);
  }
}
