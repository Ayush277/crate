"use client";

import type { FileRecord } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { AiError, aiReady, chat, roomFor, seesPictures, type AiSettings, type ChatTurn } from "@/lib/ai/ai";
import { applyOffer, bitsOf, isWork, numbersToCheck, prepare, readOffer, showOffer, splitReply } from "@/lib/ai/assistant";
import { ASK_BOARD_SYSTEM, boardBits, boardText, cardsOn } from "@/lib/ai/board";
import { chatNow, putChat, putTurn, stoppers, working, type Chat, type Turn } from "@/lib/ai/chats";
import { readForAi, strangeNumbers, type Reading } from "@/lib/ai/reading";
import { tokensIn, type Counted, type Layer } from "@/lib/ai/tokens";
import { cardWords, parseCanvas } from "@/lib/canvas/model";
import { openBoard } from "@/lib/canvas/open-board";
import { inOrder } from "@/lib/check/finding";
import { checkByAi, checkByCrate } from "@/lib/check/run";
import { flushFile, reloadFile } from "@/lib/editing/bus";
import { liveFor } from "@/lib/live/rooms";
import { fileHref } from "@/lib/places";
import { dayKey } from "@/lib/planner/model";
import { useAi } from "./use-ai";

const BOARD_REFS = /\s*\[c\d+(?:\s*[,;]\s*c\d+)*\]/gi;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The last few files read, so a second question about the same file doesn't read it again. */
const kept = new Map<string, Reading>();

/** Reads files the way the AI gets them, using Crate's own text index for PDFs, scans and photos. */
export function useReadings() {
  const { getBytes, snapshot } = useLibrary();
  const index = useTextIndex();
  const now = useRef(snapshot);
  useEffect(() => {
    now.current = snapshot;
  });
  return useCallback(
    async (id: string): Promise<Reading> => {
      await flushFile(id).catch(() => undefined);
      const file = now.current.files.find((f) => f.id === id);
      if (!file) throw new Error("One of the files isn't in Crate any more.");
      const key = `${id}:${file.modifiedAt}`;
      const had = kept.get(key);
      if (had) return had;
      const blob = await getBytes(file);
      if (!blob) throw new Error(`Crate couldn't open “${file.name}”.`);
      const r = await readForAi(file, blob, async () => (await index.ensure(file))?.pages ?? null);
      kept.set(key, r);
      if (kept.size > 12) kept.delete(kept.keys().next().value!);
      return r;
    },
    [getBytes, index],
  );
}

/** The files a conversation is about: the one it started beside, then the attached ones. */
const filesIn = (c: Pick<Chat, "fileId" | "extra">, all: readonly FileRecord[]): FileRecord[] => [...new Set([c.fileId, ...c.extra])].flatMap((id) => all.find((f) => f.id === id) ?? []);

/** What was said before, as the AI gets it: the last eight questions and answers. */
function historyOf(before: readonly Turn[], board: boolean): ChatTurn[] {
  return before
    .filter((t) => t.state === "done" || t.answer)
    .slice(-8)
    .flatMap((t): ChatTurn[] => [
      { role: "user", content: t.question },
      { role: "assistant", content: `${(board ? t.answer.replace(BOARD_REFS, "") : splitReply(t.answer).words) || "(I offered changes.)"}${t.changes ? `\n(The changes I offered: ${{ done: "accepted, and in the file now", undone: "accepted, then undone", no: "not accepted" }[t.changes.state as string] ?? "not accepted yet"}.)` : ""}` },
    ]);
}

interface Packed {
  system: string;
  files: string;
  cut: string[];
  layers: Layer[];
  readings: Reading[];
  /** Beside a board: its cards. */
  cards: ReturnType<typeof cardsOn> | null;
}

/** Asking, stopping, and putting accepted changes into the file, for one conversation. */
export function useChat(chatId: string | null) {
  const { getBytes, saveContent, checkpoint, createFile, snapshot } = useLibrary();
  const read = useReadings();
  const ai = useAi();
  const toast = useToast();
  const files = useRef(snapshot.files);
  useEffect(() => {
    files.current = snapshot.files;
  });

  /** Reads the chat's files and puts together what a question would be sent with. */
  const pack = useCallback(
    async (c: Chat, before: readonly Turn[], q: string, settings: AiSettings): Promise<Packed> => {
      const board = files.current.find((f) => f.id === c.fileId && f.formatId === "canvas");
      const chatLayer: Layer = { id: "chat", tokens: historyOf(before, !!board).reduce((n, t) => n + tokensIn(t.content), 0) };
      const question: Layer = { id: "question", tokens: tokensIn(q) };
      if (board) {
        // Beside a board, the questions are about its cards.
        let doc = openBoard(board.id)?.doc();
        if (!doc) {
          const blob = await getBytes(board);
          const parsed = parseCanvas(blob ? await blob.text() : "");
          if (!parsed.ok) throw new Error(parsed.message);
          doc = parsed.doc;
        }
        const cards = cardsOn(doc);
        if (!cards.length) throw new Error("There are no cards on this board yet.");
        const { text, cut } = boardText(cards, q, roomFor(settings));
        const tokens = tokensIn(text);
        return { system: ASK_BOARD_SYSTEM, files: `${text}\n\n`, cut: cut ? [board.name] : [], readings: [], cards, layers: [{ id: "files", tokens, parts: [{ name: board.name, tokens, cut }] }, chatLayer, question, { id: "rules", tokens: tokensIn(ASK_BOARD_SYSTEM) }] };
      }
      const readings = await Promise.all(filesIn(c, files.current).map((f) => read(f.id)));
      const p = prepare(readings, q, roomFor(settings));
      return { system: p.system, files: p.files, cut: p.cut, readings, cards: null, layers: [{ id: "files", tokens: tokensIn(p.files), parts: p.parts }, chatLayer, question, { id: "rules", tokens: tokensIn(p.system) }] };
    },
    [getBytes, read],
  );

  const ask = useCallback(
    async (question: string, label?: string) => {
      const c = chatId ? chatNow(chatId) : undefined;
      const q = question.trim();
      if (!c || !q || stoppers.has(c.id)) return false;
      const settings: AiSettings | null = await ai.start();
      if (!settings) return false;
      const turn: Turn = { id: crypto.randomUUID(), question: q, ...(label ? { label } : {}), files: filesIn(c, files.current).map((f) => ({ id: f.id, name: f.name })), state: "reading", answer: "", bits: [], odd: [], cut: [], at: Date.now() };
      const before = c.turns;
      putChat(c.id, (x) => ({ ...x, at: turn.at, title: x.turns.length ? x.title : (label ?? q).slice(0, 60), turns: [...x.turns, turn].slice(-60) }));
      const stop = new AbortController();
      stoppers.set(c.id, stop);
      const put = (p: Partial<Turn> | ((t: Turn) => Partial<Turn>)) => putTurn(c.id, turn.id, p);
      let frame = 0;
      const began = performance.now();
      try {
        const p = await pack(c, before, q, settings);
        stop.signal.throwIfAborted();
        const { cards } = p;
        const asBits = (words: string): Turn["bits"] => {
          if (!cards) return bitsOf(words, p.readings);
          const by = new Map(cards.map((x) => [x.id, x]));
          return boardBits(words, cards).map((b) => ("text" in b ? { kind: "text", text: b.text } : { kind: "card", id: b.card, title: by.get(b.card)!.title || cardWords(by.get(b.card)!.body).title, words: by.get(b.card)!.body }));
        };
        const readings = seesPictures(settings) ? p.readings : p.readings.map((r) => ({ ...r, picture: undefined }));
        put({ state: "writing", cut: p.cut, used: { layers: p.layers, wrote: 0, took: 0 } });
        const history = historyOf(before, !!cards);
        let counted: Counted | undefined;
        const pictures = readings.flatMap((r) => (r.picture ? [r.picture] : [])).slice(0, 8);
        // The files go with the first message, so Claude doesn't have to read them again for each question.
        const turns: ChatTurn[] = [...history, { role: "user", content: q }];
        turns[0] = { ...turns[0]!, files: p.files, ...(pictures.length ? { pictures } : {}) };
        let latest = "";
        const show = () => {
          frame = 0;
          const { words, making } = splitReply(latest);
          put({ answer: latest, bits: asBits(words), ...(making ? { changes: { state: "writing", file: null, rows: [] } } : {}) });
        };
        const answer = await chat(
          settings,
          p.system,
          turns,
          (all) => {
            latest = all;
            frame ||= window.setTimeout(show, 70);
          },
          stop.signal,
          isWork(q) ? "heavy" : "light",
          (n) => (counted = n),
        );
        window.clearTimeout(frame);
        const { words, raw } = splitReply(answer);
        const done: Partial<Turn> = { state: "done", used: { layers: p.layers, ...(counted ? { counted } : {}), wrote: tokensIn(answer), took: performance.now() - began }, answer, bits: asBits(words), odd: [...(cards ? strangeNumbers(words.replace(BOARD_REFS, ""), `${q} ${before.map((t) => t.question).join(" ")} ${cards.map((x) => `${x.title} ${x.body} ${x.info?.proof?.quote ?? ""} ${x.info?.proof?.name ?? ""} ${x.info?.proof?.page ?? ""} ${x.info?.proof?.cell ?? ""}`).join("\n")}`) : numbersToCheck(words, `${q} ${before.map((t) => t.question).join(" ")}`, readings))] };
        if (raw !== null) {
          const offer = readOffer(raw, readings);
          if ("problem" in offer) done.changes = { state: "problem", file: null, rows: [], problem: offer.problem };
          else {
            const r = readings[offer.file]!;
            working.set(turn.id, { offer, reading: r });
            const rows = showOffer(offer, r);
            done.changes = rows.every((x) => x.problem) ? { state: "problem", file: null, rows: [], problem: rows[0]!.problem! } : { state: "open", file: { id: r.file.id, name: r.file.name }, rows };
          }
        }
        put(done);
      } catch (e) {
        window.clearTimeout(frame);
        const kind = e instanceof AiError ? e.kind : "other";
        if (stop.signal.aborted || kind === "stopped") put((t) => ({ state: "stopped", ...(t.changes?.state === "writing" ? { changes: undefined } : {}) }));
        else put((t) => ({ state: "error", error: message(e), errorKind: kind, ...(t.changes?.state === "writing" ? { changes: undefined } : {}) }));
      } finally {
        stoppers.delete(c.id);
        // The buttons watch the conversation, so tell them it's over.
        putChat(c.id, (x) => ({ ...x }));
      }
      return true;
    },
    [chatId, ai, pack],
  );

  /** Check before you send: Crate's own checks first, at once and without AI, then the person's AI if there is one. */
  const check = useCallback(async () => {
    const c = chatId ? chatNow(chatId) : undefined;
    const file = files.current.find((f) => f.id === c?.fileId);
    if (!c || !file || stoppers.has(c.id)) return;
    const label = "Check before I send it";
    const turn: Turn = { id: crypto.randomUUID(), question: "Check this file before I send it: is anything wrong, missing or not matching?", label, files: [{ id: file.id, name: file.name }], state: "reading", answer: "", bits: [], odd: [], cut: [], at: Date.now() };
    putChat(c.id, (x) => ({ ...x, at: turn.at, title: x.turns.length ? x.title : label, turns: [...x.turns, turn].slice(-60) }));
    const stop = new AbortController();
    stoppers.set(c.id, stop);
    const put = (p: Partial<Turn>) => putTurn(c.id, turn.id, p);
    try {
      const r = await read(file.id);
      const blob = await getBytes(files.current.find((f) => f.id === file.id) ?? file);
      stop.signal.throwIfAborted();
      const own = await checkByCrate(r, blob ?? new Blob(), dayKey(new Date()));
      const answer = (list: typeof own) => list.map((f) => `${f.title}: ${f.note}`).join("\n") || "Nothing wrong found.";
      if (!aiReady(ai.settings).ok || (r.kind === "lines" && !r.lines.length)) {
        put({ state: "done", answer: answer(own), check: { state: "alone", list: own } });
        return;
      }
      put({ state: "writing", check: { state: "looking", list: own } });
      try {
        const more = await checkByAi(ai.settings, r, own, stop.signal);
        const all = inOrder([...own, ...more]);
        put({ state: "done", answer: answer(all), check: { state: "done", list: all } });
      } catch (e) {
        put({ state: "done", answer: answer(own), check: stop.signal.aborted ? { state: "alone", list: own } : { state: "failed", list: own, problem: message(e) } });
      }
    } catch (e) {
      if (stop.signal.aborted) put({ state: "stopped" });
      else put({ state: "error", error: message(e), errorKind: "other" });
    } finally {
      stoppers.delete(c.id);
      putChat(c.id, (x) => ({ ...x }));
    }
  }, [chatId, ai.settings, read, getBytes]);

  const stop = useCallback(() => void (chatId && stoppers.get(chatId)?.abort()), [chatId]);

  const accept = useCallback(
    async (turnId: string, picked: ReadonlySet<number>) => {
      const w = working.get(turnId);
      if (!chatId || !w) return;
      const put = (changes: Partial<NonNullable<Turn["changes"]>>) => putTurn(chatId, turnId, (t) => ({ changes: { ...t.changes!, ...changes } }));
      const id = w.reading.file.id;
      put({ state: "saving", problem: undefined });
      try {
        if (!w.offer.copy && liveFor(id)) throw new Error("This file is shared for editing right now. Stop sharing it first, or ask for a copy.");
        await flushFile(id);
        const file = files.current.find((f) => f.id === id);
        const blob = file && (await getBytes(file));
        if (!file || !blob) throw new Error("The file isn't in Crate any more.");
        const old = new Blob([await blob.arrayBuffer()], { type: blob.type });
        const next = await applyOffer(w.offer, picked, w.reading, old);
        if (w.offer.copy) {
          const made = await createFile(`${file.name.replace(/\.[^.]+$/, "")}.xlsx`, file.folderId, next);
          working.set(turnId, w);
          put({ state: "done", made: { id: made.id, name: made.name } });
          return;
        }
        const what = chatNow(chatId)?.turns.find((t) => t.id === turnId);
        await checkpoint(file, old, `Before AI: ${(what?.label ?? what?.question ?? "changes").slice(0, 80)}`, "ai");
        const saved = await saveContent(file, next, file.modifiedAt);
        window.setTimeout(() => reloadFile(id));
        const undo = async () => {
          await flushFile(id);
          const cur = files.current.find((f) => f.id === id);
          if (!cur) throw new Error("The file isn't in Crate any more.");
          if (cur.modifiedAt !== saved.modifiedAt) throw new Error("The file has been edited since. Take the old version from Details, under Versions.");
          await saveContent(cur, old, cur.modifiedAt);
          window.setTimeout(() => reloadFile(id));
          putTurn(chatId, turnId, (t) => ({ changes: { ...t.changes!, state: "undone" } }));
        };
        working.set(turnId, { ...w, undo });
        put({ state: "done", rows: (what?.changes?.rows ?? []).filter((r) => picked.has(r.i)) });
      } catch (e) {
        put({ state: "open", problem: message(e) });
      }
    },
    [chatId, getBytes, saveContent, checkpoint, createFile],
  );

  const undo = useCallback(
    async (turnId: string) => {
      try {
        await working.get(turnId)?.undo?.();
      } catch (e) {
        toast.show({ message: message(e), tone: "danger" });
      }
    },
    [toast],
  );
  const refuse = useCallback((turnId: string) => void (chatId && putTurn(chatId, turnId, (t) => ({ changes: { ...t.changes!, state: "no" } }))), [chatId]);

  return { ask, check, stop, accept, undo, refuse, ai, pack };
}

/** What the next question will be sent with, worked out a moment after anything in it changes. Null until it's known. */
export function useLayers(chat: Chat, pack: ReturnType<typeof useChat>["pack"], settings: AiSettings, on: boolean): Layer[] | null {
  const { snapshot } = useLibrary();
  const [got, setGot] = useState<{ of: string; layers: Layer[] } | null>(null);
  const answered = chat.turns.filter((t) => t.state !== "reading" && t.state !== "writing").length;
  const of = `${filesIn(chat, snapshot.files).map((f) => `${f.id}:${f.modifiedAt}`).join()}|${answered}|${settings.aiProvider}`;
  const latest = useRef({ chat, settings });
  useEffect(() => {
    latest.current = { chat, settings };
  });
  useEffect(() => {
    if (!on) return;
    let off = false;
    const t = window.setTimeout(() => {
      const { chat: c, settings: s } = latest.current;
      void pack(c, c.turns, "", s).then(
        (p) => !off && setGot({ of, layers: p.layers }),
        () => !off && setGot(null),
      );
    }, 500);
    return () => {
      off = true;
      window.clearTimeout(t);
    };
  }, [of, on, pack]);
  return on ? (got?.layers ?? null) : null;
}

export const openFileHref = (f: Pick<FileRecord, "id">) => fileHref(f.id);
