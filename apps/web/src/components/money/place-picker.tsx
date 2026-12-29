"use client";

import { cx, inputClass } from "@crate/ui";
import { GROUPS, INCOME } from "@/lib/money/groups";

const SEP = " › ";
export const placeName = (p: { category: string; sub: string }) => (p.sub ? `${p.category}${SEP}${p.sub}` : p.category);

/** One list for the group and the smaller group inside it. A person's own names stay on it. */
export function PlacePicker({ type, category, sub, onChange, label = "Category", className }: { type: "Spent" | "Received"; category: string; sub: string; onChange: (category: string, sub: string) => void; label?: string; className?: string }) {
  const value = placeName({ category, sub });
  const known = type === "Received" ? [...INCOME] : GROUPS.flatMap((g) => [g.name, ...g.subs.map((s) => `${g.name}${SEP}${s}`)]);
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => {
        const [c = "Other", s = ""] = e.target.value.split(SEP);
        onChange(c, s);
      }}
      className={cx(inputClass, className)}
    >
      {known.includes(value) ? null : <option>{value}</option>}
      {type === "Received"
        ? INCOME.map((c) => <option key={c}>{c}</option>)
        : GROUPS.map((g) => (
            <optgroup key={g.name} label={g.name}>
              <option value={g.name}>{g.subs.length ? `${g.name} (general)` : g.name}</option>
              {g.subs.map((s) => (
                <option key={s} value={`${g.name}${SEP}${s}`}>
                  {s}
                </option>
              ))}
            </optgroup>
          ))}
    </select>
  );
}
