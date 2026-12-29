"use client";

import { Button, Dialog, IconButton, inputClass, cx, useToast } from "@crate/ui";
import { Check, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { DayTile } from "@/components/dates/coming-up";
import { inDays } from "@/components/dates/use-file-dates";
import { describeError } from "@/lib/library/import";
import { sortInto } from "@/lib/money/groups";
import { daysTo, nextDue } from "@/lib/money/month";
import { localDay, plain, toPaise } from "@/lib/tools/money";
import { PlacePicker } from "./place-picker";
import { entryOf, type KeptBill, type Money } from "./use-money";

const REPEAT = { once: "Once", monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" } as const;

/** Saves the payment and moves the bill on to its next date. */
export async function payBill(money: Money, bill: KeptBill, amount: number, day: string) {
  const row = entryOf({ date: day, type: "Spent", category: bill.category, sub: bill.sub, shop: bill.name, amount, note: "" }, "Bill");
  await money.add(row);
  const next = nextDue(bill, bill.on);
  await money.setSettings((s) => ({ ...s, bills: next ? s.bills.map((b) => (b.id === bill.id ? { ...b, due: next } : b)) : s.bills.filter((b) => b.id !== bill.id) }));
  return async () => {
    await money.takeBack([row]);
    await money.setSettings((s) => ({ ...s, bills: s.bills.some((b) => b.id === bill.id) ? s.bills.map((b) => (b.id === bill.id ? bill : b)) : [...s.bills, bill] }));
  };
}

export function DueBills({ money, onPaid }: { money: Money; onPaid: (day: string) => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<KeptBill | "new" | null>(null);
  const [paying, setPaying] = useState<{ bill: KeptBill; amount: string } | null>(null);
  const today = localDay();
  const bills = [...money.settings.bills].sort((a, b) => a.due.localeCompare(b.due));

  const pay = async (bill: KeptBill, amount: number) => {
    try {
      const undo = await payBill(money, bill, amount, today);
      setPaying(null);
      toast.show({ message: `${bill.name} paid: ${money.show(amount)}.`, action: { label: "Undo", onClick: () => void undo().catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" })) } });
      onPaid(today);
    } catch (e) {
      toast.show({ message: `It wasn't saved. ${describeError(e)}`, tone: "danger" });
    }
  };

  return (
    <section aria-labelledby="bills-heading" className="rounded-xl bg-surface p-4 shadow-1">
      <div className="mb-2 flex items-center justify-between">
        <h3 id="bills-heading" className="text-md font-semibold tracking-[-0.01em]">
          Bills to pay
        </h3>
        <Button size="sm" icon={<Plus size={13} aria-hidden />} disabled={!money.ready} onClick={() => setEditing("new")}>
          Add a bill
        </Button>
      </div>
      {bills.length ? (
        <ul className="-mx-2">
          {bills.map((b) => {
            const left = daysTo(b.due, today);
            return (
              <li key={b.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
                <DayTile day={b.due} soon={left <= 1} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{b.name}</span>
                  <span className={cx("block truncate text-xs", left < 0 ? "text-danger" : "text-ink-3")}>
                    {left < 0 ? `${-left} ${left === -1 ? "day" : "days"} late` : inDays(left)}
                    {b.amount ? ` · ${money.show(b.amount)}` : ""}
                    {b.repeat === "once" ? "" : ` · ${REPEAT[b.repeat].toLowerCase()}`}
                  </span>
                </span>
                <IconButton label={`Change ${b.name}`} size="sm" onClick={() => setEditing(b)}>
                  <Pencil size={13} aria-hidden />
                </IconButton>
                <Button size="sm" icon={<Check size={13} aria-hidden />} onClick={() => (b.amount ? void pay(b, b.amount) : setPaying({ bill: b, amount: "" }))}>
                  Paid
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="max-w-[52ch] text-sm text-ink-3">Rent, electricity, a card, an EMI: Crate reminds you the day before and on the day while it&apos;s open.</p>
      )}
      {editing ? <BillDialog bill={editing === "new" ? null : editing} money={money} onClose={() => setEditing(null)} /> : null}
      {paying ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setPaying(null)}
          title={`How much was ${paying.bill.name}?`}
          footer={
            <Button variant="primary" disabled={toPaise(paying.amount) === null} onClick={() => void pay(paying.bill, toPaise(paying.amount)!)}>
              Save
            </Button>
          }
        >
          <input data-autofocus inputMode="decimal" aria-label="Amount paid" value={paying.amount} onChange={(e) => setPaying({ ...paying, amount: e.target.value })} onKeyDown={(e) => e.key === "Enter" && toPaise(paying.amount) && void pay(paying.bill, toPaise(paying.amount)!)} className={cx(inputClass, "h-11 text-lg font-semibold tabular-nums")} />
        </Dialog>
      ) : null}
    </section>
  );
}

function BillDialog({ bill, money, onClose }: { bill: KeptBill | null; money: Money; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(bill?.name ?? "");
  const [amount, setAmount] = useState(bill?.amount ? plain(bill.amount) : "");
  const [due, setDue] = useState(bill?.due ?? localDay());
  const [repeat, setRepeat] = useState<KeptBill["repeat"]>(bill?.repeat ?? "monthly");
  const [place, setPlace] = useState<{ category: string; sub: string } | null>(bill ? { category: bill.category, sub: bill.sub } : null);
  const guess = place ?? (name.trim() ? sortInto(name, name, money.taught) : { category: "Home and bills", sub: "" });
  const bad = !!amount.trim() && toPaise(amount) === null;
  const put = async (bills: (now: KeptBill[]) => KeptBill[]) => {
    try {
      await money.setSettings((s) => ({ ...s, bills: bills(s.bills) }));
      onClose();
    } catch (e) {
      toast.show({ message: `It wasn't saved. ${describeError(e)}`, tone: "danger" });
    }
  };
  const save = () => {
    const next: KeptBill = { id: bill?.id ?? crypto.randomUUID(), name: name.trim(), amount: toPaise(amount) ?? 0, due, on: bill?.due === due ? bill.on : Number(due.slice(8)), repeat, category: guess.category, sub: guess.sub };
    return put((now) => (bill ? now.map((b) => (b.id === bill.id ? next : b)) : [...now, next]));
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={bill ? "Change this bill" : "Add a bill"}
      footer={
        <>
          {bill ? (
            <Button variant="ghost" className="mr-auto text-danger" onClick={() => void put((now) => now.filter((b) => b.id !== bill.id))}>
              Remove
            </Button>
          ) : null}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!name.trim() || !due || bad} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 text-xs font-medium text-ink-2">
          What is it?
          <input data-autofocus value={name} placeholder="Electricity" onChange={(e) => setName(e.target.value)} className={cx(inputClass, "mt-1")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Amount
          <input inputMode="decimal" value={amount} aria-invalid={bad || undefined} placeholder="Changes each time" onChange={(e) => setAmount(e.target.value)} className={cx(inputClass, "mt-1 tabular-nums")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Next due
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={cx(inputClass, "mt-1")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Comes
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as KeptBill["repeat"])} className={cx(inputClass, "mt-1")}>
            {Object.entries(REPEAT).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <div className="text-xs font-medium text-ink-2">
          Category
          <PlacePicker type="Spent" category={guess.category} sub={guess.sub} onChange={(category, sub) => setPlace({ category, sub })} className="mt-1" />
        </div>
      </div>
    </Dialog>
  );
}
