"use client";

import { cx, Tooltip } from "@crate/ui";
import { Fragment, memo, useMemo, type ReactNode } from "react";
import type { Bit } from "@/lib/ai/assistant";
import { blocksOf, type Inline } from "@/lib/ai/markdown";
import type { Pointer } from "@/lib/ai/reading";
import { spotLabel } from "@/lib/spot";

export interface AnswerProps {
  bits: readonly Bit[];
  odd?: readonly string[];
  /** Names of the attached files, in order. */
  files: readonly { id: string; name: string; slides?: boolean }[];
  onGo: (at: Pointer) => void;
  onSum?: (file: number, formula: string) => void;
  /** A card on the board. */
  onCard?: (id: string) => void;
}

const short = (name: string) => {
  const bare = name.replace(/\.[a-z0-9]{2,5}$/i, "");
  return bare.length > 14 ? `${bare.slice(0, 12)}…` : bare;
};

/** An answer with its proof: every place opens the file right there, and every sum is one Crate did. */
export const Answer = memo(function Answer({ bits, odd = [], files, onGo, onSum, onCard }: AnswerProps) {
  const blocks = useMemo(() => blocksOf(bits), [bits]);
  const strange = useMemo(() => (odd.length ? new RegExp(`(${odd.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`) : null), [odd]);

  const words = (t: string): ReactNode =>
    !strange
      ? t
      : t.split(strange).map((x, i) =>
          i % 2 ? (
            <Tooltip key={i} content="Crate couldn't find this number in the attached files. Check it.">
              <span tabIndex={0} className="cursor-help underline decoration-warn decoration-dotted decoration-2 underline-offset-[3px] outline-none focus-visible:shadow-focus">
                {x}
              </span>
            </Tooltip>
          ) : (
            x
          ),
        );
  const line = (items: readonly Inline[]): ReactNode =>
    items.map((x, i) => {
      if (x.kind === "text") {
        if (x.code)
          return (
            <code key={i} className="rounded-xs bg-sunken px-1 font-mono text-[0.92em]">
              {x.text}
            </code>
          );
        const t = words(x.text);
        return x.b ? (
          <strong key={i} className="font-semibold text-ink">
            {x.i ? <em>{t}</em> : t}
          </strong>
        ) : x.i ? (
          <em key={i}>{t}</em>
        ) : (
          <Fragment key={i}>{t}</Fragment>
        );
      }
      const b = x.bit;
      if (b.kind === "ref") {
        const f = files[b.at.file];
        const where = spotLabel(b.at.spot, f?.slides ? "slide" : undefined);
        return (
          <Tooltip key={i} content={<span className="line-clamp-6 max-w-[320px] whitespace-pre-wrap">{files.length > 1 ? `${f?.name}\n` : ""}{b.at.weak ? "Crate couldn't see this number at the place the AI pointed to. Check it.\n" : ""}“{b.at.words.slice(0, 280)}{b.at.words.length > 280 ? "…" : ""}”</span>}>
            <button type="button" onClick={() => onGo(b.at)} aria-label={`Show this in ${f?.name ?? "the file"}${where ? `, ${where}` : ""}`} className={cx("mx-0.5 inline-flex max-w-full items-center rounded-xs px-1 align-baseline text-[0.8em] font-medium leading-[1.5] outline-none transition-colors focus-visible:shadow-focus", b.at.weak ? "bg-warn/12 text-warn hover:bg-warn/20" : "bg-accent/10 text-accent hover:bg-accent/20")}>
              <span className="truncate">{[files.length > 1 ? short(f?.name ?? "") : "", where || (files.length > 1 ? "" : "Show"), b.at.weak ? "check" : ""].filter(Boolean).join(" · ")}</span>
            </button>
          </Tooltip>
        );
      }
      if (b.kind === "card")
        return (
          <Tooltip key={i} content={<span className="line-clamp-6 max-w-[320px]">{b.words || b.title}</span>}>
            <button type="button" onClick={() => onCard?.(b.id)} aria-label={`Show the card “${b.title}”`} className="mx-0.5 inline-flex max-w-full items-center rounded-xs bg-accent/10 px-1 align-baseline text-[0.8em] font-medium leading-[1.5] text-accent outline-none transition-colors hover:bg-accent/20 focus-visible:shadow-focus">
              <span className="max-w-[150px] truncate">{b.title}</span>
            </button>
          </Tooltip>
        );
      if (b.kind === "sum")
        return (
          <Tooltip key={i} content={<span className="max-w-[320px] break-words">Worked out by Crate from the sheet: <span className="font-mono">{b.formula}</span></span>}>
            <button type="button" onClick={() => onSum?.(b.file, b.formula)} className="mx-0.5 rounded-xs bg-ok/12 px-1 align-baseline font-semibold tabular-nums text-ink outline-none transition-colors hover:bg-ok/20 focus-visible:shadow-focus">
              {b.value}
            </button>
          </Tooltip>
        );
      if (b.kind === "bad")
        return (
          <Tooltip key={i} content={`${b.why}: ${b.text}`}>
            <span tabIndex={0} className="mx-0.5 rounded-xs bg-warn/12 px-1 text-[0.86em] text-warn outline-none focus-visible:shadow-focus">
              couldn&apos;t work this out
            </span>
          </Tooltip>
        );
      return null;
    });

  return (
    <div className="space-y-2.5 text-sm leading-[1.6] text-ink-2 [overflow-wrap:anywhere]">
      {blocks.map((b, i) => {
        if (b.kind === "p")
          return (
            <p key={i} className="whitespace-pre-line text-ink">
              {line(b.items)}
            </p>
          );
        if (b.kind === "h")
          return (
            <h4 key={i} className={cx("font-semibold text-ink", b.level < 3 ? "pt-1 text-md" : "text-sm")}>
              {line(b.items)}
            </h4>
          );
        if (b.kind === "quote")
          return (
            <blockquote key={i} className="whitespace-pre-line border-l-2 border-line-strong pl-3">
              {line(b.items)}
            </blockquote>
          );
        if (b.kind === "rule") return <hr key={i} className="border-line-subtle" />;
        if (b.kind === "code")
          return (
            <pre key={i} className="overflow-x-auto rounded-sm bg-sunken p-2.5 font-mono text-xs text-ink">
              {b.text}
            </pre>
          );
        if (b.kind === "table")
          return (
            <div key={i} className="overflow-x-auto rounded-md border border-line-subtle">
              <table className="w-full border-collapse text-xs [overflow-wrap:break-word] [&_td]:min-w-[72px]">
                <thead>
                  <tr className="bg-sunken">
                    {b.head.map((c, k) => (
                      <th key={k} scope="col" className={cx("px-2.5 py-1.5 font-medium text-ink", b.right[k] ? "text-right" : "text-left")}>
                        {line(c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, y) => (
                    <tr key={y} className="border-t border-line-subtle">
                      {r.map((c, k) => (
                        <td key={k} className={cx("px-2.5 py-1.5 align-top text-ink", b.right[k] && "text-right tabular-nums")}>
                          {line(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        const List = b.ordered ? "ol" : "ul";
        return (
          <List key={i} start={b.ordered ? b.start : undefined} className={cx("space-y-1 pl-5 text-ink marker:text-ink-3", b.ordered ? "list-decimal" : "list-disc")}>
            {b.items.map((it, k) => (
              <li key={k} style={it.depth ? { marginLeft: it.depth * 16, listStyleType: "circle" } : undefined}>
                {line(it.items)}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
});
