import { z } from "zod";
import type { Prefs } from "@/lib/prefs";
import { getKey } from "./keys";
import { countFree, openRouterModels, pickFree } from "./openrouter";
import { PROVIDERS, type ProviderId, type Weight } from "./providers";
import type { Counted } from "./tokens";

/**
 * The one way Crate talks to an AI, whichever the person connected (see providers.ts): `chat` streams
 * an answer, `structured` returns data checked against a schema. Everything is sent straight from this
 * device with the person's own key; Crate has no server in between.
 */

export type AiSettings = Pick<Prefs, "aiProvider" | "aiMode" | "aiModels" | "claudeModel" | "ollamaModel" | "ollamaUrl" | "aiNoKeep">;

/** `kind` lets the page offer the right next step: connect an AI, wait, or try again. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: "setup" | "limit" | "stopped" | "other" = "other",
  ) {
    super(message);
  }
}

export const providerOf = (s: AiSettings): ProviderId | null => (s.aiProvider === "none" ? null : s.aiProvider);

export function aiReady(s: AiSettings): { ok: true } | { ok: false; reason: string } {
  const id = providerOf(s);
  if (!id) return { ok: false, reason: "Choose an AI first." };
  if (id !== "ollama" && !getKey(id)) return { ok: false, reason: `Connect ${PROVIDERS[id].name} first.` };
  return { ok: true };
}

/** What Crate used to save when nobody had chosen a model. */
const OLD_DEFAULT = "claude-opus-5-5";
/** The exact model a person picked for this AI, or "" to let the job decide. */
export const chosenModel = (s: AiSettings, id: ProviderId): string => (id === "ollama" ? s.ollamaModel : s.aiModels[id] || (id === "claude" && s.claudeModel !== OLD_DEFAULT ? s.claudeModel : ""));

/** Fast and Smart are what they say. Auto uses the quick model to talk and the strong one to do work on files. */
export const weightFor = (s: AiSettings, job: Weight): Weight => (s.aiMode === "fast" ? "light" : s.aiMode === "smart" ? "heavy" : job);
export const modelFor = (s: AiSettings, id: ProviderId, job: Weight): string => chosenModel(s, id) || PROVIDERS[id].models[weightFor(s, job)];

export function providerLabel(s: AiSettings): string {
  const id = providerOf(s);
  if (!id) return "No AI chosen";
  const model = chosenModel(s, id);
  return id === "ollama" ? `Ollama (${model}, on this computer)` : model ? `${PROVIDERS[id].name} (${model})` : PROVIDERS[id].name;
}

export interface Picture {
  type: "image/jpeg" | "image/png" | "image/webp";
  /** Base64, without line breaks. */
  data: string;
}
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  /** The attached files' text, sent before the words. Kept apart so Claude can remember it between questions. */
  files?: string;
  pictures?: Picture[];
}
const words = (t: ChatTurn) => (t.files ?? "") + t.content;

interface Ask {
  system: string;
  turns: ChatTurn[];
  job: Weight;
  schema?: z.ZodType;
  onText?: (all: string) => void;
  /** The tokens, as the service counted them. Not every one says. */
  onCount?: (c: Counted) => void;
  signal?: AbortSignal;
}

// ---------- Claude ----------

async function claude() {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // The key is the person's own, typed into this browser; it never passes through Crate.
  return { Anthropic, client: new Anthropic({ apiKey: getKey("claude"), dangerouslyAllowBrowser: true }) };
}

async function askClaude(s: AiSettings, a: Ask): Promise<string> {
  const { client } = await claude();
  const model = modelFor(s, "claude", a.job);
  const stream = client.beta.messages.stream(
    {
      model,
      max_tokens: 32000,
      system: a.system,
      messages: a.turns.map((t) => ({
        role: t.role,
        content: [
          ...(t.pictures ?? []).map((p) => ({ type: "image" as const, source: { type: "base64" as const, media_type: p.type, data: p.data } })),
          ...(t.files ? [{ type: "text" as const, text: t.files, cache_control: { type: "ephemeral" as const } }] : []),
          { type: "text" as const, text: t.content },
        ],
      })),
      output_config: {
        effort: weightFor(s, a.job) === "heavy" ? "medium" : "low",
        ...(a.schema ? { format: { type: "json_schema" as const, schema: jsonSchema(a.schema) } } : {}),
      },
      // On a safety decline, Anthropic retries on a fallback model it picks. Haiku has none.
      ...(model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }),
    },
    { signal: a.signal },
  );
  if (a.onText) stream.on("text", (_delta, all) => a.onText!(all));
  const msg = await stream.finalMessage();
  const u = msg.usage;
  const remembered = u.cache_read_input_tokens ?? 0;
  a.onCount?.({ read: u.input_tokens + remembered + (u.cache_creation_input_tokens ?? 0), wrote: u.output_tokens, ...(remembered ? { remembered } : {}), model: msg.model });
  const why = msg.stop_reason as string | null;
  if (why === "refusal") throw new AiError("Claude declined to answer this.");
  if (why === "schema_enforcement_failed") throw new AiError(MISFIT);
  if (why === "max_tokens" && a.schema) throw new AiError(TOO_LONG);
  return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
}

// ---------- the others, over plain HTTP ----------

const MISFIT = "The AI's answer didn't have the right shape. Try again.";
const TOO_LONG = "The answer was too long to finish. Try with fewer files, or a shorter part.";

/** Limits Claude and some others refuse in a schema. The answer is checked against the full schema here anyway. */
const NOT_SENT = new Set(["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength", "minItems", "maxItems", "pattern", "default", "propertyNames"]);
function lean(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(lean);
  if (!x || typeof x !== "object") return x;
  return Object.fromEntries(
    Object.entries(x)
      .filter(([k]) => !NOT_SENT.has(k))
      // Under "properties" the names are the person's data, not limits.
      .map(([k, v]) => [k, k === "properties" ? Object.fromEntries(Object.entries(v as object).map(([n, s]) => [n, lean(s)])) : lean(v)]),
  );
}
const jsonSchema = (schema: z.ZodType) => lean(z.toJSONSchema(schema)) as { [key: string]: unknown };

const dataUrl = (p: Picture) => `data:${p.type};base64,${p.data}`;

/** The `data:` lines of an event stream, one JSON value at a time. */
async function* events(res: Response): AsyncGenerator<Record<string, unknown>> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    buf += done ? "\n" : value;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") yield JSON.parse(data) as Record<string, unknown>;
    }
    if (done) return;
  }
}

interface ErrorBody {
  error?: { message?: string; metadata?: { limit_source?: string } } | string;
}
/** Turns a refusal from a service into words that say what to do. */
export function explainStatus(id: ProviderId, status: number, message: string): AiError {
  const name = PROVIDERS[id].name;
  if (status === 401 || status === 403 || (id === "gemini" && status === 400 && /api key/i.test(message))) return new AiError(`${name} didn't accept the key. Connect it again.`, "setup");
  if (status === 402) return new AiError("That model needs credit on OpenRouter. Choose Auto for the free ones.", "limit");
  if (status === 404 && id === "openrouter" && /polic|privacy|training/i.test(message)) return new AiError("Your privacy settings on OpenRouter leave out the free models. Change them at openrouter.ai/settings/privacy, or connect another AI.", "setup");
  if (status === 404) return new AiError(`${name} doesn't have that model any more. Choose Auto, or another model.`);
  if (status === 413 || /context.length|too long|maximum context|too many tokens/i.test(message)) return new AiError("That's more text than this model can read at once. Attach fewer files.");
  if (status === 429)
    return new AiError(
      id === "openrouter" && /per-day|daily/i.test(message) ? "Today's free requests are used up. They start again tomorrow, or connect another AI." : PROVIDERS[id].free ? `${name}'s free limit is reached for now. Wait a minute and try again.` : `${name} says this key is over its limit. Wait a moment and try again.`,
      "limit",
    );
  if (status >= 500) return new AiError(`${name} is having trouble (${status}). Try again in a moment.`);
  return new AiError(`${name} returned an error (${status})${message ? `: ${message.slice(0, 200)}` : "."}`);
}

async function post(id: ProviderId, url: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${getKey(id)}`, ...(id === "openrouter" ? { "X-Title": "Crate" } : {}) }, body: JSON.stringify(body), signal });
  if (res.ok && res.body) return res;
  const raw = await res.text().catch(() => "");
  let message = raw;
  try {
    const parsed = JSON.parse(raw) as ErrorBody | ErrorBody[];
    const e = (Array.isArray(parsed) ? parsed[0] : parsed)?.error;
    message = typeof e === "string" ? e : (e?.message ?? raw);
  } catch {
    /* not JSON: the text itself */
  }
  throw explainStatus(id, res.status, message);
}

/** OpenRouter and Gemini both speak chat completions. */
async function askCompletions(s: AiSettings, id: "openrouter" | "gemini", a: Ask): Promise<string> {
  const pictures = a.turns.some((t) => t.pictures?.length);
  const picked = chosenModel(s, id);
  const heavy = weightFor(s, a.job) === "heavy";
  let models = [modelFor(s, id, a.job)];
  if (id === "openrouter" && !picked) models = pickFree(await openRouterModels().catch(() => []), { heavy, pictures, exact: !!a.schema });
  const res = await post(
    id,
    id === "openrouter" ? "https://openrouter.ai/api/v1/chat/completions" : "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    {
      model: models[0],
      ...(models.length > 1 ? { models } : {}),
      stream: true,
      // OpenRouter always says how many tokens it counted; Gemini has to be asked.
      ...(id === "gemini" ? { stream_options: { include_usage: true } } : {}),
      messages: [
        { role: "system", content: a.system },
        ...a.turns.map((t) => ({ role: t.role, content: t.pictures?.length ? [...t.pictures.map((p) => ({ type: "image_url", image_url: { url: dataUrl(p) } })), { type: "text", text: words(t) }] : words(t) })),
      ],
      ...(a.schema ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: jsonSchema(a.schema) } } } : {}),
      ...(id === "openrouter" ? { provider: { ...(a.schema ? { require_parameters: true } : {}), ...(s.aiNoKeep ? { data_collection: "deny" } : {}) } } : {}),
    },
    a.signal,
  );
  let all = "";
  let cut = false;
  let counted: Counted | null = null;
  for await (const e of events(res)) {
    const part = e as {
      model?: string;
      choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null } | null;
      error?: { code?: number; message?: string };
    };
    if (part.error) throw explainStatus(id, Number(part.error.code) || 500, part.error.message ?? "");
    if (part.usage?.prompt_tokens) {
      const remembered = part.usage.prompt_tokens_details?.cached_tokens;
      counted = { read: part.usage.prompt_tokens, wrote: part.usage.completion_tokens ?? 0, ...(remembered ? { remembered } : {}), model: part.model ?? models[0] };
    }
    const c = part.choices?.[0];
    if (c?.finish_reason === "length") cut = true;
    if (c?.finish_reason === "content_filter") throw new AiError(`${PROVIDERS[id].name} declined to answer this.`);
    if (!c?.delta?.content) continue;
    all += c.delta.content;
    a.onText?.(all);
  }
  if (id === "openrouter") void countFree();
  if (counted) a.onCount?.(counted);
  if (cut && a.schema) throw new AiError(TOO_LONG);
  return all;
}

async function askOpenAi(s: AiSettings, a: Ask): Promise<string> {
  const res = await post(
    "openai",
    "https://api.openai.com/v1/responses",
    {
      model: modelFor(s, "openai", a.job),
      instructions: a.system,
      stream: true,
      // OpenAI keeps answers for later by default; Crate asks it not to.
      store: false,
      input: a.turns.map((t) => ({ role: t.role, content: t.pictures?.length ? [...t.pictures.map((p) => ({ type: "input_image", image_url: dataUrl(p) })), { type: "input_text", text: words(t) }] : words(t) })),
      ...(a.schema ? { text: { format: { type: "json_schema", name: "answer", strict: true, schema: jsonSchema(a.schema) } } } : {}),
    },
    a.signal,
  );
  let all = "";
  for await (const e of events(res)) {
    if (e.type === "response.output_text.delta") a.onText?.((all += String(e.delta ?? "")));
    else if (e.type === "response.completed") {
      const r = e.response as { model?: string; usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } } | undefined;
      const remembered = r?.usage?.input_tokens_details?.cached_tokens;
      if (r?.usage?.input_tokens) a.onCount?.({ read: r.usage.input_tokens, wrote: r.usage.output_tokens ?? 0, ...(remembered ? { remembered } : {}), model: r.model });
    } else if (e.type === "response.refusal.done") throw new AiError("OpenAI declined to answer this.");
    else if (e.type === "response.incomplete" && a.schema) throw new AiError(TOO_LONG);
    else if (e.type === "response.failed" || e.type === "error") {
      const message = (e.response as { error?: { message?: string } } | undefined)?.error?.message ?? String(e.message ?? "");
      throw explainStatus("openai", /rate limit|quota/i.test(message) ? 429 : 500, message);
    }
  }
  return all;
}

async function askOllama(s: AiSettings, a: Ask): Promise<string> {
  const res = await fetch(new URL("/api/chat", s.ollamaUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: s.ollamaModel,
      stream: true,
      ...(a.schema ? { format: jsonSchema(a.schema) } : {}),
      // Ollama reads only the first 4,096 tokens unless it's told the size.
      options: { num_ctx: Math.min(32_768, Math.max(4096, 4096 * Math.ceil((a.system.length + a.turns.reduce((n, t) => n + words(t).length, 0)) / 3 / 4096 + 0.5))), ...(a.schema ? { temperature: 0 } : {}) },
      messages: [{ role: "system", content: a.system }, ...a.turns.map((t) => ({ role: t.role, content: words(t), ...(t.pictures?.length ? { images: t.pictures.map((p) => p.data) } : {}) }))],
    }),
    signal: a.signal,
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
      const part = JSON.parse(line) as { message?: { content?: string }; error?: string; done?: boolean; prompt_eval_count?: number; eval_count?: number };
      if (part.error) throw new AiError(`Ollama: ${part.error}`);
      all += part.message?.content ?? "";
      a.onText?.(all);
      if (part.done && part.prompt_eval_count) a.onCount?.({ read: part.prompt_eval_count, wrote: part.eval_count ?? 0, model: s.ollamaModel });
    }
  }
  return all;
}

async function explain(e: unknown, s: AiSettings): Promise<AiError> {
  if (e instanceof AiError) return e;
  if (e instanceof DOMException && e.name === "AbortError") return new AiError("Stopped.", "stopped");
  const id = providerOf(s);
  if (id === "claude") {
    const { Anthropic } = await claude();
    if (e instanceof Anthropic.APIUserAbortError) return new AiError("Stopped.", "stopped");
    if (e instanceof Anthropic.APIConnectionError) return new AiError("Couldn't reach Anthropic. Check the internet connection.");
    if (e instanceof Anthropic.APIError) return explainStatus("claude", e.status ?? 500, e.message);
  }
  if (e instanceof TypeError && id === "ollama") return new AiError(`Couldn't reach Ollama at ${s.ollamaUrl}. Is it running? On the website, start it with OLLAMA_ORIGINS set to this site's address.`);
  if (e instanceof TypeError && id) return new AiError(`Couldn't reach ${PROVIDERS[id].name}. Check the internet connection.`);
  return new AiError(e instanceof Error ? e.message : String(e));
}

async function ask(s: AiSettings, a: Ask): Promise<string> {
  const ready = aiReady(s);
  if (!ready.ok) throw new AiError(ready.reason, "setup");
  try {
    const id = providerOf(s)!;
    return await (id === "claude" ? askClaude(s, a) : id === "openai" ? askOpenAi(s, a) : id === "ollama" ? askOllama(s, a) : askCompletions(s, id, a));
  } catch (e) {
    throw await explain(e, s);
  }
}

/** About how many characters of files each AI can take with one question. */
export const roomFor = (s: AiSettings): number => ({ none: 0, ollama: 40_000, openrouter: 80_000, gemini: 240_000, claude: 240_000, openai: 240_000 })[s.aiProvider];
/** Can it look at pictures? Models on this computer mostly can't, so they get the words read by OCR. */
export const seesPictures = (s: AiSettings): boolean => s.aiProvider !== "ollama" && s.aiProvider !== "none";

/** Streams an answer, calling `onText` with the text so far. Resolves with the whole answer. */
export function chat(s: AiSettings, system: string, turns: ChatTurn[], onText: (all: string) => void, signal?: AbortSignal, job: Weight = "light", onCount?: (c: Counted) => void): Promise<string> {
  return ask(s, { system, turns, onText, signal, job, onCount });
}

/** The JSON in an answer, with or without a code fence or a few words around it. */
export function readJson(text: string): unknown {
  const from = text.search(/[[{]/);
  const to = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  if (from < 0 || to < from) return undefined;
  try {
    return JSON.parse(text.slice(from, to + 1));
  } catch {
    return undefined;
  }
}

/** One structured answer, checked against `schema` before it is used. Asks once more if it doesn't fit. */
export async function structured<T extends z.ZodType>(s: AiSettings, system: string, prompt: string | ChatTurn, schema: T, signal?: AbortSignal, more: { job?: Weight; onText?: (all: string) => void } = {}): Promise<z.infer<T>> {
  const turn: ChatTurn = typeof prompt === "string" ? { role: "user", content: prompt } : prompt;
  for (let go = 0; ; go++) {
    const text = await ask(s, { system, turns: [turn], schema, signal, job: more.job ?? "heavy", onText: more.onText });
    const parsed = schema.safeParse(readJson(text));
    if (parsed.success) return parsed.data;
    if (go) throw new AiError(MISFIT);
  }
}

/** Every model this AI offers, for people who want to choose one themselves. */
export async function listModels(s: AiSettings, id: ProviderId): Promise<{ id: string; name: string; note?: string }[]> {
  try {
    if (id === "openrouter") return (await openRouterModels()).filter((m) => !m.id.startsWith("~")).sort((a, b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name)).map((m) => ({ id: m.id, name: m.name, note: m.free ? "Free" : "Uses your credit" }));
    if (id === "claude") {
      const { client } = await claude();
      const out: { id: string; name: string }[] = [];
      for await (const m of client.models.list()) out.push({ id: m.id, name: m.display_name });
      return out;
    }
    if (id === "ollama") {
      const res = await fetch(new URL("/api/tags", s.ollamaUrl));
      const { models } = (await res.json()) as { models: { name: string }[] };
      return models.map((m) => ({ id: m.name, name: m.name }));
    }
    const res = await fetch(id === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai/models" : "https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${getKey(id)}` } });
    if (!res.ok) throw explainStatus(id, res.status, "");
    const { data } = (await res.json()) as { data: { id: string }[] };
    // Both lists also hold models for pictures, sound and search, which can't chat.
    return data
      .map((m) => m.id.replace(/^models\//, ""))
      .filter((m) => /^(gemini|gemma|gpt|o\d)/.test(m) && !/image|audio|tts|live|embed|transcribe|realtime|search|omni|banana|veo|instruct/.test(m))
      .sort()
      .map((m) => ({ id: m, name: m }));
  } catch (e) {
    throw await explain(e, { ...s, aiProvider: id });
  }
}
