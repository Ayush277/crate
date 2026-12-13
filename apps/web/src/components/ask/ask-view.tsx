"use client";

import { Button, cx, EmptyState } from "@crate/ui";
import { ArrowUp, FileText, Loader2, MessageSquareText, Settings2, Square, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { useLibrary } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { aiReady, chat, providerLabel, type ChatTurn } from "@/lib/ai/ai";
import { ASK_SYSTEM, askMessage, pickSources, splitCitations, type Source } from "@/lib/ai/ask";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref, hrefParam, markPage } from "@/lib/places";
import type { TextDoc } from "@/lib/search/text";

interface Turn {
  question: string;
  sources: Source[];
  answer: string;
  state: "asking" | "done" | "error" | "stopped";
  error?: string;
}

const EXAMPLES = ["What is the total of all invoices?", "When is the deposit returned?", "Summarise the meeting notes", "Which files mention Northwind?"];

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
  const stop = useRef<AbortController | null>(null);
  const ready = aiReady(prefs);
  const busy = turns.at(-1)?.state === "asking";
  const s = index.status;

  const docs = (): TextDoc[] => {
    // Archived files are left out of "everything", but a file you chose yourself is always included.
    const live = new Set(snapshot.files.filter((f) => fileActive(fm, f) || f.id === scopeFile?.id).map((f) => f.id));
    return [...index.entries.values()].filter((e) => !e.error && live.has(e.fileId) && (!scopeFile || e.fileId === scopeFile.id));
  };

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setDraft("");
    let pool = docs();
    if (scopeFile && !pool.length) {
      const e = await index.ensure(scopeFile);
      pool = e && !e.error ? [e] : [];
    }
    const sources = pickSources(pool, names, q);
    const at = turns.length;
    const put = (patch: Partial<Turn>) => setTurns((t) => t.map((x, i) => (i === at ? { ...x, ...patch } : x)));
    setTurns((t) => [...t, { question: q, sources, answer: "", state: "asking" }]);
    if (!sources.length) {
      put({ state: "error", error: scopeFile ? "Crate couldn't find any text in this file to answer from." : "None of your files mention these words. Try other words, or check Settings → Search & AI that files have been read." });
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
      const answer = await chat(prefs, ASK_SYSTEM, [...history, { role: "user", content: askMessage(q, sources) }], (all) => put({ answer: all }), ctrl.signal);
      put({ answer, state: "done" });
    } catch (e) {
      put({ state: ctrl.signal.aborted ? "stopped" : "error", error: e instanceof Error ? e.message : String(e) });
    } finally {
      stop.current = null;
    }
  };

  const open = (src: Source) => {
    if (src.page) markPage(src.fileId, src.page);
    navigate(fileHref(src.fileId));
  };

  return (
    <AppPage
      title="Ask your files"
      description={
        <>
          Answers come only from your files, with the passages they used. {ready.ok ? <>Using {providerLabel(prefs)}.</> : null}{" "}
          <Link href="/app/settings/ai/" className="text-accent hover:underline">
            Settings
          </Link>
        </>
      }
    >
      {!ready.ok ? (
        <EmptyState
          icon={<Settings2 size={18} aria-hidden />}
          title="Choose an AI to answer"
          actions={
            <Button variant="primary" onClick={() => navigate("/app/settings/ai/")}>
              Open Search & AI settings
            </Button>
          }
        >
          Crate has no AI of its own. Use Claude with your own Anthropic API key, or a free model on this computer with Ollama. Search inside files works without either.
        </EmptyState>
      ) : (
        <div className="mx-auto flex max-w-[760px] flex-col gap-6">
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
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" onClick={() => void ask(ex)} className="rounded-md border border-line-subtle bg-surface px-3 py-2.5 text-left text-sm text-ink-2 hover:border-line hover:text-ink">
                  {ex}
                </button>
              ))}
            </div>
          ) : null}

          <ol className="flex flex-col gap-8" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className="flex flex-col gap-3">
                <p className="self-end rounded-lg bg-[linear-gradient(var(--bg-selected),var(--bg-selected))] px-3 py-2 text-sm text-ink">{t.question}</p>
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
                {t.sources.length ? (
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

          <form
            className="sticky bottom-4 flex items-end gap-2 rounded-lg border border-line bg-raised p-2 shadow-2"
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
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(draft);
                }
              }}
              rows={1}
              placeholder={scopeFile ? `Ask about ${scopeFile.name}…` : "Ask about your files…"}
              className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-ink outline-none placeholder:text-ink-3 [field-sizing:content]"
            />
            {busy ? (
              <Button size="sm" type="button" icon={<Square size={12} aria-hidden />} onClick={() => stop.current?.abort()}>
                Stop
              </Button>
            ) : (
              <Button size="sm" type="submit" variant="primary" disabled={!draft.trim()} icon={<ArrowUp size={14} aria-hidden />}>
                Ask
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
      )}
    </AppPage>
  );
}
