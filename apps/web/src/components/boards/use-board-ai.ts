"use client";

import type { FileRecord } from "@crate/file-core";
import { splitName } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { AiError, chat, roomFor, type AiSettings } from "@/lib/ai/ai";
import { addCards, boardRows, boardText, CARD_W, cardsFrom, cardsOn, deckFrom, linkCards, linkEdges, mapBoard, mapFrom, partRoom, partsOf, placeFile, placeMap, REPORT_SYSTEM, sameAmounts, sourceLine, tidy, withSources } from "@/lib/ai/board";
import { strangeNumbers } from "@/lib/ai/reading";
import type { CanvasDoc } from "@/lib/canvas/model";
import { fileHref } from "@/lib/places";

/** What the AI is doing to the board, for the strip at the bottom. */
export interface BoardWork {
  what: string;
  /** 0 to 1, when it's known. */
  done?: number;
}
export interface BoardProblem {
  text: string;
  /** The AI's own limit, or no AI: offer another one. */
  change: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
export type Work = "docx" | "pptx" | "xlsx";

/** Everything AI does on a board. Finished cards go onto the board as they come, and what's left is kept in the file, so stopping loses nothing. */
export function useBoardAi({ file, now, change, pathOf }: { file: FileRecord; now: () => CanvasDoc; change: (f: (d: CanvasDoc) => CanvasDoc) => Promise<CanvasDoc>; pathOf: (f: FileRecord) => string }) {
  const { createFile, snapshot } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const ai = useAi();
  const read = useReadings();
  const toast = useToast();
  const [work, setWork] = useState<BoardWork | null>(null);
  const [problem, setProblem] = useState<BoardProblem | null>(null);
  const [news, setNews] = useState<{ text: string; clashes: string[]; see?: string[] } | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const failure = useRef<unknown>(null);
  const files = useRef(snapshot.files);
  useEffect(() => {
    files.current = snapshot.files;
  });
  useEffect(() => () => ctl.current?.abort(), []);
  const nameOf = (id: string) => files.current.find((f) => f.id === id)?.name ?? "a file";

  /** Runs one job at a time, with the person's AI, and says plainly what went wrong. */
  const job = useCallback(
    async (what: string, go: (s: AiSettings, signal: AbortSignal) => Promise<void>) => {
      if (ctl.current || !requireAccount("ask")) return false;
      const settings = await ai.start();
      if (!settings || ctl.current) return false;
      const stop = new AbortController();
      ctl.current = stop;
      setProblem(null);
      setNews(null);
      setWork({ what });
      try {
        await go(settings, stop.signal);
        return true;
      } catch (e) {
        if (!stop.signal.aborted || stop.signal.reason === "failed") {
          const err = stop.signal.reason === "failed" ? failure.current : e;
          setProblem({ text: message(err), change: err instanceof AiError && (err.kind === "limit" || err.kind === "setup") });
        }
        return false;
      } finally {
        ctl.current = null;
        setWork(null);
      }
    },
    [ai, requireAccount],
  );

  /** Joins cards that are about the same thing, and marks the ones that don't agree. */
  const join = useCallback(
    async (s: AiSettings, signal: AbortSignal) => {
      setWork({ what: "Comparing the cards…" });
      const cards = cardsOn(now());
      const had = now().edges;
      const pair = (a: string, b: string) => [a, b].sort().join();
      const seen = new Set(had.map((e) => pair(e.fromNode, e.toNode)));
      const found = (await linkCards(s, cards, signal)).filter((l) => !seen.has(pair(l.fromNode, l.toNode)));
      const same = sameAmounts(cards, [...had, ...found]);
      const edges = linkEdges([...found, ...same]);
      if (edges.length) await change((d) => ({ ...d, edges: [...d.edges, ...edges] }));
      return now().edges.filter((e) => e.found === "clash");
    },
    [change, now],
  );

  /** Reads what's left on the board's list, a few files at a time. */
  const carryOn = useCallback(
    () =>
      job("Reading…", async (s, signal) => {
        const all = Math.max(1, now().todo?.length ?? 1);
        const before = cardsOn(now()).length;
        const busy = new Set<string>();
        const odd: string[] = [];
        let over = 0;
        let maps = 0;
        const drop = (id: string) => change((d) => ({ ...d, todo: (d.todo ?? []).filter((t) => t.id !== id) }));
        const lane = async () => {
          for (;;) {
            signal.throwIfAborted();
            const t = (now().todo ?? []).find((x) => !busy.has(x.id));
            if (!t) return;
            busy.add(t.id);
            const name = nameOf(t.id);
            setWork({ what: `Reading ${name}…`, done: over / all });
            const r = await read(t.id).catch((e: unknown) => {
              odd.push(message(e));
              return null;
            });
            signal.throwIfAborted();
            if (!r || (r.kind === "lines" && !r.lines.length && !r.picture)) {
              if (r) odd.push(`Crate found no words in “${name}”.`);
              await drop(t.id);
            } else if (t.map) {
              setWork({ what: `Making a mind map of ${name}…`, done: over / all });
              const root = await mapFrom(s, r, signal);
              await change((d) => ({ ...placeMap(d, root).doc, todo: (d.todo ?? []).filter((x) => x.id !== t.id) }));
              maps++;
            } else {
              const parts = partsOf(r, partRoom(s));
              for (let i = t.part; i < parts.length; i++) {
                setWork({ what: parts.length > 1 ? `Reading ${name}, part ${i + 1} of ${parts.length}…` : `Making cards from ${name}…`, done: (over + i / parts.length) / all });
                const made = await cardsFrom(s, r, parts[i]!, signal);
                signal.throwIfAborted();
                await change((d) => {
                  const old = cardsOn(d).filter((c) => c.info?.proof?.id === t.id);
                  const fresh = made.filter((c) => !old.some((o) => o.title.toLowerCase() === c.title.toLowerCase() && o.info?.proof?.quote === c.info.proof?.quote));
                  const todo = (d.todo ?? []).flatMap((x) => (x.id !== t.id ? [x] : i + 1 < parts.length ? [{ ...x, part: i + 1, of: parts.length }] : []));
                  return { ...addCards(d, t.id, fresh, CARD_W), todo };
                });
              }
            }
            over++;
            busy.delete(t.id);
          }
        };
        const guarded = () =>
          lane().catch((e: unknown) => {
            if (!signal.aborted) {
              failure.current = e;
              ctl.current?.abort("failed");
            }
            throw e;
          });
        // Ollama answers one at a time on this computer; online AIs can take a few files together.
        await Promise.all(Array.from({ length: s.aiProvider === "ollama" ? 1 : 3 }, guarded));
        const cards = cardsOn(now());
        const made = cards.length - before;
        const clashes = made && !maps ? await join(s, signal) : [];
        // A board that's all new is laid out so joined cards face each other. Later ones stay as the person has them.
        if (made && !before && now().edges.some((e) => e.found)) await change(tidy);
        if (made || odd.length)
          setNews({
            text: [made ? (maps && maps === all ? "The mind map is on the board." : `${made} new card${made === 1 ? "" : "s"}.`) : "", clashes.length ? `${clashes.length} thing${clashes.length === 1 ? " doesn't" : "s don't"} match.` : "", ...odd].filter(Boolean).join(" "),
            clashes: clashes.map((e) => e.id),
          });
      }),
    [job, now, change, read, join],
  );

  /** Puts files on the board, each in a frame, and starts reading them. */
  const makeCards = useCallback(
    async (list: readonly FileRecord[], start = true) => {
      const have = new Set(cardsOn(now()).flatMap((c) => (c.info?.proof ? [c.info.proof.id] : [])));
      const fresh = list.filter((f) => !have.has(f.id) && f.id !== file.id);
      if (!fresh.length) {
        toast.show({ message: list.length === 1 ? "That file's cards are on the board already." : "Those files' cards are on the board already." });
        return;
      }
      await change((d) => {
        let next = d;
        for (const f of fresh) next = placeFile(next, { id: f.id, name: f.name, path: pathOf(f) });
        const listed = new Set((d.todo ?? []).map((t) => t.id));
        return { ...next, todo: [...(d.todo ?? []), ...fresh.filter((f) => !listed.has(f.id)).map((f) => ({ id: f.id, part: 0 }))] };
      });
      if (start) await carryOn();
    },
    [change, now, carryOn, pathOf, toast, file.id],
  );
  const makeMap = useCallback(
    async (f: FileRecord) => {
      await change((d) => ({ ...d, todo: [...(d.todo ?? []).filter((t) => t.id !== f.id), { id: f.id, part: 0, map: true }] }));
      await carryOn();
    },
    [change, carryOn],
  );
  const mapAll = useCallback(
    () =>
      job("Sorting the cards into a mind map…", async (s, signal) => {
        const root = await mapBoard(s, cardsOn(now()), signal);
        let ids: string[] = [];
        await change((d) => {
          const placed = placeMap(d, root);
          ids = placed.nodes.map((n) => n.id);
          return placed.doc;
        });
        setNews({ text: "The mind map is beside your cards.", clashes: [], see: ids });
      }),
    [job, now, change],
  );
  const compare = useCallback(
    () =>
      job("Comparing the cards…", async (s, signal) => {
        const clashes = await join(s, signal);
        setNews({ text: clashes.length ? `${clashes.length} thing${clashes.length === 1 ? " doesn't" : "s don't"} match.` : "Nothing contradicts anything else.", clashes: clashes.map((e) => e.id) });
      }),
    [job, join],
  );

  /** The board as a real file: a report, slides, or a list. */
  const turnInto = useCallback(
    async (as: Work) => {
      const base = splitName(file.name).base;
      const cards = cardsOn(now());
      const keep = async (name: string, blob: Blob) => {
        const made = await createFile(name, file.folderId, blob);
        toast.show({ message: `Made “${made.name}”.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
      };
      if (as === "xlsx") {
        if (!requireAccount("create")) return;
        const [{ writeBook, mimeFor }, { makeBook, makeSheet }] = await Promise.all([import("@/lib/sheets/book"), import("@/lib/sheets/make")]);
        const [head, ...rows] = boardRows(cards, now());
        await keep(`${base}.xlsx`, new Blob([writeBook(makeBook(makeSheet("Cards", head as string[], rows)), null)], { type: mimeFor.xlsx }));
        return;
      }
      await job(as === "docx" ? "Writing the report…" : "Making the slides…", async (s, signal) => {
        const raw = as === "docx" ? await chat(s, REPORT_SYSTEM, [{ role: "user", content: "Write the report.", files: `${boardText(cards, "", roomFor(s)).text}\n\n` }], (t) => setWork({ what: `Writing the report… ${t.split(/\s+/).length} words` }), signal, "heavy") : await deckFrom(s, cards, signal);
        const { md, used } = withSources(raw, cards);
        const strange = [...strangeNumbers(raw.replace(/\[c\d[^\]]*\]/g, ""), cards.map((c) => `${c.title} ${c.body} ${c.info?.proof?.quote ?? ""}`).join("\n"))];
        const check = strange.length ? `Crate couldn't find ${strange.length === 1 ? "this number" : "these numbers"} on any card, so check ${strange.length === 1 ? "it" : "them"}: ${strange.join(", ")}.` : "";
        const lines = used.map((c, i) => `${i + 1}. ${sourceLine(c)}`);
        const full =
          as === "docx"
            ? `${md}\n\n## Where this comes from\n\n${check ? `${check}\n\n` : ""}${lines.join("\n")}\n`
            : [md, ...Array.from({ length: Math.ceil(lines.length / 5) }, (_, i) => `# Where this comes from\n\n${i === 0 && check ? `${check}\n\n` : ""}${lines.slice(i * 5, i * 5 + 5).map((l) => l.replace(/^(\d+)\. (.*)$/, (_m, n: string, t: string) => `**${n}.** ${t.slice(0, 170)}${t.length > 170 ? "…" : ""}`)).join("\n\n")}`)].join("\n\n");
        const { convert } = await import("@/lib/convert/convert");
        const made = await convert({ name: `${base}.md`, formatId: "md" }, new Blob([full], { type: "text/markdown" }), as);
        await keep(`${base} ${as === "docx" ? "report.docx" : "slides.pptx"}`, made.outputs[0]!.blob);
      });
    },
    [file.name, file.folderId, now, createFile, toast, navigate, job, requireAccount],
  );

  return {
    ready: ai.ready,
    work,
    problem,
    news,
    stop: () => ctl.current?.abort("stopped"),
    clear: () => {
      setProblem(null);
      setNews(null);
    },
    tidy: () => void change(tidy),
    /** Leaves the files on the board without reading the rest of them. */
    forget: () => void change((d) => ({ ...d, todo: [] })),
    makeCards,
    makeMap,
    mapAll,
    compare,
    carryOn,
    turnInto,
  };
}
export type BoardAi = ReturnType<typeof useBoardAi>;
