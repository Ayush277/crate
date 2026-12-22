"use client";

import { cx } from "@crate/ui";
import { ArrowRight, Bold, Check, ChevronLeft, Eraser, Grid2x2Plus, Italic, PaintBucket, Redo2, Sigma, Trash2, Undo2, X } from "lucide-react";
import { useState, type RefObject } from "react";
import type { CellStyle } from "@/lib/sheets/styles";
import { PhoneBar, PhoneRow, PhoneTool } from "./phone-bar";

const FILLS = [
  ["Yellow", "#FFF2CC"],
  ["Green", "#D9EAD3"],
  ["Blue", "#C9DAF8"],
  ["Red", "#F4CCCC"],
  ["Orange", "#FCE5CD"],
  ["Purple", "#D9D2E9"],
  ["Grey", "#EFEFEF"],
] as const;
/** What formulas need and phone keyboards hide a few taps away. */
const KEYS = ["=", "(", ")", ":", ",", "+", "-", "*", "/"];

export interface SheetPhoneActions {
  startTyping: () => void;
  change: (v: string) => void;
  /** Saves what's typed and moves on, down or to the right. */
  next: (dir: "down" | "right") => void;
  cancel: () => void;
  blur: () => void;
  undo: (() => void) | null;
  redo: (() => void) | null;
  style: (patch: Partial<CellStyle>) => void;
  sum: () => void;
  clear: () => void;
  addRow: () => void;
  addColumn: () => void;
  deleteRow: () => void;
  deleteColumn: () => void;
}

/** A sheet's bottom bar on a phone: a big box to type into the chosen cell, and the everyday tools. */
export function SheetPhoneBar({ input, address, value, editing, workbook, lines, st, act, onKeyboard }: { input: RefObject<HTMLInputElement | null>; address: string; value: string; editing: boolean; workbook: boolean; /** Rows and columns can be added and deleted. */ lines: boolean; st: CellStyle | undefined; act: SheetPhoneActions; /** The keyboard has come up: brings the chosen cell back into view. */ onKeyboard: () => void }) {
  const [part, setPart] = useState<"main" | "fill" | "lines">("main");
  const insert = (text: string) => {
    const el = input.current;
    const from = el?.selectionStart ?? value.length;
    const to = el?.selectionEnd ?? value.length;
    act.change(value.slice(0, from) + text + value.slice(to));
    requestAnimationFrame(() => el?.setSelectionRange(from + text.length, from + text.length));
  };
  const back = (
    <PhoneTool label="Back to the main tools" onClick={() => setPart("main")}>
      <ChevronLeft size={20} aria-hidden />
    </PhoneTool>
  );
  const pick = (run: () => void) => () => {
    run();
    setPart("main");
  };
  return (
    <PhoneBar label="Sheet tools" onKeyboard={onKeyboard}>
      <div className="flex items-center gap-1.5 px-2 pt-1.5">
        <span className="grid h-10 min-w-11 shrink-0 place-items-center rounded-md bg-sunken px-2 font-mono text-xs font-semibold text-ink-2" aria-hidden>
          {address}
        </span>
        <input
          ref={input}
          aria-label={`Contents of ${address}`}
          value={value}
          enterKeyHint="next"
          autoCapitalize="off"
          autoComplete="off"
          onFocus={act.startTyping}
          onChange={(e) => act.change(e.target.value)}
          onBlur={act.blur}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              act.next("down");
            } else if (e.key === "Escape") {
              e.preventDefault();
              act.cancel();
            }
          }}
          placeholder={workbook ? "Type, or = for a formula" : "Type here"}
          className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-[16px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
        />
        {editing ? (
          <>
            <PhoneTool label="Cancel" onClick={act.cancel}>
              <X size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Save and go right" onClick={() => act.next("right")}>
              <ArrowRight size={19} aria-hidden />
            </PhoneTool>
            <button
              type="button"
              aria-label="Save and go down"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => act.next("down")}
              className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-accent-ink outline-none active:bg-accent-hover focus-visible:shadow-focus"
            >
              <Check size={20} aria-hidden />
            </button>
          </>
        ) : null}
      </div>
      <PhoneRow>
        {editing && workbook ? (
          KEYS.map((k) => (
            <PhoneTool key={k} wide label={`Type ${k}`} onClick={() => insert(k)}>
              <span className="font-mono text-md">{k}</span>
            </PhoneTool>
          ))
        ) : part === "fill" ? (
          <>
            {back}
            {FILLS.map(([name, c]) => (
              <PhoneTool key={c} label={`${name} cell colour`} on={st?.fill === c} onClick={pick(() => act.style({ fill: c }))}>
                <span className={cx("size-7 rounded-full border border-black/15", st?.fill === c && "ring-2 ring-accent")} style={{ background: c }} />
              </PhoneTool>
            ))}
            <PhoneTool wide label="No cell colour" onClick={pick(() => act.style({ fill: undefined }))}>
              None
            </PhoneTool>
          </>
        ) : part === "lines" ? (
          <>
            {back}
            <PhoneTool wide label="Add a row below" onClick={pick(act.addRow)}>
              + Row
            </PhoneTool>
            <PhoneTool wide label="Add a column to the right" onClick={pick(act.addColumn)}>
              + Column
            </PhoneTool>
            <PhoneTool wide label="Delete this row" onClick={pick(act.deleteRow)}>
              <span className="flex items-center gap-1.5 text-danger"><Trash2 size={16} aria-hidden /> Row</span>
            </PhoneTool>
            <PhoneTool wide label="Delete this column" onClick={pick(act.deleteColumn)}>
              <span className="flex items-center gap-1.5 text-danger"><Trash2 size={16} aria-hidden /> Column</span>
            </PhoneTool>
          </>
        ) : (
          <>
            <PhoneTool label="Undo" disabled={!act.undo} onClick={() => act.undo?.()}>
              <Undo2 size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Redo" disabled={!act.redo} onClick={() => act.redo?.()}>
              <Redo2 size={19} aria-hidden />
            </PhoneTool>
            {workbook ? (
              <>
                <PhoneTool label="Sum" onClick={act.sum}>
                  <Sigma size={20} aria-hidden />
                </PhoneTool>
                <PhoneTool label="Bold" on={!!st?.b} onClick={() => act.style({ b: !st?.b })}>
                  <Bold size={19} aria-hidden />
                </PhoneTool>
                <PhoneTool label="Italic" on={!!st?.i} onClick={() => act.style({ i: !st?.i })}>
                  <Italic size={19} aria-hidden />
                </PhoneTool>
                <PhoneTool label="Cell colour" on={!!st?.fill} onClick={() => setPart("fill")}>
                  <PaintBucket size={19} aria-hidden />
                </PhoneTool>
              </>
            ) : null}
            <PhoneTool label="Rows and columns" disabled={!lines} onClick={() => setPart("lines")}>
              <Grid2x2Plus size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Clear" onClick={act.clear}>
              <Eraser size={19} aria-hidden />
            </PhoneTool>
          </>
        )}
      </PhoneRow>
    </PhoneBar>
  );
}
