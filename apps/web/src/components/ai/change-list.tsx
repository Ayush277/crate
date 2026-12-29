"use client";

import { Button, cx, NameText } from "@crate/ui";
import { ArrowUpRight, Check, Loader2, Undo2 } from "lucide-react";
import { useState } from "react";
import type { OfferRow } from "@/lib/ai/assistant";
import type { Changes } from "@/lib/ai/chats";
import type { Spot } from "@/lib/spot";

const SHOWN = 6;

/** What the AI wants to change, row by row. Nothing is in the file until Accept is pressed. */
export function ChangeList({ changes, onAccept, onRefuse, onUndo, canUndo, onGo, onOpen }: { changes: Changes; onAccept: (picked: ReadonlySet<number>) => void; onRefuse: () => void; onUndo: () => void; canUndo: boolean; onGo: (s: Spot) => void; onOpen: (id: string) => void }) {
  const good = changes.rows.filter((r) => !r.problem);
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const [all, setAll] = useState(false);
  if (changes.state === "writing")
    return (
      <p role="status" className="flex items-center gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2.5 text-sm text-ink-2">
        <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> Writing the changes…
      </p>
    );
  if (changes.state === "problem") return <p className="rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">{changes.problem}</p>;
  const open = changes.state === "open" || changes.state === "saving";
  const picked = new Set(good.filter((r) => !off.has(r.i)).map((r) => r.i));
  const rows = all ? changes.rows : changes.rows.slice(0, SHOWN);
  const n = open ? picked.size : good.length;
  const words = `${n} ${n === 1 ? "change" : "changes"}`;
  return (
    <section aria-label="Changes" className={cx("overflow-hidden rounded-lg border bg-raised text-sm", open ? "border-accent/50 shadow-1" : "border-line-subtle")}>
      <header className="flex items-center gap-2 border-b border-line-subtle px-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-ink">{{ open: `${words} to look over`, saving: "Saving…", done: changes.made ? "Made a new Excel file" : `${words} in the file`, undone: "Undone", no: "Not used", gone: "These weren't accepted" }[changes.state as "open"]}</span>
          {changes.file ? <NameText name={changes.made?.name ?? changes.file.name} className="text-xs text-ink-3" /> : null}
        </span>
        {changes.state === "done" && changes.made ? (
          <Button size="sm" variant="primary" icon={<ArrowUpRight size={14} aria-hidden />} onClick={() => onOpen(changes.made!.id)}>
            Open it
          </Button>
        ) : changes.state === "done" && canUndo ? (
          <Button size="sm" icon={<Undo2 size={14} aria-hidden />} onClick={onUndo}>
            Undo
          </Button>
        ) : null}
      </header>
      {changes.state === "gone" || changes.state === "no" ? null : (
        <ul className="divide-y divide-line-subtle">
          {rows.map((r) => (
            <Row key={r.i} row={r} open={open} on={!off.has(r.i)} onToggle={() => setOff((o) => (o.has(r.i) ? new Set([...o].filter((x) => x !== r.i)) : new Set([...o, r.i])))} onGo={onGo} />
          ))}
        </ul>
      )}
      {changes.rows.length > SHOWN && changes.state !== "gone" && changes.state !== "no" ? (
        <button type="button" onClick={() => setAll(!all)} className="w-full border-t border-line-subtle px-3 py-1.5 text-left text-xs font-medium text-accent outline-none hover:bg-hover focus-visible:shadow-focus">
          {all ? "Show fewer" : `Show all ${changes.rows.length}`}
        </button>
      ) : null}
      {changes.problem ? (
        <p role="alert" className="border-t border-line-subtle px-3 py-2 text-xs text-warn">
          {changes.problem}
        </p>
      ) : null}
      {open ? (
        <footer className="flex items-center gap-2 border-t border-line-subtle bg-sunken/50 px-3 py-2">
          <Button variant="primary" size="sm" disabled={!picked.size || changes.state === "saving"} icon={changes.state === "saving" ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Check size={14} aria-hidden />} onClick={() => onAccept(picked)}>
            {off.size ? `Accept ${picked.size}` : "Accept"}
          </Button>
          <Button variant="ghost" size="sm" disabled={changes.state === "saving"} onClick={onRefuse}>
            Not now
          </Button>
          <span className="ml-auto text-right text-2xs text-ink-3">The old version is kept</span>
        </footer>
      ) : null}
    </section>
  );
}

function Row({ row: r, open, on, onToggle, onGo }: { row: OfferRow; open: boolean; on: boolean; onToggle: () => void; onGo: (s: Spot) => void }) {
  if (r.problem) return <li className="px-3 py-2 text-xs text-ink-3">Left out: {r.problem}</li>;
  const label = r.spot ? (
    <button type="button" onClick={() => onGo(r.spot!)} className="rounded-xs text-left text-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
      {r.label}
    </button>
  ) : (
    <span className="text-xs font-medium text-ink">{r.label}</span>
  );
  return (
    <li className={cx("flex items-start gap-2.5 px-3 py-2", open && !on && "opacity-50")}>
      {open ? <input type="checkbox" aria-label={`Use this change: ${r.label}`} checked={on} onChange={onToggle} className="mt-0.5" /> : null}
      <div className="min-w-0 flex-1">
        {label}
        {r.diff ? (
          <p className="mt-0.5 line-clamp-[12] whitespace-pre-wrap text-sm text-ink [overflow-wrap:anywhere]">
            {r.diff.map((d, i) =>
              d.kind === "same" ? (
                <span key={i}>{d.text}</span>
              ) : d.kind === "in" ? (
                <ins key={i} className="rounded-xs bg-ok/15 text-ink no-underline">
                  {d.text}
                </ins>
              ) : (
                <del key={i} className="rounded-xs bg-danger/10 text-ink-3 decoration-danger/60">
                  {d.text}
                </del>
              ),
            )}
          </p>
        ) : (
          <div className="mt-0.5 space-y-0.5 whitespace-pre-wrap text-xs [overflow-wrap:anywhere]">
            {r.before ? <p className="line-clamp-[10] text-ink-3 line-through decoration-danger/60">{r.before}</p> : null}
            {r.after ? <p className="line-clamp-[14] text-ink">{r.after}</p> : null}
          </div>
        )}
      </div>
    </li>
  );
}
