"use client";

import { Button, cx } from "@crate/ui";
import { CheckCircle2, ChevronRight, CircleAlert, Eye, Info, Loader2, WandSparkles } from "lucide-react";
import { useState } from "react";
import type { Finding } from "@/lib/check/finding";
import { spotLabel, type Spot } from "@/lib/spot";

export interface Checked {
  /** looking: the AI is still reading. alone: no AI was asked. */
  state: "looking" | "done" | "alone" | "failed";
  list: Finding[];
  problem?: string;
}

const LOOK = {
  wrong: { label: "Fix", icon: CircleAlert, tone: "text-danger" },
  look: { label: "Check", icon: Eye, tone: "text-warn" },
  tip: { label: "Good to know", icon: Info, tone: "text-ink-3" },
} as const;

/** What to look at before sending a file. Pressing one goes to it. */
export function CheckList({ checked, slides, busy, canFix, onGo, onFix }: { checked: Checked; slides: boolean; busy: boolean; canFix: boolean; onGo: (s: Spot, words: string) => void; onFix: (list: Finding[]) => void }) {
  const [seen, setSeen] = useState<ReadonlySet<number>>(new Set());
  const { list } = checked;
  const count = (l: Finding["level"]) => list.filter((f) => f.level === l).length;
  const [wrong, look] = [count("wrong"), count("look")];
  const says = checked.state === "looking" && !list.length ? "Reading it through…" : !wrong && !look ? (checked.state === "looking" ? "Nothing so far" : "Nothing wrong found") : [wrong ? `${wrong} to fix` : "", look ? `${look} to check` : ""].filter(Boolean).join(", ");
  return (
    <section aria-label="Check before you send" className="overflow-hidden rounded-xl border border-line bg-raised">
      <header className="flex items-center gap-2 px-3 py-2.5">
        {checked.state === "looking" ? <Loader2 size={15} aria-hidden className="shrink-0 animate-spin text-accent motion-reduce:animate-none" /> : !wrong && !look ? <CheckCircle2 size={15} aria-hidden className="shrink-0 text-ok" /> : <CircleAlert size={15} aria-hidden className={cx("shrink-0", wrong ? "text-danger" : "text-warn")} />}
        <p role="status" className="min-w-0 flex-1 text-sm font-semibold text-ink">
          {says}
        </p>
      </header>
      {list.length ? (
        <ul className="border-t border-line-subtle">
          {list.map((f, i) => {
            const { icon: Icon, tone, label } = LOOK[f.level];
            const where = f.spot ? spotLabel(f.spot, slides ? "slide" : undefined) : "";
            const body = (
              <>
                <Icon size={14} aria-label={label} className={cx("mt-[3px] shrink-0", seen.has(i) ? "text-ink-3" : tone)} />
                <span className="min-w-0 flex-1">
                  <span className={cx("block text-sm font-medium", seen.has(i) ? "text-ink-2" : "text-ink")}>
                    {f.title}
                    {where ? <span className="ml-1.5 whitespace-nowrap rounded-xs bg-accent/10 px-1 text-2xs font-medium text-accent">{where}</span> : null}
                  </span>
                  <span className="mt-0.5 block text-xs leading-[1.5] text-ink-2 [overflow-wrap:anywhere]">{f.note}</span>
                </span>
              </>
            );
            return (
              <li key={i} className="border-b border-line-subtle last:border-b-0">
                {f.spot ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSeen((s) => new Set(s).add(i));
                      onGo(f.spot!, f.title);
                    }}
                    className="group flex w-full gap-2 px-3 py-2 text-left outline-none transition-colors hover:bg-hover focus-visible:shadow-focus"
                  >
                    {body}
                    <ChevronRight size={14} aria-hidden className="mt-[3px] shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                  </button>
                ) : (
                  <div className="flex gap-2 px-3 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {checked.state === "looking" ? null : (
        <footer className="flex flex-wrap items-center gap-2 border-t border-line-subtle px-3 py-2">
          {canFix && list.some((f) => f.spot && f.level !== "tip") ? (
            <Button size="sm" variant="primary" disabled={busy} icon={<WandSparkles size={13} aria-hidden />} onClick={() => onFix(list)}>
              Fix with AI
            </Button>
          ) : null}
          <p className="min-w-0 flex-1 text-2xs text-ink-3">
            {checked.state === "alone" ? "Crate checked sums, dates, blanks and numbers. Connect an AI and it also reads for meaning." : checked.state === "failed" ? `Crate's own checks are done. The AI couldn't finish: ${checked.problem ?? "try again"}` : "Checked by Crate, then read by your AI. Neither catches everything."}
          </p>
        </footer>
      )}
    </section>
  );
}
