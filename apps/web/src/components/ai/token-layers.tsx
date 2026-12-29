"use client";

import { cx } from "@crate/ui";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { modelName, seconds, short, totalOf, type Layer, type LayerId, type Used } from "@/lib/ai/tokens";
import { useT } from "@/lib/i18n";

const NAMES: Record<LayerId, string> = { files: "Your files", chat: "The chat so far", question: "Your question", rules: "Crate's rules" };
/** One ink in four strengths, so it stays calm in every style; the names say which is which. */
const INK: Record<LayerId, string> = {
  files: "var(--accent)",
  chat: "color-mix(in srgb, var(--accent) 55%, var(--solid-surface))",
  question: "color-mix(in srgb, var(--accent) 32%, var(--solid-surface))",
  rules: "color-mix(in srgb, var(--text) 16%, var(--solid-surface))",
};
const shown = (layers: readonly Layer[]) => layers.filter((l) => l.tokens > 0);

/** The question as one line, each part as long as its share of the tokens. */
export function LayerBar({ layers, className }: { layers: readonly Layer[]; className?: string }) {
  return (
    <span aria-hidden className={cx("flex h-1.5 gap-px overflow-hidden rounded-full", className)}>
      {shown(layers).map((l) => (
        <span key={l.id} className="h-full min-w-[3px]" style={{ flexGrow: l.tokens, flexBasis: 0, background: INK[l.id] }} />
      ))}
    </span>
  );
}

/** The same parts with their names and sizes, one under the other. */
export function LayerRows({ layers }: { layers: readonly Layer[] }) {
  const t = useT();
  return (
    <ul className="space-y-1.5">
      {shown(layers).map((l) => (
        <li key={l.id} className="text-xs">
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: INK[l.id] }} />
            <span className="min-w-0 flex-1 text-ink">{t(NAMES[l.id])}</span>
            <span className="tabular-nums text-ink-2">{l.tokens.toLocaleString()}</span>
          </span>
          {l.parts?.length ? (
            <ul className="mt-1 space-y-0.5 pl-4">
              {l.parts.map((p, i) => (
                <li key={i} className="flex items-baseline gap-2 text-ink-3">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="shrink-0">{p.cut ? t("the parts that fit") : t("all of it")}</span>
                  <span className="ml-auto shrink-0 tabular-nums">{p.tokens.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const row = "flex items-baseline justify-between gap-3 text-xs";

/** Under an answer: what it took, on one line that opens into the layers. */
export function UsedLine({ used }: { used: Used }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { counted, layers } = used;
  const read = counted?.read ?? totalOf(layers);
  const wrote = counted?.wrote ?? used.wrote;
  const about = counted ? "" : "≈ ";
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="group -ml-1.5 flex max-w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left text-xs tabular-nums text-ink-3 outline-none hover:bg-hover hover:text-ink-2 focus-visible:shadow-focus">
        <LayerBar layers={layers} className="w-10 shrink-0" />
        <span className="truncate">
          {about}
          {t("{read} read, {wrote} written", { read: short(read), wrote: short(wrote) })} · {seconds(used.took)}
          {counted?.model ? ` · ${modelName(counted.model)}` : ""}
        </span>
        <ChevronDown size={12} aria-hidden className={cx("shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="mt-1 rounded-lg border border-line-subtle p-3">
          <LayerRows layers={layers} />
          <div className="mt-2.5 space-y-1 border-t border-line-subtle pt-2.5">
            <p className={cx(row, "font-medium text-ink")}>
              {t("Tokens read")}
              <span className="tabular-nums">{about + read.toLocaleString()}</span>
            </p>
            {counted?.remembered ? (
              <p className={cx(row, "text-ink-3")}>
                {t("Remembered from the question before")}
                <span className="tabular-nums">{counted.remembered.toLocaleString()}</span>
              </p>
            ) : null}
            <p className={cx(row, "font-medium text-ink")}>
              {t("Tokens written")}
              <span className="tabular-nums">{about + wrote.toLocaleString()}</span>
            </p>
          </div>
          <p className="mt-2 text-2xs leading-[1.5] text-ink-3">{counted ? t("The totals were counted by the AI service. The parts above are Crate's estimate.") : t("The AI service didn't send a count, so these are Crate's estimates.")}</p>
        </div>
      ) : null}
    </div>
  );
}
