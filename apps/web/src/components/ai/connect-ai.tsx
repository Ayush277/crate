"use client";

import { Button, cx, Dialog, inputClass } from "@crate/ui";
import { ArrowUpRight, Check, KeyRound, Laptop, Loader2, Sparkles, X, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useShell } from "@/components/shell/shell-context";
import { aiReady, listModels, type AiSettings } from "@/lib/ai/ai";
import { getKey, setKey, useHasKey } from "@/lib/ai/keys";
import { CONNECT_PATH, countFree, finishSignIn, signInAddress } from "@/lib/ai/openrouter";
import { FREE_WARNING, PROVIDERS, whereItGoes, type ProviderId } from "@/lib/ai/providers";
import { onDesktop } from "@/lib/desktop/native";
import { useAsked } from "./use-ai";

const field = cx(inputClass, "h-8 flex-1");

/**
 * Choosing an AI. Crate has none of its own: people connect a free one, their own key, or a model on
 * their own computer. Used the first time an AI button is pressed, and in Settings.
 */
export function AiChoices({ onReady }: { onReady?: (s: AiSettings) => void }) {
  const { prefs, setPrefs } = useShell();
  const [open, setOpen] = useState<ProviderId | null>(prefs.aiProvider === "none" ? "openrouter" : prefs.aiProvider);
  const use = (id: ProviderId, patch: Partial<AiSettings> = {}) => {
    const next = { ...patch, aiProvider: id };
    setPrefs(next);
    onReady?.({ ...prefs, ...next });
  };
  const card = (id: ProviderId, icon: ReactNode) => <Choice key={id} id={id} icon={icon} open={open === id} onOpen={() => setOpen(open === id ? null : id)} onUse={(p) => use(id, p)} />;
  return (
    <div className="space-y-4">
      <section aria-label="Start free">
        <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
          Start free <span className="text-xs font-normal text-ink-3">No card. You use your own free limit.</span>
        </h3>
        <div className="space-y-2">
          {card("openrouter", <Zap size={16} aria-hidden />)}
          {card("gemini", <Sparkles size={16} aria-hidden />)}
          {card("ollama", <Laptop size={16} aria-hidden />)}
        </div>
      </section>
      <section aria-label="Use my own key">
        <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
          Use my own key <span className="text-xs font-normal text-ink-3">You pay that company, not Crate.</span>
        </h3>
        <div className="space-y-2">
          {card("claude", <KeyRound size={16} aria-hidden />)}
          {card("openai", <KeyRound size={16} aria-hidden />)}
        </div>
      </section>
      <p className="text-xs text-ink-3">Keys stay in this browser and go only to the company they belong to. AI never changes a file until you accept it.</p>
    </div>
  );
}

/** Claude on its own, already open, for the admin's card on the Account page. */
export function ConnectClaude() {
  const { setPrefs } = useShell();
  const [open, setOpen] = useState(true);
  return <Choice id="claude" icon={<KeyRound size={16} aria-hidden />} open={open} onOpen={() => setOpen(!open)} onUse={(p) => setPrefs({ ...p, aiProvider: "claude" })} />;
}

function Choice({ id, icon, open, onOpen, onUse }: { id: ProviderId; icon: ReactNode; open: boolean; onOpen: () => void; onUse: (patch?: Partial<AiSettings>) => void }) {
  const { prefs, setPrefs } = useShell();
  const p = PROVIDERS[id];
  const keyed = useHasKey(id);
  const ready = id === "ollama" ? prefs.aiProvider === "ollama" : keyed;
  const using = prefs.aiProvider === id && ready;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);

  // Signing in happens in another window: this one notices when the key arrives.
  const had = useRef(keyed);
  useEffect(() => {
    if (waiting && keyed && !had.current) {
      setWaiting(false);
      onUse();
    }
    had.current = keyed;
  }, [keyed, waiting, onUse]);

  /** Checks it really works before saying so. Asking for the list of models costs nothing. */
  const attempt = async (go: () => Promise<void>, patch: Partial<AiSettings> = {}) => {
    setBusy(true);
    setProblem(null);
    const old = getKey(id);
    try {
      await go();
      if (id === "openrouter") await countFree();
      else await listModels({ ...prefs, ...patch }, id);
      setText("");
      onUse(patch);
    } catch (e) {
      if (id !== "ollama") setKey(id, old);
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const signIn = () => {
    setProblem(null);
    setWaiting(true);
    // The Mac app can't be sent back to by a web page, so OpenRouter shows a code to paste there.
    const back = onDesktop() ? null : `${window.location.origin}${CONNECT_PATH}`;
    const address = signInAddress(back);
    if (!back) return void address.then((a) => window.open(a, "_blank"));
    // Opened in the press itself, or the browser would block it, then sent to the right place.
    const w = window.open("about:blank", "crate-ai", "popup,width=520,height=720");
    void address.then((a) => (w ? (w.location.href = a) : window.location.assign(a)));
  };

  return (
    <div className={cx("rounded-lg border bg-raised transition-colors", using ? "border-accent" : open ? "border-line-strong" : "border-line-subtle")}>
      <button type="button" aria-expanded={open} onClick={onOpen} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left outline-none focus-visible:shadow-focus">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent/10 text-accent">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{p.name}</span>
          <span className="block text-xs text-ink-2">{p.about}</span>
        </span>
        {using ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent">
            <Check size={13} aria-hidden /> In use
          </span>
        ) : keyed ? (
          <span className="shrink-0 text-xs text-ink-3">Connected</span>
        ) : null}
      </button>
      {open ? (
        <div className="space-y-3 border-t border-line-subtle px-3 py-3 text-sm">
          <p className="text-xs text-ink-2">
            {whereItGoes(id)} {FREE_WARNING[id] ? <span className="text-ink">{FREE_WARNING[id]}</span> : null}
          </p>
          {id === "openrouter" && !keyed ? (
            <Button variant="primary" className="w-full" onClick={signIn} icon={waiting ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Zap size={14} aria-hidden />}>
              {waiting ? "Waiting for OpenRouter…" : "Connect"}
            </Button>
          ) : null}
          {id === "ollama" ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const model = (text.trim() || prefs.ollamaModel).trim();
                void attempt(async () => undefined, { ollamaModel: model });
              }}
            >
              <p className="text-xs text-ink-2">
                Install{" "}
                <a href={p.keyPage} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">
                  Ollama
                </a>
                , then run <code className="rounded-xs bg-sunken px-1">ollama pull {text.trim() || prefs.ollamaModel}</code>. {onDesktop() ? "" : "On the website, start it with OLLAMA_ORIGINS set to this site's address."}
              </p>
              <div className="flex gap-2">
                <input aria-label="Model" value={text} onChange={(e) => setText(e.target.value)} placeholder={prefs.ollamaModel} spellCheck={false} className={field} />
                <Button type="submit" variant="primary" disabled={busy}>
                  {busy ? "Checking…" : "Use it"}
                </Button>
              </div>
            </form>
          ) : keyed ? (
            <div className="flex flex-wrap items-center gap-2">
              {using ? null : (
                <Button variant="primary" onClick={() => onUse()}>
                  Use {p.name}
                </Button>
              )}
              <Button
                variant="ghost"
                icon={<X size={14} aria-hidden />}
                onClick={() => {
                  setKey(id, "");
                  if (prefs.aiProvider === id) setPrefs({ aiProvider: "none" });
                }}
              >
                Disconnect
              </Button>
            </div>
          ) : (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = text.trim();
                if (!v) return;
                void attempt(async () => (id === "openrouter" && !v.startsWith("sk-") ? finishSignIn(v, null) : setKey(id, v)));
              }}
            >
              <div className="flex gap-2">
                <input type="password" autoComplete="off" spellCheck={false} aria-label={id === "openrouter" ? "Code or key from OpenRouter" : `${p.name} key`} value={text} onChange={(e) => setText(e.target.value)} placeholder={id === "openrouter" ? "Or paste a code or key" : p.keyHint} className={field} />
                <Button type="submit" variant={id === "openrouter" ? "secondary" : "primary"} disabled={busy || !text.trim()}>
                  {busy ? "Checking…" : "Connect"}
                </Button>
              </div>
              <a href={p.keyPage} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                {p.free ? "Get a free key" : "Get a key"} <ArrowUpRight size={12} aria-hidden />
              </a>
            </form>
          )}
          {id === "openrouter" && keyed ? (
            <label className="flex items-start gap-2 text-xs text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={prefs.aiNoKeep} onChange={(e) => setPrefs({ aiNoKeep: e.target.checked })} />
              Use only models that don&apos;t keep my text (fewer free ones to pick from)
            </label>
          ) : null}
          {problem ? (
            <p role="alert" className="text-xs text-warn">
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Mounted once in the app: the box that opens the first time an AI button is pressed. */
export function ConnectAiHost() {
  const asked = useAsked();
  const { prefs, setPrefs } = useShell();
  // Signed in from another window after this box was closed: use it, since that's what they asked for.
  const keyed = useHasKey("openrouter");
  const before = useRef(keyed);
  useEffect(() => {
    if (keyed && !before.current && prefs.aiProvider === "none") setPrefs({ aiProvider: "openrouter" });
    before.current = keyed;
  }, [keyed, prefs.aiProvider, setPrefs]);
  if (!asked) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && asked.done(aiReady(prefs).ok ? prefs : null)} title="Choose your AI" description="Crate asks this once. You can change it any time." width={520} tall>
      <AiChoices onReady={(s) => asked.done(s)} />
    </Dialog>
  );
}
