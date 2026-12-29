"use client";

import { cx, inputClass } from "@crate/ui";
import { parseDay } from "@/lib/planner/model";
import type { TeamView } from "@/lib/team/hub";
import { here, type Person } from "@/lib/team/model";
import type { Identity } from "@/lib/team/keys";
import { Avatar } from "@/components/account/avatar";

/** Everything a part of the Team page needs. */
export interface TeamProps {
  team: TeamView;
  me: Identity;
}
export const isOwner = ({ team, me }: TeamProps) => team.data.owner === me.id;
export const niceDay = (d: string) => parseDay(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const niceTime = (n: number) => new Date(n).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Face({ person, online, size = 28 }: { person: Pick<Person, "name" | "color">; online?: boolean; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={person.name} url={null} size={size} color={person.color} />
      {online ? <span title="Has Crate open" className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-ok" /> : null}
    </span>
  );
}

export function WhoSelect({ team, value, onChange, label, className }: { team: TeamView; value: string | null; onChange: (id: string | null) => void; label: string; className?: string }) {
  const people = here(team.data);
  return (
    <select aria-label={label} value={people.some((p) => p.id === value) ? value! : ""} onChange={(e) => onChange(e.target.value || null)} className={cx(inputClass, "h-8 w-auto max-w-40 truncate text-sm", className)}>
      <option value="">Nobody yet</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

/** Choosing several people. */
export function PeoplePicks({ people, chosen, onChange, fixed }: { people: readonly Person[]; chosen: readonly string[]; onChange: (ids: string[]) => void; /** Always in. */ fixed?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {people.map((p) => {
        const on = chosen.includes(p.id) || p.id === fixed;
        return (
          <button key={p.id} type="button" aria-pressed={on} disabled={p.id === fixed} onClick={() => onChange(on ? chosen.filter((x) => x !== p.id) : [...chosen, p.id])} className={cx("flex h-9 items-center gap-2 rounded-full border pl-1 pr-3 text-sm outline-none focus-visible:shadow-focus", on ? "border-accent bg-accent/10 text-ink" : "border-line-subtle text-ink-2 hover:bg-hover")}>
            <Face person={p} size={26} />
            {p.name}
          </button>
        );
      })}
    </div>
  );
}
