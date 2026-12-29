"use client";

import { Button, cx, Dialog, inputClass, useToast } from "@crate/ui";
import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { Said } from "@/lib/money/say";
import { alreadyIn } from "@/lib/money/statement";
import { describeError } from "@/lib/library/import";
import { PlacePicker } from "./place-picker";
import { entryOf, type Money } from "./use-money";

const day = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "2-digit" });

/** What a statement or messages said, before any of it is saved. Payments that are in the diary already start unticked. */
export function ReviewDialog({ found, unsure = 0, source, bill = "", money, onClose, onDone }: { found: Said[]; unsure?: number; source: string; bill?: string; money: Money; onClose: () => void; onDone: (month: string) => void }) {
  const toast = useToast();
  const [had] = useState(() => alreadyIn(found, money.entries));
  const [on, setOn] = useState(() => had.map((h) => !h));
  const [list, setList] = useState(found);
  const [busy, setBusy] = useState(false);
  const chosen = useMemo(() => list.filter((_, i) => on[i]), [list, on]);
  const doubles = had.filter(Boolean).length;
  const total = (type: Said["type"]) => money.show(chosen.reduce((n, e) => n + (e.type === type ? e.amount : 0), 0));
  const change = (i: number, patch: Partial<Said>) => setList((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    setBusy(true);
    const rows = chosen.map((s) => entryOf(s, source, bill));
    try {
      await money.add(...rows);
      const moved = list.filter((s, i) => on[i] && s.shop && (s.category !== found[i]!.category || s.sub !== found[i]!.sub));
      for (const s of moved) await money.teach(s, s.category, s.sub);
      toast.show({ message: `Added ${rows.length} ${rows.length === 1 ? "entry" : "entries"}.`, action: { label: "Undo", onClick: () => void money.takeBack(rows).catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" })) } });
      onDone(rows.map((r) => r.date).sort().at(-1)!.slice(0, 7));
    } catch (e) {
      toast.show({ message: `Nothing was saved. ${describeError(e)}`, tone: "danger" });
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      width={760}
      tall
      title={`${found.length} ${found.length === 1 ? "payment" : "payments"} found`}
      description={doubles ? `${doubles} ${doubles === 1 ? "is" : "are"} in Money already, so ${doubles === 1 ? "it's" : "they're"} not ticked.` : "Nothing is saved until you press Add."}
      footer={
        <>
          <p className="mr-auto self-center text-xs text-ink-2 tabular-nums">
            Out {total("Spent")} · in {total("Received")}
          </p>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!chosen.length || busy} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : undefined} onClick={() => void save()}>
            Add {chosen.length}
          </Button>
        </>
      }
    >
      {unsure ? <p className="mb-3 rounded-md bg-sunken p-3 text-xs text-ink-2">{unsure === 1 ? "One row didn't" : `${unsure} rows didn't`} say whether the money went out or came in. Crate put {unsure === 1 ? "it" : "them"} as spent: check before adding.</p> : null}
      <label className="mb-1 flex items-center gap-2 text-xs text-ink-2">
        <input type="checkbox" checked={on.every(Boolean)} onChange={(e) => setOn(on.map(() => e.target.checked))} className="size-4 accent-[var(--accent)]" />
        Everything
      </label>
      <ul className="divide-y divide-line-subtle">
        {list.map((s, i) => (
          <li key={i} className={cx("grid grid-cols-[20px_64px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 py-2 sm:grid-cols-[20px_72px_minmax(0,1fr)_96px_190px_96px]", !on[i] && "opacity-55")}>
            <input type="checkbox" aria-label={`Add ${s.shop || s.note || s.category}`} checked={on[i]} onChange={(e) => setOn((o) => o.map((x, j) => (j === i ? e.target.checked : x)))} className="size-4 accent-[var(--accent)]" />
            <span className="text-xs text-ink-3">{day(s.date)}</span>
            <span className="min-w-0 truncate" title={"line" in s ? String(s.line) : undefined}>
              {s.shop || s.note || "Payment"}
              {had[i] ? <span className="ml-1.5 text-xs text-ink-3">already in</span> : null}
            </span>
            <select aria-label="Type" value={s.type} onChange={(e) => change(i, e.target.value === "Received" ? { type: "Received", category: "Other", sub: "" } : { type: "Spent" })} className={cx(inputClass, "max-sm:col-start-3")}>
              <option>Spent</option>
              <option>Received</option>
            </select>
            <PlacePicker type={s.type} category={s.category} sub={s.sub} onChange={(category, sub) => change(i, { category, sub })} className="max-sm:col-span-2 max-sm:col-start-3" />
            <span className={cx("text-right tabular-nums max-sm:col-start-4 max-sm:row-start-1", s.type === "Received" && "text-ok")}>
              {s.type === "Received" ? "+" : ""}
              {money.show(s.amount)}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
