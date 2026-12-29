"use client";

import { Button, cx, useToast } from "@crate/ui";
import { ArrowUp, ClipboardCopy, FileText, KeyRound, Loader2, MessageSquareText, Square, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { useLibrary } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { aiReady, chat, providerLabel, type ChatTurn } from "@/lib/ai/ai";
import { ASK_SYSTEM, askMessage, pickSources, splitCitations, type Source } from "@/lib/ai/ask";
import { askWithSkills, fillInstructions, findMentions, searchSkills, stripMentions, type Skill } from "@/lib/ai/skills";
import { SkillsManager, SkillSuggestions } from "@/components/skills/skills-ui";
import { useSkills } from "@/components/skills/skills-store";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref, hrefParam, markPage } from "@/lib/places";
import type { TextDoc } from "@/lib/search/text";

interface Turn {
  question: string;
  sources: Source[];
  answer: string;
  /** "found": no AI is set up, so the passages themselves are the result. */
  state: "asking" | "done" | "error" | "stopped" | "found";
  error?: string;
  /** Skills applied to this answer, by name. */
  skills?: string[];
}

interface Pending {
  question: string;
  skills: Skill[];
  values: Record<string, Record<string, string>>;
}

const EXAMPLES = ["What is the total of all invoices?", "When is the deposit returned?", "Summarise the meeting notes", "Which files mention Northwind?"];

const FIND_EXAMPLES = ["When is the deposit returned?", "Invoice total and due date", "What did we decide in the meeting?", "Phone number for the clinic"];

export function AskView() {
  const { prefs, href, navigate } = useShell();
  const { snapshot } = useLibrary();
  const index = useTextIndex();
  const fileId = hrefParam(href, "file");
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const scopeFile = fileId ? (snapshot.files.find((f) => f.id === fileId) ?? null) : null;
  const names = useMemo(() => new Map(snapshot.files.map((f) => [f.id, f.name])), [snapshot.files]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const askRef = useRef<HTMLTextAreaElement>(null);
  const skills = useSkills();
  const [pending, setPending] = useState<Pending | null>(null);
  const [managing, setManaging] = useState(false);
  const [pick, setPick] = useState(0);
  const typing = draft.match(/(?:^|\s)@([a-z0-9-]{0,40})$/);
  const suggestions = typing ? searchSkills(skills, typing[1]!) : [];
  const complete = (s: Skill) => {
    setDraft((d) => d.replace(/@([a-z0-9-]{0,40})$/, `@${s.name} `));
    setPick(0);
  };
  const stop = useRef<AbortController | null>(null);
  const ready = aiReady(prefs);
  const busy = turns.at(-1)?.state === "asking";
  const s = index.status;

  const docs = (): TextDoc[] => {
    // Archived files are left out of "everything", but a file you chose yourself is always included.
    const live = new Set(snapshot.files.filter((f) => fileActive(fm, f) || f.id === scopeFile?.id).map((f) => f.id));
    return [...index.entries.values()].filter((e) => !e.error && live.has(e.fileId) && (!scopeFile || e.fileId === scopeFile.id));
  };

  /** Runs a question. Mentioned skills are shown for confirmation first; they never run silently. */
  const ask = async (question: string, confirmed?: Pending) => {
    const q = question.trim();
    if (!q || busy) return;
    const mentioned = confirmed ? confirmed.skills : ready.ok ? findMentions(q, skills) : [];
    if (mentioned.length && !confirmed) {
      setPending({ question: q, skills: mentioned, values: {} });
      return;
    }
    setPending(null);
    setDraft("");
    const plain = stripMentions(q, mentioned) || q;
    const system = ASK_SYSTEM + askWithSkills(mentioned, confirmed?.values ?? {});
    let pool = docs();
    if (scopeFile && !pool.length) {
      const e = await index.ensure(scopeFile);
      pool = e && !e.error ? [e] : [];
    }
    const sources = pickSources(pool, names, plain);
    const at = turns.length;
    const put = (patch: Partial<Turn>) => setTurns((t) => t.map((x, i) => (i === at ? { ...x, ...patch } : x)));
    setTurns((t) => [...t, { question: q, sources, answer: "", state: "asking", skills: mentioned.map((s) => s.name) }]);
    if (!sources.length) {
      put({ state: "error", error: scopeFile ? "Crate couldn't find any text in this file to answer from." : "None of your files mention these words. Try other words, or check Settings → Search & AI that files have been read." });
      return;
    }
    if (!ready.ok) {
      put({ state: "found" });
      return;
    }
    // Earlier questions and answers give follow-ups their context; only this question's passages are sent.
    const history: ChatTurn[] = turns.filter((t) => t.state === "done").flatMap((t) => [
      { role: "user" as const, content: t.question },
      { role: "assistant" as const, content: t.answer },
    ]);
    const ctrl = new AbortController();
    stop.current = ctrl;
    try {
      const answer = await chat(prefs, system, [...history, { role: "user", content: askMessage(plain, sources) }], (all) => put({ answer: all }), ctrl.signal);
      put({ answer, state: "done" });
    } catch (e) {
      put({ state: ctrl.signal.aborted ? "stopped" : "error", error: e instanceof Error ? e.message : String(e) });
    } finally {
      stop.current = null;
    }
  };

  // A question sent on from the box on Home is asked once, as soon as the files' text is in.
  const came = hrefParam(href, "q");
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!came || asked.current === came || (!index.status.ready && index.status.total > 0)) return;
    asked.current = came;
    void ask(came);
  });

  const open = (src: Source) => {
    if (src.page) markPage(src.fileId, src.page);
    navigate(fileHref(src.fileId));
  };

  return (
    <AppPage
      title="Ask your files"
      description={
        <>
          {ready.ok ? <>Answers come only from your files, with the passages they used. Using {providerLabel(prefs)}.</> : <>Ask in your own words and Crate finds the passages in your files. Add your own AI to get written answers too.</>}{" "}
          <Link href="/app/settings/ai/" className="text-accent hover:underline">
            Settings
          </Link>
          {" · "}
          <button type="button" onClick={() => setManaging(true)} className="text-accent hover:underline">
            Skills
          </button>{" "}
          (type @ to use one)
        </>
      }
    >
        <div className="mx-auto flex max-w-[760px] flex-col gap-6">
          {ready.ok ? null : <BringYourOwnAi onSettings={() => navigate("/app/settings/ai/")} />}
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
            <span>Asking</span>
            {scopeFile ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sunken py-0.5 pl-2 pr-1 text-ink">
                <FileText size={12} aria-hidden />
                {scopeFile.name}
                <button type="button" aria-label="Ask all files instead" onClick={() => navigate("/app/ask/")} className="grid size-4 place-items-center rounded-full hover:bg-hover">
                  <X size={11} aria-hidden />
                </button>
              </span>
            ) : (
              <span className="rounded-full bg-sunken px-2 py-0.5 text-ink">all files</span>
            )}
            <span className="text-ink-3">
              · {s.ready} of {s.total} files read{s.current ? ", reading more…" : ""}
            </span>
          </div>

          {turns.length === 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {(ready.ok ? EXAMPLES : FIND_EXAMPLES).map((ex) => (
                <button key={ex} type="button" onClick={() => void ask(ex)} className="rounded-md border border-line-subtle bg-surface px-3 py-2.5 text-left text-sm text-ink-2 hover:border-line hover:text-ink">
                  {ex}
                </button>
              ))}
            </div>
          ) : null}

          <ol className="flex flex-col gap-8" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className="flex flex-col gap-3">
                <p className="self-end rounded-lg bg-selected px-3 py-2 text-sm text-ink">{t.question}</p>
                {t.skills?.length ? <p className="-mt-1 self-end text-2xs text-ink-3">With {t.skills.map((n) => `@${n}`).join(", ")}</p> : null}
                <div className="text-sm leading-6 text-ink">
                  {t.state === "asking" && !t.answer ? (
                    <span className="flex items-center gap-2 text-ink-2">
                      <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Reading {t.sources.length} {t.sources.length === 1 ? "passage" : "passages"}…
                    </span>
                  ) : null}
                  {t.answer ? (
                    <div className="whitespace-pre-wrap">
                      {splitCitations(t.answer, t.sources.length).map((p, j) =>
                        p.kind === "text" ? (
                          <span key={j}>{p.text}</span>
                        ) : (
                          <button
                            key={j}
                            type="button"
                            onClick={() => open(t.sources[p.n - 1]!)}
                            title={`${t.sources[p.n - 1]!.fileName}${t.sources[p.n - 1]!.page ? `, page ${t.sources[p.n - 1]!.page}` : ""}`}
                            className="mx-0.5 inline-grid h-4 min-w-4 place-items-center rounded-xs bg-[var(--bg-selected)] px-1 align-[1px] text-2xs font-semibold text-accent hover:underline"
                          >
                            {p.n}
                          </button>
                        ),
                      )}
                    </div>
                  ) : null}
                  {t.state === "error" || t.state === "stopped" ? <p className={cx("mt-1", t.state === "error" ? "text-warn" : "text-ink-3")}>{t.error}</p> : null}
                </div>
                {t.state === "found" ? <FoundPassages turn={t} onOpen={open} /> : null}
                {t.sources.length && t.state !== "found" ? (
                  <details className="group text-xs text-ink-2">
                    <summary className="cursor-default select-none text-ink-3 hover:text-ink-2">
                      Sent {t.sources.length} {t.sources.length === 1 ? "passage" : "passages"} from {new Set(t.sources.map((x) => x.fileId)).size} {new Set(t.sources.map((x) => x.fileId)).size === 1 ? "file" : "files"}
                    </summary>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {t.sources.map((src) => (
                        <li key={src.n}>
                          <button type="button" onClick={() => open(src)} className="w-full rounded-sm border border-line-subtle px-2.5 py-1.5 text-left hover:border-line">
                            <span className="font-medium text-ink">
                              [{src.n}] {src.fileName}
                              {src.page ? `, page ${src.page}` : ""}
                            </span>
                            <span className="mt-0.5 line-clamp-2 block">{src.text}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>

          {pending ? <SkillConfirm pending={pending} onChange={setPending} onRun={(p) => void ask(p.question, p)} onWithout={() => void ask(stripMentions(pending.question, pending.skills) || pending.question, { ...pending, skills: [] })} onCancel={() => setPending(null)} /> : null}
          {suggestions.length && !pending ? <SkillSuggestions items={suggestions} active={Math.min(pick, suggestions.length - 1)} onPick={complete} className="sticky bottom-24 self-start" /> : null}
          <form
            className="sticky bottom-4 flex items-end gap-2 rounded-lg bg-raised p-2 shadow-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(draft);
            }}
          >
            <label htmlFor="ask-input" className="sr-only">
              Question
            </label>
            <textarea
              id="ask-input"
              ref={askRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (suggestions.length && !pending) {
                  const at = Math.min(pick, suggestions.length - 1);
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    return setPick((at + (e.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    return complete(suggestions[at]!);
                  }
                }
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(draft);
                }
              }}
              rows={1}
              placeholder={scopeFile ? `Ask about ${scopeFile.name}…` : "Ask about your files…"}
              className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-ink outline-none placeholder:text-ink-3 [field-sizing:content]"
            />
            <MicButton onText={(t) => dictateInto(askRef, draft, setDraft, t)} label="Ask by voice" />
            {busy ? (
              <Button size="sm" type="button" icon={<Square size={12} aria-hidden />} onClick={() => stop.current?.abort()}>
                Stop
              </Button>
            ) : (
              <Button size="sm" type="submit" variant="primary" disabled={!draft.trim()} icon={<ArrowUp size={14} aria-hidden />}>
                {ready.ok ? "Ask" : "Find"}
              </Button>
            )}
          </form>
          {turns.length ? (
            <button type="button" onClick={() => setTurns([])} className="self-center text-xs text-ink-3 hover:text-ink-2">
              <MessageSquareText size={12} aria-hidden className="mr-1 inline" />
              New conversation
            </button>
          ) : null}
        </div>
      {managing ? <SkillsManager onClose={() => setManaging(false)} /> : null}
    </AppPage>
  );
}

/** Says plainly that written answers need an AI of the person's own, and what each choice costs. */
function BringYourOwnAi({ onSettings }: { onSettings: () => void }) {
  return (
    <section aria-label="Bring your own AI" className="flex flex-wrap items-start gap-x-4 gap-y-3 rounded-lg border border-line-subtle bg-surface p-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent/12 text-accent">
        <KeyRound size={17} aria-hidden />
      </span>
      <div className="min-w-[220px] flex-1">
        <h3 className="text-sm font-semibold text-ink">Written answers: bring your own AI</h3>
        <p className="mt-1 text-sm text-ink-2">Crate is free and has no AI of its own. Without one, this page still finds the right passages, on this device. For answers in sentences, connect either:</p>
        <ul className="mt-2 flex list-disc flex-col gap-0.5 pl-5 text-sm text-ink-2">
          <li>Claude, with your own Anthropic API key. Anthropic charges you for what you use.</li>
          <li>Ollama, a free model that runs on your own computer.</li>
        </ul>
      </div>
      <Button size="sm" onClick={onSettings}>
        Connect an AI
      </Button>
    </section>
  );
}

/** The result without an AI: the passages, and a ready-made prompt for any assistant. */
function FoundPassages({ turn, onOpen }: { turn: Turn; onOpen: (s: Source) => void }) {
  const toast = useToast();
  const files = new Set(turn.sources.map((x) => x.fileId)).size;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${ASK_SYSTEM}\n\n${askMessage(turn.question, turn.sources)}`);
      toast.show({ message: "Copied. Paste it into ChatGPT, Claude, Gemini or any other assistant." });
    } catch {
      toast.show({ message: "Couldn't copy.", tone: "danger" });
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-ink-2">
        {turn.sources.length} {turn.sources.length === 1 ? "passage" : "passages"} from {files} {files === 1 ? "file" : "files"}, best match first
      </p>
      <ul className="flex flex-col gap-2">
        {turn.sources.map((src) => (
          <li key={src.n}>
            <button type="button" onClick={() => onOpen(src)} className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2.5 text-left text-sm outline-none hover:border-line focus-visible:shadow-focus">
              <span className="font-medium text-ink">
                {src.fileName}
                {src.page ? <span className="font-normal text-ink-3">, page {src.page}</span> : null}
              </span>
              <span className="mt-1 line-clamp-4 block text-ink-2">{src.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button size="sm" icon={<ClipboardCopy size={13} aria-hidden />} onClick={() => void copy()}>
          Copy question and passages
        </Button>
        <span className="text-xs text-ink-3">To paste into an assistant you already use. It will see these passages.</span>
      </div>
    </div>
  );
}

/** Shown before a question that mentions skills: what each skill will tell the AI, and its inputs. */
function SkillConfirm({ pending, onChange, onRun, onWithout, onCancel }: { pending: Pending; onChange: (p: Pending) => void; onRun: (p: Pending) => void; onWithout: () => void; onCancel: () => void }) {
  const missing = pending.skills.some((s) => s.inputs.some((i) => !pending.values[s.id]?.[i.key]?.trim()));
  return (
    <section aria-label="Confirm skills" className="rounded-lg border border-accent/40 bg-surface p-3 shadow-1">
      <p className="text-sm font-medium text-ink">Use {pending.skills.length === 1 ? "this skill" : "these skills"} for the answer?</p>
      <ul className="mt-2 flex flex-col gap-2">
        {pending.skills.map((s) => (
          <li key={s.id} className="rounded-md bg-sunken/60 px-3 py-2">
            <p className="text-xs text-ink">
              <span className="font-mono text-accent">@{s.name}</span> {s.title}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-xs text-ink-2">{fillInstructions(s.instructions, pending.values[s.id] ?? {})}</p>
            {s.inputs.map((i) => (
              <label key={i.key} className="mt-1.5 flex items-center gap-2 text-xs">
                <span className="text-ink-2">{i.label}</span>
                <input
                  value={pending.values[s.id]?.[i.key] ?? ""}
                  placeholder={i.placeholder}
                  onChange={(e) => onChange({ ...pending, values: { ...pending.values, [s.id]: { ...pending.values[s.id], [i.key]: e.target.value } } })}
                  className="h-7 min-w-0 flex-1 rounded-sm border border-line bg-surface px-2 text-xs outline-none focus-visible:shadow-focus"
                />
              </label>
            ))}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" onClick={onWithout}>
          Ask without skills
        </Button>
        <Button size="sm" variant="primary" disabled={missing} onClick={() => onRun(pending)}>
          Ask with {pending.skills.length === 1 ? "skill" : "skills"}
        </Button>
      </div>
    </section>
  );
}
