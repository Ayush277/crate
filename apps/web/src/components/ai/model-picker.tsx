"use client";

import { Button, cx, Dialog, inputClass, Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuSeparator, MenuTrigger } from "@crate/ui";
import { Check, ChevronDown, ListFilter, Loader2, PlugZap } from "lucide-react";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { chosenModel, listModels, providerOf } from "@/lib/ai/ai";
import { countFree, useFreeLeft } from "@/lib/ai/openrouter";
import { PROVIDERS, type Mode, type ProviderId } from "@/lib/ai/providers";
import { chooseAi } from "./use-ai";

const MODES: { value: Mode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "fast", label: "Fast" },
  { value: "smart", label: "Smart" },
];

/** Auto, Fast or Smart, and for people who know models, the whole list. */
export function ModelPicker() {
  const { prefs, setPrefs } = useShell();
  const [all, setAll] = useState(false);
  const id = providerOf(prefs);
  if (!id) return null;
  const exact = id === "ollama" ? "" : chosenModel(prefs, id);
  const pickModel = (m: string) => setPrefs(id === "ollama" ? { ollamaModel: m } : { aiModels: { ...prefs.aiModels, [id]: m }, ...(id === "claude" ? { claudeModel: "claude-opus-5-5" } : {}) });
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button size="xs" variant="ghost" aria-label="Model" className="max-w-[190px]">
            <span className="truncate">{id === "ollama" ? prefs.ollamaModel : exact ? exact.replace(/^.*\//, "") : MODES.find((m) => m.value === prefs.aiMode)!.label}</span>
            <ChevronDown size={12} aria-hidden className="shrink-0" />
          </Button>
        </MenuTrigger>
        <MenuContent align="start" label="Model">
          <MenuLabel>{PROVIDERS[id].name}</MenuLabel>
          {id === "ollama" ? null : (
            <MenuRadioGroup<Mode | "exact">
              value={exact ? "exact" : prefs.aiMode}
              onValueChange={(v) => {
                if (v === "exact") return;
                pickModel("");
                setPrefs({ aiMode: v });
              }}
              options={MODES}
            />
          )}
          <MenuSeparator />
          <MenuItem icon={<ListFilter size={14} aria-hidden />} onSelect={() => setAll(true)}>
            {exact ? "Another model…" : "All models…"}
          </MenuItem>
          <MenuItem icon={<PlugZap size={14} aria-hidden />} onSelect={() => void chooseAi()}>
            Change AI…
          </MenuItem>
        </MenuContent>
      </Menu>
      {all ? <AllModels id={id} now={id === "ollama" ? prefs.ollamaModel : exact} onPick={pickModel} onClose={() => setAll(false)} /> : null}
    </>
  );
}

function AllModels({ id, now, onPick, onClose }: { id: ProviderId; now: string; onPick: (m: string) => void; onClose: () => void }) {
  const { prefs } = useShell();
  const [list, setList] = useState<{ id: string; name: string; note?: string }[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let off = false;
    listModels(prefs, id).then(
      (l) => !off && setList(l),
      (e: unknown) => !off && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked for once, when it opens
  }, [id]);
  const shown = (list ?? []).filter((m) => `${m.name} ${m.id}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 200);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Models from ${PROVIDERS[id].name}`} width={480} tall>
      <input type="search" autoFocus aria-label="Find a model" placeholder="Find a model…" value={q} onChange={(e) => setQ(e.target.value)} className={inputClass} />
      {problem ? <p className="mt-3 text-sm text-warn">{problem}</p> : null}
      {list || problem ? null : (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-3" role="status">
          <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Getting the list…
        </p>
      )}
      <ul className="mt-2 max-h-[50vh] overflow-auto">
        {shown.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => (onPick(m.id), onClose())} className={cx("flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-hover focus-visible:shadow-focus", m.id === now && "bg-selected")}>
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              {m.note ? <span className={cx("shrink-0 text-xs", m.note === "Free" ? "text-ok" : "text-ink-3")}>{m.note}</span> : null}
              {m.id === now ? <Check size={14} aria-hidden className="shrink-0 text-accent" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** How many of today's free requests are left, as OpenRouter counts them. */
export function FreeLeft() {
  const { prefs } = useShell();
  const left = useFreeLeft();
  useEffect(() => {
    if (prefs.aiProvider === "openrouter") void countFree();
  }, [prefs.aiProvider]);
  if (prefs.aiProvider !== "openrouter" || !left) return null;
  return (
    <span className={cx("shrink-0 whitespace-nowrap text-2xs tabular-nums", left.left <= 5 ? "text-warn" : "text-ink-3")} title="Free requests left today, counted by OpenRouter">
      {left.left} of {left.of} free left today
    </span>
  );
}
