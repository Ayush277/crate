"use client";

import { Button, cx, Dialog, inputClass, useToast } from "@crate/ui";
import { Paperclip } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { plain, sum, toPaise, type Entry } from "@/lib/tools/money";
import { PlacePicker } from "./place-picker";
import { entryOf, type Money } from "./use-money";

const dayTitle = (d: string, today: string) => (d === today ? "Today" : new Date(`${d}T00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long" }));

/** Every entry, day by day, newest first. Pressing one opens it to change. */
export function Entries({ list, today, money }: { list: Entry[]; today: string; money: Money }) {
  const [open, setOpen] = useState<Entry | null>(null);
  const [most, setMost] = useState(60);
  const { snapshot } = useLibrary();
  const files = new Set(snapshot.files.filter((f) => f.trashedAt === null).map((f) => f.id));
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);
  const days: [string, Entry[]][] = [];
  for (const e of sorted.slice(0, most)) {
    if (days.at(-1)?.[0] === e.date) days.at(-1)![1].push(e);
    else days.push([e.date, [e]]);
  }
  return (
    <>
      {days.map(([day, some]) => (
        <section key={day} aria-label={dayTitle(day, today)}>
          <h4 className="flex justify-between px-1 pb-1 pt-3 text-xs font-medium text-ink-3">
            <span>{dayTitle(day, today)}</span>
            <span className="tabular-nums">{money.show(sum(some, "Spent"))}</span>
          </h4>
          <ul className="overflow-hidden rounded-lg bg-surface shadow-1">
            {some.map((e) => (
              <li key={e.row} className="flex items-center border-b border-line-subtle last:border-0">
                <button type="button" onClick={() => setOpen(e)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-sm outline-none hover:bg-hover focus-visible:shadow-focus">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{e.shop || e.note || e.sub || e.category}</span>
                    <span className="block truncate text-xs text-ink-3">{[e.category, e.sub, e.shop && e.note].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={cx("tabular-nums", e.type === "Received" && "text-ok")}>
                    {e.type === "Received" ? "+" : ""}
                    {money.show(e.amount)}
                  </span>
                </button>
                {files.has(e.bill) ? (
                  <Link href={fileHref(e.bill)} aria-label="Open the bill" title="Open the bill" className="mr-2 grid size-8 place-items-center rounded-sm text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                    <Paperclip size={14} aria-hidden />
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {sorted.length > most ? (
        <Button className="mt-3" onClick={() => setMost(most + 200)}>
          Show more ({sorted.length - most})
        </Button>
      ) : null}
      {open ? <EntryDialog key={open.row} entry={open} money={money} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function EntryDialog({ entry, money, onClose }: { entry: Entry; money: Money; onClose: () => void }) {
  const toast = useToast();
  const [e, setE] = useState(entry);
  const [amount, setAmount] = useState(plain(entry.amount));
  const paise = toPaise(amount);
  const set = (patch: Partial<Entry>) => setE({ ...e, ...patch });
  const failed = (err: unknown) => toast.show({ message: describeError(err), tone: "danger" });
  const save = async () => {
    try {
      await money.edit(entry, { date: e.date, type: e.type, category: e.category, sub: e.sub, shop: e.shop.trim(), note: e.note.trim(), amount: paise! });
      if (e.category !== entry.category || e.sub !== entry.sub) await money.teach(e, e.category, e.sub);
      onClose();
    } catch (err) {
      failed(err);
    }
  };
  const remove = async () => {
    try {
      await money.remove(entry);
      onClose();
      toast.show({ message: `Removed ${money.show(entry.amount)}.`, action: { label: "Undo", onClick: () => void money.add(entryOf(entry, entry.source, entry.bill)).catch(failed) } });
    } catch (err) {
      failed(err);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Change this entry"
      {...(entry.source ? { description: `Added from: ${entry.source.toLowerCase()}.` } : {})}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}>
            Remove
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={paise === null || !e.date} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-medium text-ink-2">
          Amount
          <input data-autofocus inputMode="decimal" value={amount} aria-invalid={paise === null || undefined} onChange={(x) => setAmount(x.target.value)} className={cx(inputClass, "mt-1 h-11 text-lg font-semibold tabular-nums")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Date
          <input type="date" value={e.date} onChange={(x) => set({ date: x.target.value })} className={cx(inputClass, "mt-1 h-11")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Type
          <select value={e.type} onChange={(x) => set(x.target.value === "Received" ? { type: "Received", category: "Other", sub: "" } : { type: "Spent", category: "Other", sub: "" })} className={cx(inputClass, "mt-1")}>
            <option>Spent</option>
            <option>Received</option>
          </select>
        </label>
        <div className="text-xs font-medium text-ink-2">
          Category
          <PlacePicker type={e.type} category={e.category} sub={e.sub} onChange={(category, sub) => set({ category, sub })} className="mt-1" />
        </div>
        <label className="text-xs font-medium text-ink-2">
          Shop or person
          <input value={e.shop} onChange={(x) => set({ shop: x.target.value })} className={cx(inputClass, "mt-1")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Note
          <input value={e.note} onChange={(x) => set({ note: x.target.value })} className={cx(inputClass, "mt-1")} />
        </label>
      </div>
    </Dialog>
  );
}
