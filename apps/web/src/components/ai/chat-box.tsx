"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, NameText, Tooltip, useToast } from "@crate/ui";
import { ArrowUp, ChevronDown, ClipboardCopy, FileSpreadsheet, FileText, FileType2, Loader2, Paperclip, PlugZap, Quote, RotateCcw, Sparkles, Square, StickyNote, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import { chosenModel } from "@/lib/ai/ai";
import { newChat, putChat, stoppers, useChats, working, type Chat, type Turn } from "@/lib/ai/chats";
import { plainAnswer, tableIn } from "@/lib/ai/markdown";
import { FREE_WARNING, PROVIDERS, whereItGoes } from "@/lib/ai/providers";
import { changeable, type Pointer } from "@/lib/ai/reading";
import { readableByAi } from "@/lib/ai/readable";
import { readyFor, type Ready } from "@/lib/ai/ready";
import { openBoard } from "@/lib/canvas/open-board";
import { fixWords } from "@/lib/check/run";
import { takeCheck } from "@/lib/check/soon";
import { fileHref } from "@/lib/places";
import { askSpot, type Spot } from "@/lib/spot";
import { toolHref } from "@/lib/tools/list";
import { Answer } from "./answer";
import { ChangeList } from "./change-list";
import { CheckList } from "./check-list";
import { FreeLeft, ModelPicker } from "./model-picker";
import { chooseAi } from "./use-ai";
import { useChat } from "./use-chat";

/** Words the person has selected in the open file. */
function selectedWords(): string {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.anchorNode) return "";
  const el = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement;
  return el?.closest('section[aria-label="Preview"]') ? sel.toString().replace(/\s+/g, " ").trim().slice(0, 2000) : "";
}

/** The first cells a formula reads, to show where a sum came from. */
export function cellsOf(formula: string): Spot | null {
  const m = /(?:('[^']+'|[A-Za-z_][\w.]*)!)?\$?([A-Z]{1,3})\$?(\d{1,7})?(?::\$?([A-Z]{1,3})\$?(\d{1,7})?)?(?![A-Za-z(])/.exec(formula.replace(/^=/, "").replace(/"[^"]*"/g, '""').replace(/^[A-Z]+\(/i, "("));
  if (!m) return null;
  const cell = `${m[2]}${m[3] ?? 1}${m[4] && m[5] ? `:${m[4]}${m[5]}` : ""}`;
  return { cell, ...(m[1] ? { sheet: m[1].replace(/^'|'$/g, "") } : {}) };
}

/** Following an answer into another file keeps the same chat open there. */
const followed = new Map<string, string>();

/** The chat for the open file: the last one had beside it, or a new one. */
export function useFileChat(fileId: string): { chat: Chat | null; others: Chat[]; pick: (id: string) => void; fresh: () => void } {
  const all = useChats();
  const [picked, setPicked] = useState<string | null>(null);
  const mine = useMemo(() => all.filter((c) => c.fileId === fileId), [all, fileId]);
  const came = followed.get(fileId);
  const chat = mine.find((c) => c.id === picked) ?? (came ? all.find((c) => c.id === came) : undefined) ?? mine[0] ?? null;
  useEffect(() => {
    if (!chat) newChat(fileId);
  }, [chat, fileId]);
  return {
    chat,
    others: mine.filter((c) => c.turns.length),
    pick: setPicked,
    fresh: () => {
      followed.delete(fileId);
      setPicked(newChat(fileId).id);
    },
  };
}

export function ChatBox({ file, chat, onWent }: { file: FileRecord; chat: Chat; onWent: (words: string) => void }) {
  const { prefs, navigate } = useShell();
  const { snapshot, createFile } = useLibrary();
  const toast = useToast();
  const { ask, check, stop, accept, undo, refuse, ai } = useChat(chat.id);
  const [draft, setDraft] = useState("");
  const [picking, setPicking] = useState(false);
  const [quote, setQuote] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const near = useRef(true);
  const [low, setLow] = useState(true);
  const busy = stoppers.has(chat.id);
  const last = chat.turns.at(-1);

  useEffect(() => {
    let t = 0;
    const seen = () => {
      window.clearTimeout(t);
      // Pressing the box itself clears the selection; what was chosen stays until it's used or removed.
      t = window.setTimeout(() => {
        const w = selectedWords();
        if (w.length > 2) setQuote(w);
      }, 250);
    };
    document.addEventListener("selectionchange", seen);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("selectionchange", seen);
    };
  }, []);

  // Follows the answer down, unless the person has scrolled up to read.
  useLayoutEffect(() => {
    const el = list.current;
    if (el && near.current) el.scrollTop = el.scrollHeight;
  }, [last?.bits, last?.state, last?.changes, chat.turns.length]);

  const send = useCallback(
    async (q: string, label?: string) => {
      const words = q.trim();
      if (!words || busy) return;
      near.current = true;
      const full = quote ? `About this part of the file: “${quote}”\n\n${words}` : words;
      const typed = draft;
      setDraft("");
      if (!(await ask(full, label ?? (quote ? words : undefined)))) setDraft(typed);
      else setQuote("");
    },
    [ask, busy, draft, quote],
  );

  const go = useCallback(
    (id: string, spot: Spot, words = "") => {
      askSpot(id, spot);
      if (id !== file.id) {
        followed.set(id, chat.id);
        navigate(fileHref(id));
      }
      onWent(words);
    },
    [chat.id, file.id, navigate, onWent],
  );

  const save = async (t: Turn, as: "docx" | "md" | "xlsx") => {
    const title = (t.label ?? t.question).replace(/\s+/g, " ").slice(0, 50).trim() || "Answer";
    try {
      const { convert } = await import("@/lib/convert/convert");
      const text = plainAnswer(t.bits);
      let blob = new Blob([`${text}\n`], { type: "text/markdown" });
      if (as === "docx") blob = (await convert({ name: `${title}.md`, formatId: "md" }, blob, "docx")).outputs[0]!.blob;
      if (as === "xlsx") {
        const Papa = (await import("papaparse")).default;
        blob = (await convert({ name: `${title}.csv`, formatId: "csv" }, new Blob([Papa.unparse(tableIn(t.bits)!)], { type: "text/csv" }), "xlsx")).outputs[0]!.blob;
      }
      const made = await createFile(`${title}.${as}`, file.folderId, blob);
      toast.show({ message: `Saved “${made.name}”.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't save it.", tone: "danger" });
    }
  };

  const press = (r: Ready) => {
    if (busy) return;
    near.current = true;
    if (r.job === "check") void check();
    else if (r.tool) navigate(`${toolHref(r.tool)}&f=${encodeURIComponent(file.id)}`);
    else void send(r.ask!, r.label);
  };
  // Asked for from Tools or a file's menu: starts by itself once the chat is here.
  const checking = useRef(check);
  useEffect(() => {
    checking.current = check;
  });
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (takeCheck(file.id)) void checking.current();
    }, 300);
    return () => window.clearTimeout(t);
  }, [file.id]);

  const provider = prefs.aiProvider === "none" ? null : prefs.aiProvider;
  // Beside another file, the chat's own file is one of the attached ones.
  const extra = [...(chat.fileId === file.id ? [] : [chat.fileId]), ...chat.extra.filter((id) => id !== file.id)].flatMap((id) => snapshot.files.find((f) => f.id === id) ?? []);
  const ready = readyFor(file);
  const isBoard = file.formatId === "canvas";
  const canRead = isBoard || readableByAi(file);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          setLow(near.current);
        }}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-4"
        aria-live="polite"
        aria-busy={busy}
      >
        {chat.turns.length ? (
          <ol className="space-y-6">
            {chat.turns.map((t) => (
              <li key={t.id} className="space-y-3">
                <p className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm leading-[1.5] text-accent-ink [overflow-wrap:anywhere]">{t.label ?? t.question}</p>
                {t.state === "reading" || (t.state === "writing" && !t.bits.length && !t.changes && !t.check) ? (
                  <p role="status" className="flex items-center gap-2 text-sm text-ink-3">
                    <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" />
                    {t.state === "reading" ? `Reading ${t.files.length === 1 ? t.files[0]!.name : `${t.files.length} files`}…` : "Thinking…"}
                  </p>
                ) : null}
                {t.bits.length ? (
                  <Answer
                    bits={t.bits}
                    odd={t.odd}
                    files={t.files.map((f) => ({ ...f, slides: /\.(pptx?|odp)$/i.test(f.name) }))}
                    onGo={(at: Pointer) => go(t.files[at.file]!.id, at.spot, at.words)}
                    onSum={(i, formula) => {
                      const spot = cellsOf(formula);
                      if (spot && t.files[i]) go(t.files[i].id, spot);
                    }}
                    onCard={(id) => {
                      openBoard(file.id)?.show([id]);
                      onWent("");
                    }}
                  />
                ) : null}
                {t.changes ? <ChangeList changes={t.changes} canUndo={!!working.get(t.id)?.undo} onAccept={(p) => void accept(t.id, p)} onRefuse={() => refuse(t.id)} onUndo={() => void undo(t.id)} onGo={(s) => t.changes?.file && go(t.changes.file.id, s)} onOpen={(id) => navigate(fileHref(id))} /> : null}
                {t.check ? <CheckList checked={t.check} slides={/\.(pptx?|odp)$/i.test(t.files[0]?.name ?? "")} busy={busy} canFix={t.check.state !== "alone" && changeable(file) !== null && t.files[0]?.id === file.id} onGo={(s, w) => t.files[0] && go(t.files[0].id, s, w)} onFix={(list) => void send(fixWords(list), "Fix what was found")} /> : null}
                {t.state === "stopped" ? <p className="text-xs text-ink-3">Stopped.</p> : null}
                {t.state === "error" ? (
                  <div role="alert" className="space-y-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
                    <p>{t.error}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" icon={<RotateCcw size={13} aria-hidden />} disabled={busy} onClick={() => void ask(t.question, t.label)}>
                        Try again
                      </Button>
                      {t.errorKind === "setup" || t.errorKind === "limit" ? (
                        <Button size="sm" icon={<PlugZap size={13} aria-hidden />} onClick={() => void chooseAi()}>
                          Change AI
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {t.state === "done" && t.cut.length ? <p className="text-xs text-ink-3">{t.cut.length === 1 ? `${t.cut[0]} is long, so only the parts that fit the question were read.` : "Some files are long, so only the parts that fit the question were read."}</p> : null}
                {t.state === "done" && t.bits.length ? (
                  <div className="flex items-center gap-0.5">
                    <IconButton label="Copy the answer" size="sm" onClick={() => void navigator.clipboard.writeText(plainAnswer(t.bits)).then(() => toast.show({ message: "Copied." }), () => toast.show({ message: "Couldn't copy.", tone: "danger" }))}>
                      <ClipboardCopy size={14} aria-hidden />
                    </IconButton>
                    {isBoard ? (
                      <Button size="sm" variant="ghost" icon={<StickyNote size={13} aria-hidden />} onClick={() => openBoard(file.id)?.put(t.label ?? t.question, plainAnswer(t.bits), [...new Set(t.bits.flatMap((b) => (b.kind === "card" ? [b.id] : [])))])}>
                        Put on the board
                      </Button>
                    ) : null}
                    <Menu>
                      <MenuTrigger asChild>
                        <Button size="sm" variant="ghost">
                          Save as <ChevronDown size={12} aria-hidden />
                        </Button>
                      </MenuTrigger>
                      <MenuContent align="start" label="Save the answer as">
                        <MenuItem icon={<FileType2 size={14} aria-hidden />} onSelect={() => void save(t, "docx")}>
                          Word document
                        </MenuItem>
                        {tableIn(t.bits) ? (
                          <MenuItem icon={<FileSpreadsheet size={14} aria-hidden />} onSelect={() => void save(t, "xlsx")}>
                            Excel sheet
                          </MenuItem>
                        ) : null}
                        <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => void save(t, "md")}>
                          Note
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <div className="flex min-h-full flex-col justify-end gap-4 pb-1">
            <div>
              <span className="grid size-10 place-items-center rounded-xl bg-accent/10 text-accent">
                <Sparkles size={19} aria-hidden />
              </span>
              <h3 className="mt-3 text-lg font-semibold tracking-[-0.015em] text-ink">{isBoard ? "Ask this board" : "Ask about this file"}</h3>
              <p className="mt-1 max-w-[40ch] text-sm text-ink-2">{isBoard ? "It answers from every card at once, and shows which cards it used. Press one to go to it." : canRead ? "Every answer points to the exact place in your file. Tell it to change something and you'll see each change before it's made." : "There's nothing to read in this kind of file. Attach another with + and ask about that."}</p>
            </div>
            {canRead ? (
              <div className="flex flex-wrap gap-1.5">
                {ready.map((r) => (
                  <button key={r.label} type="button" onClick={() => press(r)} className="rounded-full border border-line bg-raised px-3 py-1.5 text-sm text-ink outline-none transition-colors hover:border-accent hover:text-accent focus-visible:shadow-focus">
                    {r.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="relative border-t border-line-subtle p-2.5 max-lg:pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        {low || !chat.turns.length ? null : (
          <IconButton
            label="Go to the end"
            variant="secondary"
            className="absolute -top-10 left-1/2 -translate-x-1/2 rounded-full"
            onClick={() => {
              near.current = true;
              list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
            }}
          >
            <ChevronDown size={14} aria-hidden />
          </IconButton>
        )}
        {chat.turns.length && canRead && !busy ? (
          <div className="mb-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {ready.map((r) => (
              <button key={r.label} type="button" onClick={() => press(r)} className="shrink-0 rounded-full border border-line-subtle px-2.5 py-1 text-xs text-ink-2 outline-none hover:border-accent hover:text-accent focus-visible:shadow-focus">
                {r.label}
              </button>
            ))}
          </div>
        ) : null}
        <form
          className="rounded-xl border border-line bg-raised transition-colors focus-within:border-accent"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          {quote || extra.length ? (
            <div className="flex flex-wrap gap-1 px-2 pt-2">
              {quote ? (
                <span className="inline-flex max-w-full items-center gap-1 rounded-sm bg-accent/10 py-0.5 pl-1.5 pr-0.5 text-xs text-ink">
                  <Quote size={11} aria-hidden className="shrink-0 text-accent" />
                  <span className="max-w-[230px] truncate">{quote}</span>
                  <IconButton label="Don't ask about the selected words" size="xs" className="size-5" onClick={() => setQuote("")}>
                    <X size={11} aria-hidden />
                  </IconButton>
                </span>
              ) : null}
              {extra.map((f) => (
                <span key={f.id} className="inline-flex max-w-full items-center gap-1 rounded-sm bg-sunken py-0.5 pl-1.5 pr-0.5 text-xs text-ink">
                  <NameText name={f.name} className="max-w-[180px]" />
                  {f.id === chat.fileId ? (
                    <span className="w-1" />
                  ) : (
                    <IconButton label={`Remove ${f.name}`} size="xs" className="size-5" onClick={() => putChat(chat.id, (c) => ({ ...c, extra: c.extra.filter((x) => x !== f.id) }))}>
                      <X size={11} aria-hidden />
                    </IconButton>
                  )}
                </span>
              ))}
            </div>
          ) : null}
          <textarea
            ref={input}
            aria-label={isBoard ? "Ask this board" : "Ask about this file"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(draft);
              }
            }}
            rows={1}
            placeholder={isBoard ? "Ask about anything on the board…" : chat.turns.length ? "Ask more, or say what to change…" : "Ask, or say what to change…"}
            className="block max-h-44 min-h-10 w-full resize-none bg-transparent px-3 pb-1 pt-2.5 text-sm text-ink outline-none [field-sizing:content] placeholder:text-ink-3 max-lg:text-md"
          />
          <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
            {isBoard ? null : (
              <Tooltip content="Attach more files">
                <IconButton label="Attach files" size="sm" onClick={() => setPicking(true)}>
                  <Paperclip size={14} aria-hidden />
                </IconButton>
              </Tooltip>
            )}
            <MicButton onText={(t) => dictateInto(input, draft, setDraft, t)} label="Speak instead of typing" />
            {ai.ready ? <ModelPicker /> : null}
            <span className="flex-1" />
            {busy ? (
              <IconButton label="Stop" variant="primary" size="sm" className="rounded-full" onClick={stop}>
                <Square size={11} fill="currentColor" aria-hidden />
              </IconButton>
            ) : (
              <IconButton label="Send" type="submit" variant="primary" size="sm" className="rounded-full" disabled={!draft.trim()}>
                <ArrowUp size={15} aria-hidden />
              </IconButton>
            )}
          </div>
        </form>
        <div className="mt-1.5 flex items-start justify-between gap-3 px-1 text-2xs text-ink-3">
          {provider && ai.ready ? (
            <p>
              {chat.turns.length ? (provider === "ollama" ? "Stays on this computer." : `Goes to ${PROVIDERS[provider].sentTo}.`) : `${whereItGoes(provider)} ${chosenModel(prefs, provider) && provider === "openrouter" ? "" : (FREE_WARNING[provider] ?? "")}`} AI can be wrong; press a source to check.
            </p>
          ) : (
            <button type="button" onClick={() => void chooseAi()} className="rounded-xs text-left font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
              Choose your AI. Free ones work without a card.
            </button>
          )}
          <FreeLeft />
        </div>
      </div>
      {picking ? (
        <PickFiles
          title="Attach files"
          many
          action="Attach"
          accept={(f) => f.id !== file.id && readableByAi(f)}
          onPick={(fs) => putChat(chat.id, (c) => ({ ...c, extra: [...new Set([...c.extra, ...fs.map((f) => f.id)])].slice(0, 20) }))}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </div>
  );
}
