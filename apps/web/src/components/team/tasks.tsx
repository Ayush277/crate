"use client";

import { Button, cx, Dialog, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuTrigger, useToast } from "@crate/ui";
import { Check, Circle, MessageCircle, MoreHorizontal, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Message } from "@/components/work/message";
import { addDays, dayKey, parseQuickAdd } from "@/lib/planner/model";
import { put } from "@/lib/team/hub";
import { here, loads, nameOf, newTeamTask, type Load, type TeamTask } from "@/lib/team/model";
import { waPhone } from "@/lib/work/papers";
import { Face, isOwner, niceDay, WhoSelect, type TeamProps } from "./common";

/** “Ravi: send the bills Friday” or “send the bills Friday @ravi”: whose it is, and the rest. */
function whose(text: string, people: readonly { id: string; name: string }[]): [string | null, string] {
  for (const p of [...people].sort((a, b) => b.name.length - a.name.length)) {
    for (const n of new Set([p.name, p.name.split(/\s+/)[0]!])) {
      const safe = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const start = new RegExp(`^\\s*@?${safe}\\s*:\\s*`, "i");
      const inside = new RegExp(`(^|\\s)@${safe}(?=\\s|$|[,.])`, "i");
      if (start.test(text)) return [p.id, text.replace(start, "")];
      if (inside.test(text)) return [p.id, text.replace(inside, " ").trim()];
    }
  }
  return [null, text];
}

export function TeamTasks(props: TeamProps) {
  const { team, me } = props;
  const toast = useToast();
  const today = dayKey(new Date());
  const people = here(team.data);
  const list = loads(team.data, today);
  // Everyone starts with their own; the owner with the whole team.
  const [who, setWho] = useState<string>(isOwner(props) ? "all" : me.id);
  const [text, setText] = useState("");
  const [remind, setRemind] = useState<Load | null>(null);
  const save = (t: TeamTask) => put(team.id, "tasks", t.id, t);

  const add = () => {
    const [named, rest] = whose(text, people);
    const q = parseQuickAdd(rest, today);
    if (!q.title.trim()) return;
    save(newTeamTask({ title: q.title.trim().slice(0, 300), who: named ?? (who === "all" || who === "none" ? null : who), date: q.date, by: me.id }));
    setText("");
  };

  const shown = list.filter((l) => who === "all" || (who === "none" ? l.person === null : l.person?.id === who));
  const open = shown.flatMap((l) => l.open);
  const week = addDays(today, 7);
  const groups: [string, TeamTask[]][] = [
    ["Late", open.filter((t) => t.date && t.date < today)],
    ["Today", open.filter((t) => t.date === today)],
    ["Next 7 days", open.filter((t) => t.date && t.date > today && t.date < week)],
    ["Later", open.filter((t) => t.date && t.date >= week)],
    ["No date", open.filter((t) => !t.date)],
  ];
  const [showDone, setShowDone] = useState(false);
  const done = team.data.tasks.filter((t) => t.done !== null && (who === "all" || t.who === who || t.doneBy === who)).sort((a, b) => b.done! - a.done!).slice(0, 50);

  const row = (t: TeamTask) => {
    const late = t.done === null && t.date !== null && t.date < today;
    return (
      <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2">
        <button type="button" aria-label={t.done === null ? `Finish “${t.title}”` : `“${t.title}” isn't finished`} onClick={() => save({ ...t, done: t.done === null ? Date.now() : null, doneBy: t.done === null ? me.id : null })} className="grid size-8 shrink-0 place-items-center rounded-md text-ink-3 outline-none hover:text-ink focus-visible:shadow-focus">
          {t.done === null ? <Circle size={18} aria-hidden /> : <span className="grid size-[18px] place-items-center rounded-full bg-ok text-white"><Check size={12} aria-hidden /></span>}
        </button>
        <span className="min-w-[12rem] flex-1">
          <span className={cx("block text-sm", t.done === null ? "text-ink" : "text-ink-3 line-through")}>{t.title}</span>
          {t.done === null ? null : <span className="block text-xs text-ink-3">Finished by {nameOf(team.data, t.doneBy)}, {niceDay(dayKey(new Date(t.done)))}</span>}
        </span>
        {t.done === null ? (
          <span className="flex items-center gap-1.5">
            <WhoSelect team={team} label={`Who does “${t.title}”`} value={t.who} onChange={(id) => save({ ...t, who: id })} />
            <input type="date" aria-label={`Date of “${t.title}”`} value={t.date ?? ""} onChange={(e) => save({ ...t, date: e.target.value || null })} className={cx(inputClass, "h-8 w-[8.6rem] text-sm", late && "text-danger")} />
          </span>
        ) : null}
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={`More for “${t.title}”`}>
              <MoreHorizontal size={15} aria-hidden />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem
              icon={<Trash2 size={14} aria-hidden />}
              onSelect={() => {
                put(team.id, "tasks", t.id, null);
                toast.show({ message: `Deleted “${t.title}”.`, action: { label: "Undo", onClick: () => save(t) } });
              }}
            >
              Delete
            </MenuItem>
          </MenuContent>
        </Menu>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((l) => {
          const id = l.person?.id ?? "none";
          const on = who === id;
          return (
            <li key={id} className="relative">
              <button type="button" aria-pressed={on} onClick={() => setWho(on ? "all" : id)} className={cx("flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left shadow-1 outline-none focus-visible:shadow-focus", on ? "border-accent" : "border-transparent hover:border-line")}>
                {l.person ? <Face person={l.person} online={team.online.has(id)} size={36} /> : <span className="grid size-9 place-items-center rounded-full border border-dashed border-line text-ink-3">?</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">
                    {l.person?.name ?? "Nobody yet"}
                    {id === me.id ? <span className="font-normal text-ink-3"> (you)</span> : null}
                  </span>
                  <span className="block truncate text-xs text-ink-2">
                    {l.open.length ? `${l.open.length} open` : "Nothing open"}
                    {l.week ? `, ${l.week} this week` : ""}
                    {l.done ? `, ${l.done} finished lately` : ""}
                  </span>
                  {l.late || l.heavy ? (
                    <span className="mt-1 flex flex-wrap gap-1.5 text-xs">
                      {l.late ? (
                        <span className="inline-flex items-center gap-1 text-danger">
                          <TriangleAlert size={12} aria-hidden /> {l.late} late
                        </span>
                      ) : null}
                      {l.heavy ? <span className="text-warn">Has far more than the others</span> : null}
                    </span>
                  ) : null}
                </span>
              </button>
              {l.person && l.person.id !== me.id && l.open.length ? (
                <IconButton label={`Remind ${l.person.name}`} className="absolute right-2 top-2" onClick={() => setRemind(l)}>
                  <MessageCircle size={14} aria-hidden />
                </IconButton>
              ) : null}
            </li>
          );
        })}
      </ul>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="New task" placeholder={people.length > 1 ? `${people.find((p) => p.id !== me.id)!.name.split(" ")[0]}: send the bills on Friday` : "Send the bills on Friday"} className={cx(inputClass, "h-10 flex-1")} />
        <Button type="submit" variant="primary" size="lg" disabled={!text.trim()}>
          Add
        </Button>
      </form>

      {open.length ? (
        groups.map(([title, tasks]) =>
          tasks.length ? (
            <section key={title} aria-label={title}>
              <h3 className={cx("mb-1.5 text-sm font-semibold", title === "Late" ? "text-danger" : "text-ink")}>
                {title} <span className="font-normal text-ink-3">{tasks.length}</span>
              </h3>
              <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">{tasks.map(row)}</ul>
            </section>
          ) : null,
        )
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-2">{who === "all" ? "No open tasks. Write one above; start with a name to give it to someone." : "Nothing open here."}</p>
      )}
      {done.length ? (
        <section>
          <button type="button" aria-expanded={showDone} onClick={() => setShowDone(!showDone)} className="rounded-xs text-sm font-medium text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus">
            {showDone ? "Hide finished" : `Finished, ${done.length}`}
          </button>
          {showDone ? <ul className="mt-1.5 divide-y divide-line-subtle rounded-xl bg-surface shadow-1">{done.map(row)}</ul> : null}
        </section>
      ) : null}

      {remind?.person ? (
        <Dialog open onOpenChange={(o) => !o && setRemind(null)} title={`Remind ${remind.person.name}`} width={460}>
          <Message
            text={`Hi ${remind.person.name}, these are yours in ${team.data.name}:\n${remind.open.slice(0, 12).map((t) => `- ${t.title}${t.date ? ` (${t.date < today ? "was for" : "for"} ${niceDay(t.date)})` : ""}`).join("\n")}`}
            onCopy={(t) => (void navigator.clipboard.writeText(t).then(() => toast.show({ message: "Message copied." })), setRemind(null))}
            onSend={(t) => (window.open(`https://wa.me/${waPhone(remind.person!.phone)}?text=${encodeURIComponent(t)}`, "_blank", "noopener,noreferrer"), setRemind(null))}
          />
        </Dialog>
      ) : null}
    </div>
  );
}
