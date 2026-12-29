"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, NameText, Tooltip } from "@crate/ui";
import { CalendarDays, CircleHelp, ExternalLink, FileSearch, IndianRupee, ListTodo, Loader2, PlugZap, Quote, Sigma, Square, TriangleAlert, User, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { chooseAi } from "@/components/ai/use-ai";
import { SpotLight } from "@/components/library/spot-light";
import { FileViewer } from "@/components/viewers/viewer";
import type { namesOn } from "@/lib/ai/board";
import type { CardInfo, CardKind, Proof, Todo } from "@/lib/canvas/model";
import { askSpot, spotLabel, type Spot } from "@/lib/spot";
import type { BoardAi } from "./use-board-ai";

const KIND: Partial<Record<CardKind, ReactNode>> = {
  amount: <IndianRupee size={12} aria-hidden />,
  date: <CalendarDays size={12} aria-hidden />,
  person: <User size={12} aria-hidden />,
  task: <ListTodo size={12} aria-hidden />,
  risk: <TriangleAlert size={12} aria-hidden />,
  question: <CircleHelp size={12} aria-hidden />,
};
export const kindIcon = (k: CardKind) => KIND[k] ?? null;

const short = (name: string) => {
  const bare = name.replace(/\.[a-z0-9]{2,5}$/i, "");
  return bare.length > 20 ? `${bare.slice(0, 18)}…` : bare;
};
export const proofSpot = (p: Proof): Spot => ({ ...(p.page ? { page: p.page } : {}), ...(p.text ? { text: p.text } : {}), ...(p.sheet ? { sheet: p.sheet } : {}), ...(p.cell ? { cell: p.cell } : {}), ...(p.at !== undefined ? { at: p.at } : {}) });

/** The bottom of a card: where its words are in the file, or that nobody could find them. */
export function CardProof({ info, clash, onProof }: { info: CardInfo; clash: boolean; onProof: (p: Proof) => void }) {
  const p = info.proof;
  const chip = "pointer-events-auto inline-flex h-[22px] max-w-full items-center gap-1 rounded-sm px-1.5 text-2xs font-medium outline-none transition-colors focus-visible:shadow-focus";
  const where = p ? spotLabel(proofSpot(p), p.slide ? "slide" : undefined) : "";
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {p ? (
        <Tooltip content={<span className="line-clamp-6 max-w-[320px]">“{p.quote.slice(0, 280)}{p.quote.length > 280 ? "…" : ""}”</span>}>
          <button type="button" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={() => onProof(p)} aria-label={`Show the proof in ${p.name}${where ? `, ${where}` : ""}`} className={cx(chip, "bg-accent/10 text-accent hover:bg-accent/20")}>
            {p.formula ? <Sigma size={11} aria-hidden className="shrink-0" /> : <Quote size={10} aria-hidden className="shrink-0" />}
            <span className="truncate">{[short(p.name), where].filter(Boolean).join(" · ")}</span>
          </button>
        </Tooltip>
      ) : info.map === "heading" || info.map === "note" ? null : (
        <Tooltip content="Crate looked for these words in the file and didn't find them. Check it yourself before you use it.">
          <span tabIndex={0} className={cx(chip, "cursor-help bg-warn/12 text-warn")}>
            No source
          </span>
        </Tooltip>
      )}
      {clash ? (
        <Tooltip content="Another card says something else about this. Follow the red line.">
          <span tabIndex={0} className={cx(chip, "cursor-help bg-danger/10 text-danger")}>
            Doesn&apos;t match
          </span>
        </Tooltip>
      ) : null}
      {info.odd?.length ? (
        <Tooltip content={`Crate couldn't find ${info.odd.join(", ")} in the file.`}>
          <span tabIndex={0} className={cx(chip, "cursor-help bg-warn/12 text-warn")}>
            Check {info.odd[0]}
          </span>
        </Tooltip>
      ) : null}
    </span>
  );
}

/** The file beside the board, open at the exact place a card came from. */
export function ProofPane({ proof, file, className, onOpen, onClose }: { proof: Proof; file: FileRecord | null; /** Where it sits; over the right side of the board unless said. */ className?: string; onOpen: () => void; onClose: () => void }) {
  useEffect(() => {
    if (file) askSpot(file.id, proofSpot(proof));
  }, [file, proof]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const where = spotLabel(proofSpot(proof), proof.slide ? "slide" : undefined);
  return (
    <section
      aria-label={`Proof in ${proof.name}`}
      data-proof
      className={cx("crate-solid crate-proof flex flex-col border-line-subtle bg-raised", className ?? "absolute inset-y-0 right-0 z-20 w-[min(560px,56%)] border-l shadow-2 max-md:inset-x-0 max-md:top-auto max-md:h-[68%] max-md:w-full max-md:rounded-t-xl max-md:border-l-0 max-md:border-t")}
    >
      <header className="flex items-start gap-2 border-b border-line-subtle px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink">
            <NameText name={proof.name} className="min-w-0" />
            {where ? <span className="shrink-0 rounded-xs bg-accent/10 px-1.5 text-xs text-accent">{where}</span> : null}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{proof.formula ? <>Worked out by Crate: <span className="font-mono">{proof.formula}</span></> : <>“{proof.quote}”</>}</p>
        </div>
        {file ? (
          <IconButton label="Open the file" size="sm" onClick={onOpen}>
            <ExternalLink size={14} aria-hidden />
          </IconButton>
        ) : null}
        <IconButton label="Close the proof (Esc)" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </header>
      {file ? (
        <div className="crate-viewer flex min-h-0 flex-1 flex-col overflow-hidden bg-surface" data-glance>
          <SpotLight file={file} within="[data-proof] .crate-viewer" />
          <FileViewer key={file.id} file={file} editing={false} live={false} />
        </div>
      ) : (
        <p className="p-4 text-sm text-ink-2">This file isn&apos;t in Crate any more. The words above are the ones the card was made from.</p>
      )}
    </section>
  );
}

const GROUPS = [
  ["people", "People and companies", <User key="p" size={13} aria-hidden />],
  ["amounts", "Amounts", <IndianRupee key="a" size={13} aria-hidden />],
  ["dates", "Dates", <CalendarDays key="d" size={13} aria-hidden />],
] as const;

/** Every person, amount and date on the board. Pressing one lights up the cards it's on. */
export function NamesPane({ names, clashes, picked, onPick, onClash, onClose }: { names: ReturnType<typeof namesOn>; clashes: { id: string; label: string }[]; picked: string | null; onPick: (key: string | null, ids: string[]) => void; onClash: (id: string) => void; onClose: () => void }) {
  return (
    <aside data-scroll aria-label="People, amounts and dates" onPointerDown={(e) => e.stopPropagation()} className="crate-solid absolute bottom-3 left-3 top-3 z-10 flex w-[250px] max-w-[82%] cursor-default flex-col rounded-xl bg-raised shadow-2">
      <div className="flex items-center gap-1 px-3 pb-1 pt-2">
        <h3 className="flex-1 text-sm font-semibold text-ink">What&apos;s on this board</h3>
        <IconButton label="Close" size="xs" onClick={onClose}>
          <X size={13} aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-2 pb-3">
        {clashes.length ? (
          <section>
            <h4 className="flex items-center gap-1.5 px-1 py-1 text-xs font-medium text-danger">
              <TriangleAlert size={13} aria-hidden /> Doesn&apos;t match
            </h4>
            <ul>
              {clashes.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => onClash(c.id)} className="w-full rounded-sm px-2 py-1 text-left text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
                    {c.label}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {GROUPS.map(([kind, title, icon]) => {
          const list = names.filter((n) => n.kind === kind).slice(0, 60);
          if (!list.length) return null;
          return (
            <section key={kind}>
              <h4 className="flex items-center gap-1.5 px-1 py-1 text-xs font-medium text-ink-2">
                {icon} {title}
              </h4>
              <ul>
                {list.map((n) => {
                  const key = `${kind}:${n.name}`;
                  return (
                    <li key={key}>
                      <button type="button" aria-pressed={picked === key} onClick={() => (picked === key ? onPick(null, []) : onPick(key, n.ids))} className={cx("flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-sm outline-none focus-visible:shadow-focus", picked === key ? "bg-accent/10 text-accent" : "text-ink hover:bg-hover")}>
                        <span className="min-w-0 flex-1 truncate">{n.name}</span>
                        <span className="text-2xs tabular-nums text-ink-3">{n.ids.length}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {names.length || clashes.length ? null : <p className="px-1 text-sm text-ink-3">Make cards from your files, and every person, amount and date on them is listed here.</p>}
      </div>
    </aside>
  );
}

/** What the AI is doing, what's left to read, or how it went. */
/** `free` is the width left beside an open proof. */
export function WorkStrip({ ai, todo, free, onShow }: { ai: BoardAi; todo: readonly Todo[]; free?: number; onShow: (edges: string[]) => void }) {
  const { work, problem, news } = ai;
  const left = todo.length;
  if (!work && !problem && !news && !left) return null;
  return (
    <div role="status" style={free ? { left: free / 2 + 60, maxWidth: free - 170 } : undefined} onPointerDown={(e) => e.stopPropagation()} className="crate-solid absolute bottom-3 left-1/2 z-10 w-max max-w-[min(520px,calc(100%-24px))] -translate-x-1/2 cursor-default overflow-hidden rounded-xl bg-raised shadow-2">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm text-ink">
        {work ? (
          <>
            <Loader2 size={14} aria-hidden className="shrink-0 animate-spin text-accent motion-reduce:animate-none" />
            <span className="min-w-0 flex-1 truncate">{work.what}</span>
            <Button size="sm" icon={<Square size={10} fill="currentColor" aria-hidden />} onClick={ai.stop}>
              Stop
            </Button>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 basis-[180px]">
              {problem ? `${problem.text} ` : news && !left ? news.text : ""}
              {left ? `${left} file${left === 1 ? "" : "s"} still to read${problem ? "; the finished cards are saved" : ""}.` : ""}
            </span>
            {problem?.change ? (
              <Button size="sm" icon={<PlugZap size={13} aria-hidden />} onClick={() => void chooseAi()}>
                Change AI
              </Button>
            ) : null}
            {news?.clashes.length && !left ? (
              <Button size="sm" variant="primary" onClick={() => onShow(news.clashes)}>
                Show
              </Button>
            ) : null}
            {left ? (
              <Button size="sm" variant="primary" icon={<FileSearch size={13} aria-hidden />} onClick={() => void ai.carryOn()}>
                {problem || todo.some((t) => t.part) ? "Continue" : "Make cards"}
              </Button>
            ) : null}
            <IconButton label={left ? "Leave them as they are" : "Close"} size="xs" onClick={() => (left && !problem ? ai.forget() : ai.clear())}>
              <X size={13} aria-hidden />
            </IconButton>
          </>
        )}
      </div>
      {work?.done !== undefined ? (
        <span aria-hidden className="block h-0.5 bg-accent/15">
          <span className="block h-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(4, Math.round(work.done * 100))}%` }} />
        </span>
      ) : null}
    </div>
  );
}
