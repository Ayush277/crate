"use client";

import { Button, Dialog, inputClass, cx, useToast } from "@crate/ui";
import { useState } from "react";
import { describeError } from "@/lib/library/import";
import { GROUPS } from "@/lib/money/groups";
import { plain, toPaise } from "@/lib/tools/money";
import type { Money } from "./use-money";

/** A limit for the month, and one for any group that needs watching. */
export function LimitsDialog({ money, average, onClose }: { money: Money; /** What a month usually comes to, as a starting point. 0 when there's nothing to go on. */ average: number; onClose: () => void }) {
  const toast = useToast();
  const [all, setAll] = useState(money.settings.limit ? plain(money.settings.limit) : "");
  const [each, setEach] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(money.settings.limits).map(([k, v]) => [k, plain(v)])));
  const bad = (s: string | undefined) => !!s?.trim() && toPaise(s) === null;
  const wrong = bad(all) || Object.values(each).some(bad);
  const save = async () => {
    try {
      await money.setSettings((s) => ({ ...s, limit: toPaise(all) ?? 0, limits: Object.fromEntries(Object.entries(each).flatMap(([k, v]) => { const n = toPaise(v); return n ? [[k, n]] : []; })) }));
      onClose();
    } catch (e) {
      toast.show({ message: `The limits weren't saved. ${describeError(e)}`, tone: "danger" });
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Limits for a month"
      description="Crate says when you're close to one and when you go over. Leave a box empty for no limit."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={wrong} onClick={() => void save()}>
            Save limits
          </Button>
        </>
      }
    >
      <label className="block text-xs font-medium text-ink-2">
        The whole month
        <input data-autofocus inputMode="decimal" placeholder={average ? `You usually spend ${money.show(average)}` : "20000"} value={all} aria-invalid={bad(all) || undefined} onChange={(e) => setAll(e.target.value)} className={cx(inputClass, "mt-1 h-11 text-lg font-semibold tabular-nums")} />
      </label>
      <p className="mb-2 mt-5 text-xs font-medium text-ink-2">Each group</p>
      <div className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-x-3 gap-y-2">
        {GROUPS.map((g) => (
          <label key={g.name} className="contents text-sm">
            <span className="truncate">{g.name}</span>
            <input inputMode="decimal" placeholder="No limit" value={each[g.name] ?? ""} aria-invalid={bad(each[g.name]) || undefined} onChange={(e) => setEach({ ...each, [g.name]: e.target.value })} className={cx(inputClass, "text-right tabular-nums")} />
          </label>
        ))}
      </div>
    </Dialog>
  );
}
