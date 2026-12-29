"use client";

import { cx, IconButton } from "@crate/ui";
import { ArrowUp, ChevronDown, Square } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import { short, tokensIn, totalOf, type Layer } from "@/lib/ai/tokens";
import { useT } from "@/lib/i18n";
import { LayerBar, LayerRows } from "./token-layers";

export interface ComposerProps {
  input: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string | ((old: string) => string)) => void;
  onSend: () => void;
  onStop: () => void;
  busy: boolean;
  label: string;
  placeholder: string;
  /** What the question goes with, before it's typed; the bar and its number come from this. */
  layers: readonly Layer[] | null;
  /** How much fits in one question, in letters. */
  room?: number;
  /** Chips above the words: chosen text, attached files. */
  chips?: ReactNode;
  /** Buttons before the microphone. */
  tools?: ReactNode;
  /** After it, such as the model. */
  after?: ReactNode;
  /** Runs before Enter sends; true means it was used for something else. */
  onKey?: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  className?: string;
}

/** Where a question is written: the words, what goes with them, and how many tokens that makes. */
export function Composer({ input, value, onChange, onSend, onStop, busy, label, placeholder, layers, room, chips, tools, after, onKey, className }: ComposerProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const now = layers ? layers.map((l) => (l.id === "question" ? { ...l, tokens: tokensIn(value) } : l)) : null;
  const total = now ? totalOf(now) : 0;
  const summary = t("About {n} tokens will be sent", { n: total.toLocaleString() });
  return (
    <form
      className={cx("rounded-2xl border border-line bg-raised transition-colors focus-within:border-line-strong", className)}
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      {open && now ? (
        <div className="border-b border-line-subtle px-3.5 pb-3 pt-3">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h4 className="text-xs font-semibold text-ink">{t("What goes with your question")}</h4>
            <span className="text-xs tabular-nums text-ink-2">≈ {total.toLocaleString()}</span>
          </div>
          <LayerBar layers={now} className="mb-2.5" />
          <LayerRows layers={now} />
          <p className="mt-2.5 text-2xs leading-[1.5] text-ink-3">
            {t("About four letters make one token.")} {room ? t("Up to {n} letters of your files fit in one question with this AI; from longer files it gets the parts that match.", { n: room.toLocaleString() }) : ""}
          </p>
        </div>
      ) : null}
      {chips}
      <textarea
        ref={input}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (onKey?.(e)) return;
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
        rows={1}
        placeholder={placeholder}
        className="block max-h-44 min-h-12 w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-sm leading-[1.55] text-ink outline-none [field-sizing:content] placeholder:text-ink-3 max-lg:text-md"
      />
      <div className="flex items-center gap-0.5 px-2 pb-2">
        {tools}
        <MicButton onText={(s) => dictateInto(input, value, onChange, s)} label={t("Speak instead of typing")} />
        {after}
        <span className="min-w-1 flex-1" />
        {now && total ? (
          <button type="button" aria-expanded={open} aria-label={`${summary}. ${t("What goes with your question")}`} title={summary} onClick={() => setOpen(!open)} className="mr-1 flex h-7 shrink-0 items-center gap-1.5 rounded-sm px-1.5 text-xs tabular-nums text-ink-3 outline-none hover:bg-hover hover:text-ink-2 focus-visible:shadow-focus">
            <LayerBar layers={now} className="w-9" />≈ {short(total)}
            <ChevronDown size={11} aria-hidden className={cx("transition-transform", !open && "rotate-180")} />
          </button>
        ) : null}
        {busy ? (
          <IconButton label={t("Stop")} variant="primary" className="!rounded-full" onClick={onStop}>
            <Square size={11} fill="currentColor" aria-hidden />
          </IconButton>
        ) : (
          <IconButton label={t("Send")} type="submit" variant="primary" className="!rounded-full" disabled={!value.trim()}>
            <ArrowUp size={16} aria-hidden />
          </IconButton>
        )}
      </div>
    </form>
  );
}
