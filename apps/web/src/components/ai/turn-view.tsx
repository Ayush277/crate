"use client";

import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from "@crate/ui";
import { Check, ChevronDown, ClipboardCopy, FileSpreadsheet, FileText, FileType2, Loader2, PlugZap, RotateCcw, StickyNote, Waypoints } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { provedIn } from "@/lib/ai/answer-board";
import type { Turn } from "@/lib/ai/chats";
import { tableIn } from "@/lib/ai/markdown";
import type { Pointer } from "@/lib/ai/reading";
import { seconds, short, tokensIn, totalOf } from "@/lib/ai/tokens";
import { useT } from "@/lib/i18n";
import { spotLabel, type Spot } from "@/lib/spot";
import { Answer } from "./answer";
import { ChangeList } from "./change-list";
import { CheckList } from "./check-list";
import { UsedLine } from "./token-layers";

export type SaveAs = "docx" | "md" | "xlsx";
const slides = (name: string) => /\.(pptx?|odp)$/i.test(name);

/** What the person asked. */
export function Asked({ children }: { children: string }) {
  return <p className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-sunken px-3.5 py-2 text-sm leading-[1.5] text-ink [overflow-wrap:anywhere]">{children}</p>;
}

/** Where the work is: reading, thinking, then writing, each with its own number. */
export function Steps({ turn }: { turn: Pick<Turn, "state" | "files" | "answer" | "used" | "at"> }) {
  const t = useT();
  const [now, setNow] = useState(turn.at);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  const reading = turn.state === "reading";
  const writing = !reading && turn.answer.length > 0;
  const what = turn.files.length === 1 ? turn.files[0]!.name : t("{n} files", { n: turn.files.length });
  const steps = [
    { label: reading ? t("Reading {what}", { what }) : t("Read {what}", { what }), note: turn.used ? t("{n} tokens", { n: short(totalOf(turn.used.layers)) }) : "", on: true },
    { label: writing ? t("Thought about it") : t("Thinking"), note: !reading && !writing ? seconds(Math.max(0, now - turn.at)) : "", on: !reading },
    { label: t("Writing"), note: writing ? t("{n} tokens", { n: short(tokensIn(turn.answer)) }) : "", on: writing },
  ].filter((s) => s.on);
  return (
    <ol role="status" className="space-y-1.5">
      {steps.map((s, i) => {
        const doing = i === steps.length - 1;
        return (
          <li key={i} className={cx("flex items-center gap-2 text-xs", doing ? "text-ink-2" : "text-ink-3")}>
            {doing ? <Loader2 size={13} aria-hidden className="shrink-0 animate-spin motion-reduce:animate-none" /> : <Check size={13} aria-hidden className="shrink-0 text-ok" />}
            <span className="min-w-0 truncate">{s.label}</span>
            {s.note ? <span className="ml-auto shrink-0 tabular-nums text-ink-3">{s.note}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

const PROOFS = 3;
/** The places in the files that back the answer, in one list to go through. */
function Proof({ turn, onGo }: { turn: Turn; onGo: (at: Pointer) => void }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const places = useMemo(() => provedIn(turn.bits), [turn.bits]);
  if (!places.length) return null;
  return (
    <section aria-label={t("Where it says so")} className="overflow-hidden rounded-lg border border-line-subtle">
      <h4 className="flex items-center justify-between px-3 pb-1 pt-2.5 text-xs font-semibold text-ink">
        {t("Where it says so")}
        <span className="font-normal tabular-nums text-ink-3">{places.length === 1 ? t("1 place") : t("{n} places", { n: places.length })}</span>
      </h4>
      <ul className="pb-1">
        {places.slice(0, all ? undefined : PROOFS).map(({ at }, i) => {
          const f = turn.files[at.file];
          const where = [turn.files.length > 1 ? f?.name : "", spotLabel(at.spot, f && slides(f.name) ? "slide" : undefined)].filter(Boolean).join(", ") || f?.name;
          return (
            <li key={i}>
              <button type="button" onClick={() => onGo(at)} className="block w-full px-3 py-1.5 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
                <span className={cx("block truncate text-xs font-medium", at.weak ? "text-warn" : "text-accent")}>
                  {where}
                  {at.weak ? ` · ${t("check this one")}` : ""}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-xs leading-[1.5] text-ink-2">{at.words}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {places.length > PROOFS ? (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="w-full border-t border-line-subtle py-1.5 text-xs font-medium text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
          {all ? t("Show fewer") : t("Show all {n}", { n: places.length })}
        </button>
      ) : null}
    </section>
  );
}

export interface TurnActions {
  busy: boolean;
  board: boolean;
  canUndo: boolean;
  canFix: boolean;
  onGo: (file: string, spot: Spot, words?: string) => void;
  onSum: (file: string, formula: string) => void;
  onCard: (id: string) => void;
  onAccept: (picked: ReadonlySet<number>) => void;
  onRefuse: () => void;
  onUndo: () => void;
  onOpen: (id: string) => void;
  onFix: (list: Parameters<React.ComponentProps<typeof CheckList>["onFix"]>[0]) => void;
  onAgain: () => void;
  onChooseAi: () => void;
  onCopy: () => void;
  onSave: (as: SaveAs) => void;
  /** Beside a board: puts the answer on it. Beside a file: makes a board from the answer. */
  onBoard: () => void;
}

/** One question with its answer: the work as it happens, the words, the proof, then what to do with them. */
export function TurnView({ turn: x, ...a }: { turn: Turn } & TurnActions) {
  const t = useT();
  const going = x.state === "reading" || x.state === "writing";
  const go = (at: Pointer) => x.files[at.file] && a.onGo(x.files[at.file]!.id, at.spot, at.words);
  return (
    <li className="space-y-3">
      <Asked>{x.label ?? x.question}</Asked>
      {going && !x.check ? <Steps turn={x} /> : null}
      {x.bits.length ? <Answer bits={x.bits} odd={x.odd} files={x.files.map((f) => ({ ...f, slides: slides(f.name) }))} onGo={go} onSum={(i, formula) => x.files[i] && a.onSum(x.files[i].id, formula)} onCard={a.onCard} /> : null}
      {x.changes ? <ChangeList changes={x.changes} canUndo={a.canUndo} onAccept={a.onAccept} onRefuse={a.onRefuse} onUndo={a.onUndo} onGo={(s) => x.changes?.file && a.onGo(x.changes.file.id, s)} onOpen={a.onOpen} /> : null}
      {x.check ? <CheckList checked={x.check} slides={slides(x.files[0]?.name ?? "")} busy={a.busy} canFix={a.canFix} onGo={(s, w) => x.files[0] && a.onGo(x.files[0].id, s, w)} onFix={a.onFix} /> : null}
      {x.state === "stopped" ? <p className="text-xs text-ink-3">{t("Stopped.")}</p> : null}
      {x.state === "error" ? (
        <div role="alert" className="space-y-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
          <p>{x.error}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<RotateCcw size={13} aria-hidden />} disabled={a.busy} onClick={a.onAgain}>
              {t("Try again")}
            </Button>
            {x.errorKind === "setup" || x.errorKind === "limit" ? (
              <Button size="sm" icon={<PlugZap size={13} aria-hidden />} onClick={a.onChooseAi}>
                {t("Change AI")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {x.state === "done" && !a.board ? <Proof turn={x} onGo={go} /> : null}
      {x.state === "done" && x.cut.length ? <p className="text-xs text-ink-3">{x.cut.length === 1 ? t("{name} is long, so only the parts that fit the question were read.", { name: x.cut[0]! }) : t("Some files are long, so only the parts that fit the question were read.")}</p> : null}
      {x.state === "done" && x.bits.length ? (
        <div className="space-y-0.5">
          <div className="-ml-1.5 flex items-center gap-0.5">
            <IconButton label={t("Copy the answer")} size="sm" onClick={a.onCopy}>
              <ClipboardCopy size={14} aria-hidden />
            </IconButton>
            <IconButton label={t("Ask again")} size="sm" disabled={a.busy} onClick={a.onAgain}>
              <RotateCcw size={14} aria-hidden />
            </IconButton>
            <Button size="sm" variant="ghost" icon={a.board ? <StickyNote size={13} aria-hidden /> : <Waypoints size={13} aria-hidden />} onClick={a.onBoard}>
              {a.board ? t("Put on the board") : t("Make a board")}
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" variant="ghost">
                  {t("Save as")} <ChevronDown size={12} aria-hidden />
                </Button>
              </MenuTrigger>
              <MenuContent align="start" label={t("Save as")}>
                <MenuItem icon={<FileType2 size={14} aria-hidden />} onSelect={() => a.onSave("docx")}>
                  {t("Word document")}
                </MenuItem>
                {tableIn(x.bits) ? (
                  <MenuItem icon={<FileSpreadsheet size={14} aria-hidden />} onSelect={() => a.onSave("xlsx")}>
                    {t("Excel sheet")}
                  </MenuItem>
                ) : null}
                <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => a.onSave("md")}>
                  {t("Note")}
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
          {x.used ? <UsedLine used={x.used} /> : null}
        </div>
      ) : null}
    </li>
  );
}
