"use client";

import type { FileRecord } from "@crate/file-core";
import { IconButton, Menu, MenuContent, MenuItem, MenuTrigger, NameText, Tooltip, useToast } from "@crate/ui";
import { ArrowRight, ChevronDown, ListChecks, Paperclip, Quote, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { chosenModel, roomFor } from "@/lib/ai/ai";
import { boardFrom } from "@/lib/ai/answer-board";
import { newChat, putChat, stoppers, useChats, working, type Chat, type Turn } from "@/lib/ai/chats";
import { plainAnswer, tableIn } from "@/lib/ai/markdown";
import { FREE_WARNING, PROVIDERS, whereItGoes } from "@/lib/ai/providers";
import { changeable } from "@/lib/ai/reading";
import { readableByAi } from "@/lib/ai/readable";
import { FIRST, readyFor, type Ready } from "@/lib/ai/ready";
import { onJob, takeJob } from "@/lib/ai/soon";
import { serializeCanvas } from "@/lib/canvas/model";
import { openBoard } from "@/lib/canvas/open-board";
import { fixWords } from "@/lib/check/run";
import { useT } from "@/lib/i18n";
import { folderMap, folderPath } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { askSpot, type Spot } from "@/lib/spot";
import { toolHref } from "@/lib/tools/list";
import { Composer } from "./composer";
import { JobIcon } from "./job-icon";
import { FreeLeft, ModelPicker } from "./model-picker";
import { TurnView, type SaveAs } from "./turn-view";
import { chooseAi } from "./use-ai";
import { useChat, useLayers } from "./use-chat";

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
  const t = useT();
  const { prefs, navigate } = useShell();
  const { snapshot, createFile } = useLibrary();
  const toast = useToast();
  const { ask, check, stop, accept, undo, refuse, ai, pack } = useChat(chat.id);
  const [draft, setDraft] = useState("");
  const [picking, setPicking] = useState(false);
  const [quote, setQuote] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const near = useRef(true);
  const [low, setLow] = useState(true);
  const isBoard = file.formatId === "canvas";
  const busy = stoppers.has(chat.id);
  const last = chat.turns.at(-1);

  useEffect(() => {
    let wait = 0;
    const seen = () => {
      window.clearTimeout(wait);
      // Pressing the box itself clears the selection; what was chosen stays until it's used or removed.
      wait = window.setTimeout(() => {
        const w = selectedWords();
        if (w.length > 2) setQuote(w);
      }, 250);
    };
    document.addEventListener("selectionchange", seen);
    return () => {
      window.clearTimeout(wait);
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

  const titleOf = (x: Turn) => (x.label ?? x.question).replace(/\s+/g, " ").slice(0, 50).replace(/[\s?!.,:;]+$/, "") || "Answer";
  const save = async (x: Turn, as: SaveAs) => {
    const title = titleOf(x);
    try {
      const { convert } = await import("@/lib/convert/convert");
      const text = plainAnswer(x.bits);
      let blob = new Blob([`${text}\n`], { type: "text/markdown" });
      if (as === "docx") blob = (await convert({ name: `${title}.md`, formatId: "md" }, blob, "docx")).outputs[0]!.blob;
      if (as === "xlsx") {
        const Papa = (await import("papaparse")).default;
        blob = (await convert({ name: `${title}.csv`, formatId: "csv" }, new Blob([Papa.unparse(tableIn(x.bits)!)], { type: "text/csv" }), "xlsx")).outputs[0]!.blob;
      }
      const made = await createFile(`${title}.${as}`, file.folderId, blob);
      toast.show({ message: `Saved “${made.name}”.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't save it.", tone: "danger" });
    }
  };

  /** The answer and its proof as a board of its own, or as a card on the one that's open. */
  const toBoard = async (x: Turn) => {
    const words = plainAnswer(x.bits);
    const open = isBoard ? openBoard(file.id) : undefined;
    if (open) return open.put(x.label ?? x.question, words, [...new Set(x.bits.flatMap((b) => (b.kind === "card" ? [b.id] : [])))]);
    try {
      const fm = folderMap(snapshot.folders);
      const files = x.files.map((f) => {
        const now = snapshot.files.find((y) => y.id === f.id);
        return { ...f, path: [...folderPath(fm, now?.folderId ?? null).map((d) => d.name), f.name].join("/"), slides: /\.(pptx?|odp)$/i.test(f.name) };
      });
      const made = await createFile(`${titleOf(x)}.canvas`, file.folderId, new Blob([serializeCanvas(boardFrom(x.label ?? x.question, words, x.bits, files))], { type: "application/json" }));
      navigate(fileHref(made.id));
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't make the board.", tone: "danger" });
    }
  };

  const press = (r: Ready) => {
    if (busy) return;
    near.current = true;
    if (r.job === "check") void check();
    else if (r.tool) navigate(`${toolHref(r.tool)}&f=${encodeURIComponent(file.id)}`);
    else void send(r.ask!, r.label);
  };
  // Pressed on Home, above the file or in Tools: starts by itself once the chat is here.
  const pressing = useRef(press);
  useEffect(() => {
    pressing.current = press;
  });
  useEffect(() => {
    const take = () => {
      const job = takeJob(file.id);
      if (job) pressing.current(job);
    };
    const wait = window.setTimeout(take, 300);
    const off = onJob(() => window.setTimeout(take));
    return () => {
      window.clearTimeout(wait);
      off();
    };
  }, [file.id]);

  const provider = prefs.aiProvider === "none" ? null : prefs.aiProvider;
  // Beside another file, the chat's own file is one of the attached ones.
  const extra = [...(chat.fileId === file.id ? [] : [chat.fileId]), ...chat.extra.filter((id) => id !== file.id)].flatMap((id) => snapshot.files.find((f) => f.id === id) ?? []);
  const ready = readyFor(file);
  const canRead = isBoard || readableByAi(file);
  const layers = useLayers(chat, pack, ai.settings, ai.ready && (canRead || extra.length > 0));

  const jobs = (from: number) => (
    <MenuContent align="start" label={t("Ready jobs")}>
      {ready.slice(from).map((r) => (
        <MenuItem key={r.label} icon={<JobIcon job={r} size={14} />} onSelect={() => press(r)}>
          {t(r.label)}
        </MenuItem>
      ))}
    </MenuContent>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          setLow(near.current);
        }}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
        aria-live="polite"
        aria-busy={busy}
      >
        {chat.turns.length ? (
          <ol className="space-y-8">
            {chat.turns.map((x) => (
              <TurnView
                key={x.id}
                turn={x}
                busy={busy}
                board={isBoard}
                canUndo={!!working.get(x.id)?.undo}
                canFix={x.check?.state !== "alone" && changeable(file) !== null && x.files[0]?.id === file.id}
                onGo={go}
                onSum={(id, formula) => {
                  const spot = cellsOf(formula);
                  if (spot) go(id, spot);
                }}
                onCard={(id) => {
                  openBoard(file.id)?.show([id]);
                  onWent("");
                }}
                onAccept={(p) => void accept(x.id, p)}
                onRefuse={() => refuse(x.id)}
                onUndo={() => void undo(x.id)}
                onOpen={(id) => navigate(fileHref(id))}
                onFix={(found) => void send(fixWords(found), "Fix what was found")}
                onAgain={() => (x.check ? void check() : void ask(x.question, x.label))}
                onChooseAi={() => void chooseAi()}
                onCopy={() => void navigator.clipboard.writeText(plainAnswer(x.bits)).then(() => toast.show({ message: t("Copied.") }), () => toast.show({ message: t("Couldn't copy."), tone: "danger" }))}
                onSave={(as) => void save(x, as)}
                onBoard={() => void toBoard(x)}
              />
            ))}
          </ol>
        ) : (
          <div className="flex min-h-full flex-col justify-center gap-5 py-2">
            <div>
              <h3 className="text-xl font-semibold tracking-[-0.022em] text-ink">{isBoard ? t("Ask this board") : t("Ask this file")}</h3>
              <p className="mt-1.5 max-w-[42ch] text-sm leading-[1.55] text-ink-2">{isBoard ? t("It answers from every card at once, and shows which cards it used.") : canRead ? t("Every answer shows the exact line it came from. Ask for a change and you see it before it's made.") : t("There's nothing to read in this kind of file. Attach another one and ask about that.")}</p>
            </div>
            {canRead ? (
              <ul className="overflow-hidden rounded-xl border border-line-subtle">
                {ready.slice(0, FIRST).map((r) => (
                  <li key={r.label} className="border-b border-line-subtle">
                    <button type="button" onClick={() => press(r)} className="group flex w-full items-center gap-3 px-3.5 py-3 text-left outline-none transition-colors hover:bg-hover focus-visible:shadow-focus">
                      <JobIcon job={r} size={17} className="shrink-0 text-ink-2" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-ink">{t(r.label)}</span>
                        {r.note ? <span className="block truncate text-xs text-ink-3">{t(r.note)}</span> : null}
                      </span>
                      <ArrowRight size={14} aria-hidden className="shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                    </button>
                  </li>
                ))}
                {ready.length > FIRST ? (
                  <li>
                    <Menu>
                      <MenuTrigger asChild>
                        <button type="button" className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm text-ink-2 outline-none transition-colors hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                          <ChevronDown size={15} aria-hidden className="mx-px shrink-0" />
                          {t("{n} more jobs", { n: ready.length - FIRST })}
                        </button>
                      </MenuTrigger>
                      {jobs(FIRST)}
                    </Menu>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </div>
        )}
      </div>

      <div className="relative p-3 pt-1 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {low || !chat.turns.length ? null : (
          <IconButton
            label={t("Go to the end")}
            variant="secondary"
            className="absolute -top-9 left-1/2 -translate-x-1/2 rounded-full"
            onClick={() => {
              near.current = true;
              list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
            }}
          >
            <ChevronDown size={14} aria-hidden />
          </IconButton>
        )}
        <Composer
          input={input}
          value={draft}
          onChange={setDraft}
          onSend={() => void send(draft)}
          onStop={stop}
          busy={busy}
          label={isBoard ? t("Ask this board") : t("Ask this file")}
          placeholder={isBoard ? t("Ask about anything on the board…") : chat.turns.length ? t("Ask more, or say what to change…") : t("Ask, or say what to change…")}
          layers={layers}
          room={roomFor(ai.settings)}
          chips={
            quote || extra.length ? (
              <div className="flex flex-wrap gap-1 px-2.5 pt-2.5">
                {quote ? (
                  <span className="inline-flex max-w-full items-center gap-1 rounded-sm bg-sunken py-0.5 pl-1.5 pr-0.5 text-xs text-ink">
                    <Quote size={11} aria-hidden className="shrink-0 text-ink-3" />
                    <span className="max-w-[230px] truncate">{quote}</span>
                    <IconButton label={t("Don't ask about the selected words")} size="xs" className="size-5" onClick={() => setQuote("")}>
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
                      <IconButton label={`Remove ${f.name}`} size="xs" className="size-5" onClick={() => putChat(chat.id, (c) => ({ ...c, extra: c.extra.filter((y) => y !== f.id) }))}>
                        <X size={11} aria-hidden />
                      </IconButton>
                    )}
                  </span>
                ))}
              </div>
            ) : null
          }
          tools={
            <>
              {isBoard ? null : (
                <Tooltip content={t("Attach more files")}>
                  <IconButton label={t("Attach more files")} size="sm" onClick={() => setPicking(true)}>
                    <Paperclip size={14} aria-hidden />
                  </IconButton>
                </Tooltip>
              )}
              {canRead && chat.turns.length ? (
                <Menu>
                  <MenuTrigger asChild>
                    <IconButton label={t("Ready jobs")} size="sm" disabled={busy}>
                      <ListChecks size={14} aria-hidden />
                    </IconButton>
                  </MenuTrigger>
                  {jobs(0)}
                </Menu>
              ) : null}
            </>
          }
          after={ai.ready ? <ModelPicker /> : null}
        />
        <div className="mt-2 flex items-start justify-between gap-3 px-1.5 text-2xs leading-[1.45] text-ink-3">
          {provider && ai.ready ? (
            <p>
              {chat.turns.length ? (provider === "ollama" ? "Stays on this computer." : `Goes to ${PROVIDERS[provider].sentTo}.`) : `${whereItGoes(provider)} ${chosenModel(prefs, provider) && provider === "openrouter" ? "" : (FREE_WARNING[provider] ?? "")}`} AI can be wrong; press a source to check.
            </p>
          ) : (
            <button type="button" onClick={() => void chooseAi()} className="rounded-xs text-left text-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
              {t("Choose your AI. Free ones work without a card.")}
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
