"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Download, ImagePlus, MoreHorizontal, Plus, Smile, Trash2, Upload, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { BannerPicker, BannerStrip, IconPicker } from "@/components/banner/banner-strip";
import { Meta, Sep, ViewerError, type ViewerProps, ViewerFrame } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { downloadBlob } from "@/lib/download";
import {
  COLOR_CSS,
  dayKey,
  fromIcs,
  googleCalendarLink,
  MAX_BOXES,
  MAX_ITEMS,
  MAX_MARKS,
  monthDays,
  newId,
  parsePlan,
  PLAN_COLORS,
  progress,
  serializePlan,
  toIcs,
  type PlanBox,
  type PlanColor,
  type PlanDoc,
  type PlanItem,
} from "@/lib/plan/model";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";

const BANNER_NOTE = "A gradient or your own picture, saved inside this organizer.";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** An organizer page: banner, icon and title, boxes of tick lists, and a calendar with marked days. */
export default function PlanEditor({ file, blob, onReload, editable = true }: ViewerProps & { onReload?: () => void; editable?: boolean }) {
  const d = useDecoded(blob);
  const session = useEditorSession<string>({ file, kind: "text", serialize: (t) => new Blob([t], { type: "application/json" }) });
  const [restored, setRestored] = useState<string | null>(null);
  if (d === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this organizer">{d.error}</ViewerError>;
  if (session.recovery && editable) return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setRestored(typeof v === "string" ? v : d.text))} />;
  const parsed = parsePlan(restored ?? d.text);
  if (!parsed.ok) return <ViewerError file={file} title="Couldn't open this organizer">{parsed.message}</ViewerError>;
  return <Organizer file={file} initial={parsed.doc} session={session} onReload={onReload ?? (() => undefined)} editable={editable} />;
}

function Organizer({ file, initial, session, onReload, editable }: { file: FileRecord; initial: PlanDoc; session: ReturnType<typeof useEditorSession<string>>; onReload: () => void; editable: boolean }) {
  const toast = useToast();
  const [doc, setDoc] = useState<PlanDoc>(() => (initial.title ? initial : { ...initial, title: file.name.replace(/\.crateplan$/i, "") }));
  const [picking, setPicking] = useState<"banner" | "icon" | null>(null);
  const today = dayKey(new Date());
  const [selected, setSelected] = useState(today);
  const icsInput = useRef<HTMLInputElement>(null);

  const latest = useRef(doc);
  const update = (fn: (d: PlanDoc) => PlanDoc) => {
    if (!editable) return;
    const next = fn(latest.current);
    latest.current = next;
    setDoc(next);
    session.change(serializePlan(next));
  };
  const updateBox = (id: string, fn: (b: PlanBox) => PlanBox) => update((d) => ({ ...d, boxes: d.boxes.map((b) => (b.id === id ? fn(b) : b)) }));
  const p = progress(doc);

  return (
    <ViewerFrame
      toolbar={
        <>
          {editable ? <SaveStatus session={session} /> : <Meta>View only</Meta>}
          <Sep />
          <Meta>
            {p.done}/{p.total} done · {doc.marks.length} marked {doc.marks.length === 1 ? "day" : "days"}
          </Meta>
          <span className="flex-1" />
          {editable ? (
            <Button size="sm" variant="ghost" icon={<Plus size={14} aria-hidden />} disabled={doc.boxes.length >= MAX_BOXES} onClick={() => update((d) => ({ ...d, boxes: [...d.boxes, { id: newId(), title: "New list", color: PLAN_COLORS[d.boxes.length % PLAN_COLORS.length]!, items: [] }] }))}>
              Add box
            </Button>
          ) : null}
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<CalendarDays size={14} aria-hidden />}>
                Calendar
              </Button>
            </MenuTrigger>
            <MenuContent label="Calendar" align="end">
              <MenuItem icon={<Download size={14} aria-hidden />} onSelect={() => downloadBlob(`${doc.title || "Organizer"}.ics`, new Blob([toIcs(doc)], { type: "text/calendar" }))}>
                Export to Google Calendar (.ics)…
              </MenuItem>
              {editable ? (
                <MenuItem icon={<Upload size={14} aria-hidden />} onSelect={() => icsInput.current?.click()}>
                  Import from Google Calendar (.ics)…
                </MenuItem>
              ) : null}
              <MenuSeparator />
              <MenuItem icon={<CalendarPlus size={14} aria-hidden />} onSelect={() => window.open("https://calendar.google.com/calendar/r/settings/export", "_blank", "noopener,noreferrer")}>
                Where to get your Google .ics
              </MenuItem>
            </MenuContent>
          </Menu>
          <input
            ref={icsInput}
            type="file"
            accept=".ics,text/calendar"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              void f.text().then((t) => {
                const known = new Set(doc.marks.map((m) => `${m.date}|${m.label}`));
                const add = fromIcs(t).filter((m) => !known.has(`${m.date}|${m.label}`));
                update((d) => ({ ...d, marks: [...d.marks, ...add].slice(0, MAX_MARKS) }));
                toast.show({ message: add.length ? `Marked ${add.length} ${add.length === 1 ? "event" : "events"} from ${f.name}.` : "No new events in that file." });
              });
            }}
          />
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        <div className="min-h-0 flex-1 overflow-auto bg-surface">
          {/* Banner, icon and title */}
          <div className="group/head">
            <BannerStrip banner={doc.banner} onChange={(b) => update((d) => ({ ...d, banner: b }))} editable={editable} note={BANNER_NOTE} className="h-40" />
            <div className={cx("mx-auto max-w-[1180px] px-6", doc.banner && doc.icon ? "-mt-10" : "pt-6")}>
              {doc.icon ? (
                <button type="button" disabled={!editable} onClick={() => setPicking("icon")} aria-label="Change page icon" className="relative text-[56px] leading-none drop-shadow-sm transition-transform enabled:hover:scale-105 motion-reduce:transition-none">
                  {doc.icon}
                </button>
              ) : null}
              {editable ? (
                <div className="flex h-7 items-center gap-1 opacity-0 transition-opacity group-hover/head:opacity-100 focus-within:opacity-100">
                  {!doc.icon ? (
                    <Button size="xs" variant="ghost" icon={<Smile size={13} aria-hidden />} onClick={() => setPicking("icon")}>
                      Add icon
                    </Button>
                  ) : null}
                  {!doc.banner ? (
                    <Button size="xs" variant="ghost" icon={<ImagePlus size={13} aria-hidden />} onClick={() => setPicking("banner")}>
                      Add banner
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <input
                value={doc.title}
                readOnly={!editable}
                onChange={(e) => update((d) => ({ ...d, title: e.target.value.slice(0, 300) }))}
                aria-label="Title"
                placeholder="Untitled"
                className="w-full bg-transparent text-[34px] font-bold leading-tight tracking-[-0.025em] text-ink outline-none placeholder:text-ink-3"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-2">
                <span className="rounded-full bg-sunken px-2.5 py-0.5">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
                {p.total ? (
                  <span className="inline-flex items-center gap-2 rounded-full bg-sunken px-2.5 py-0.5">
                    <span className="relative h-1.5 w-24 overflow-hidden rounded-full bg-[color:var(--border)]">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-[#1f9d55] transition-[width] duration-300" style={{ width: `${(p.done / p.total) * 100}%` }} />
                    </span>
                    {Math.round((p.done / p.total) * 100)}% done
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mx-auto grid max-w-[1180px] gap-5 px-6 pb-16 pt-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-label="Lists" className="grid content-start gap-4 sm:grid-cols-2">
              {doc.boxes.map((b, i) => (
                <BoxCard
                  key={b.id}
                  box={b}
                  editable={editable}
                  first={i === 0}
                  last={i === doc.boxes.length - 1}
                  onChange={(fn) => updateBox(b.id, fn)}
                  onMove={(dir) =>
                    update((d) => {
                      const boxes = [...d.boxes];
                      const j = i + dir;
                      [boxes[i], boxes[j]] = [boxes[j]!, boxes[i]!];
                      return { ...d, boxes };
                    })
                  }
                  onDelete={() => update((d) => ({ ...d, boxes: d.boxes.filter((x) => x.id !== b.id) }))}
                />
              ))}
              {editable && doc.boxes.length < MAX_BOXES ? (
                <button
                  type="button"
                  onClick={() => update((d) => ({ ...d, boxes: [...d.boxes, { id: newId(), title: "New list", color: PLAN_COLORS[d.boxes.length % PLAN_COLORS.length]!, items: [] }] }))}
                  className="grid min-h-[140px] place-items-center rounded-xl border border-dashed border-line text-sm text-ink-3 transition-colors hover:border-accent hover:text-accent focus-visible:shadow-focus"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Plus size={15} aria-hidden /> Add a box
                  </span>
                </button>
              ) : null}
            </section>

            <aside className="grid content-start gap-4">
              <MonthCard doc={doc} selected={selected} today={today} onSelect={setSelected} />
              <DayCard doc={doc} day={selected} editable={editable} update={update} />
              <section className="rounded-xl border border-line-subtle bg-raised p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
                <h2 className="mb-2 text-sm font-semibold">Notes</h2>
                <textarea
                  value={doc.notes}
                  readOnly={!editable}
                  onChange={(e) => update((d) => ({ ...d, notes: e.target.value.slice(0, 50_000) }))}
                  rows={5}
                  placeholder="Anything else for today…"
                  className="w-full resize-y rounded-md border border-line-subtle bg-surface px-2.5 py-2 text-sm leading-relaxed text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent"
                />
              </section>
            </aside>
          </div>
        </div>
      </div>
      <BannerPicker open={picking === "banner"} onClose={() => setPicking(null)} onPick={(b) => update((d) => ({ ...d, banner: b }))} note={BANNER_NOTE} />
      <IconPicker open={picking === "icon"} current={doc.icon} onClose={() => setPicking(null)} onPick={(icon) => update((d) => ({ ...d, icon }))} />
    </ViewerFrame>
  );
}

function BoxCard({ box, editable, first, last, onChange, onMove, onDelete }: { box: PlanBox; editable: boolean; first: boolean; last: boolean; onChange: (fn: (b: PlanBox) => PlanBox) => void; onMove: (dir: -1 | 1) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState("");
  const tint = COLOR_CSS[box.color];
  const real = box.items.filter((i) => i.text.trim());
  const done = real.filter((i) => i.done).length;
  const setItem = (id: string, patch: Partial<PlanItem>) => onChange((b) => ({ ...b, items: b.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const add = () => {
    const text = draft.trim();
    if (!text || box.items.length >= MAX_ITEMS) return;
    onChange((b) => ({ ...b, items: [...b.items, { id: newId(), text, done: false }] }));
    setDraft("");
  };

  return (
    <section aria-label={box.title || "List"} className="group/box relative flex flex-col overflow-hidden rounded-xl border border-line-subtle bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-16px_rgb(0_0_0/0.18)]">
      <span aria-hidden className="h-1" style={{ background: tint }} />
      <header className="flex items-center gap-2 px-3.5 pt-3">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: tint }} />
        <input
          value={box.title}
          readOnly={!editable}
          onChange={(e) => onChange((b) => ({ ...b, title: e.target.value.slice(0, 200) }))}
          aria-label="List name"
          placeholder="Untitled list"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-ink outline-none placeholder:text-ink-3"
        />
        {real.length ? (
          <span className="shrink-0 rounded-full px-2 py-px text-2xs font-medium tabular-nums" style={{ color: tint, background: `color-mix(in oklab, ${tint} 12%, transparent)` }}>
            {done}/{real.length}
          </span>
        ) : null}
        {editable ? (
          <Menu>
            <MenuTrigger asChild>
              <IconButton label={`${box.title || "List"} options`} size="xs" className="opacity-60 group-hover/box:opacity-100">
                <MoreHorizontal size={14} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent label="List options" align="end">
              <div className="flex gap-1.5 px-2 py-1.5" role="group" aria-label="Colour">
                {PLAN_COLORS.map((c: PlanColor) => (
                  <button key={c} type="button" aria-label={c} aria-pressed={box.color === c} onClick={() => onChange((b) => ({ ...b, color: c }))} className={cx("size-5 rounded-full ring-offset-2 ring-offset-raised", box.color === c && "ring-2 ring-[color:var(--text-2)]")} style={{ background: COLOR_CSS[c] }} />
                ))}
              </div>
              <MenuSeparator />
              {!first ? <MenuItem onSelect={() => onMove(-1)}>Move earlier</MenuItem> : null}
              {!last ? <MenuItem onSelect={() => onMove(1)}>Move later</MenuItem> : null}
              <MenuItem onSelect={() => onChange((b) => ({ ...b, items: b.items.map((i) => ({ ...i, done: false })) }))}>Untick all</MenuItem>
              <MenuItem onSelect={() => onChange((b) => ({ ...b, items: b.items.filter((i) => !i.done) }))}>Clear ticked items</MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 size={14} aria-hidden />} onSelect={onDelete}>
                Delete list
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </header>
      {real.length ? (
        <div className="mx-3.5 mt-2 h-1 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(done / real.length) * 100}%`, background: tint }} />
        </div>
      ) : null}
      <ul className="flex-1 px-2 py-2">
        {box.items.map((i) => (
          <li key={i.id} className="group/item flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-sunken/60">
            <button
              type="button"
              role="checkbox"
              aria-checked={i.done}
              aria-label={i.done ? `Untick ${i.text}` : `Tick ${i.text}`}
              disabled={!editable}
              onClick={() => setItem(i.id, { done: !i.done })}
              className={cx("mt-[3px] grid size-[17px] shrink-0 place-items-center rounded-[5px] border-[1.5px] transition-colors focus-visible:shadow-focus", i.done ? "text-white" : "border-[color:var(--text-3)] bg-surface enabled:hover:border-[color:var(--accent)]")}
              style={i.done ? { background: tint, borderColor: tint } : undefined}
            >
              {i.done ? (
                <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                  <path d="M2.5 6.2 5 8.6 9.6 3.6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : null}
            </button>
            <div className="min-w-0 flex-1">
              <input
                value={i.text}
                readOnly={!editable}
                onChange={(e) => setItem(i.id, { text: e.target.value.slice(0, 2000) })}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !i.text) onChange((b) => ({ ...b, items: b.items.filter((x) => x.id !== i.id) }));
                }}
                aria-label="Item"
                className={cx("w-full bg-transparent text-sm leading-6 outline-none", i.done ? "text-ink-3 line-through decoration-[color:var(--text-3)]" : "text-ink")}
              />
              {i.date ? (
                <span className="mt-0.5 inline-flex items-center gap-1 text-2xs text-ink-3">
                  <CalendarDays size={11} aria-hidden />
                  {new Date(`${i.date}T00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
                  {i.time ? ` · ${i.time}` : ""}
                  <a href={googleCalendarLink(i.text, i.date, i.time)} target="_blank" rel="noopener noreferrer" className="ml-1 text-accent hover:underline">
                    Add to Google Calendar
                  </a>
                </span>
              ) : null}
            </div>
            {editable ? (
              <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/item:opacity-100 focus-within:opacity-100">
                <label className="relative grid size-6 cursor-pointer place-items-center rounded-sm text-ink-3 hover:bg-sunken hover:text-ink" title={i.date ? "Change the date" : "Give it a date"}>
                  <CalendarPlus size={13} aria-hidden />
                  <span className="sr-only">Date</span>
                  <input type="date" value={i.date ?? ""} onChange={(e) => setItem(i.id, { date: e.target.value || undefined })} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
                <button type="button" aria-label={`Remove ${i.text}`} onClick={() => onChange((b) => ({ ...b, items: b.items.filter((x) => x.id !== i.id) }))} className="grid size-6 place-items-center rounded-sm text-ink-3 hover:bg-sunken hover:text-ink">
                  <X size={13} aria-hidden />
                </button>
              </div>
            ) : null}
          </li>
        ))}
        {!box.items.length && !editable ? <li className="px-2 py-1 text-sm text-ink-3">Nothing here yet.</li> : null}
      </ul>
      {editable ? (
        <form
          className="flex items-center gap-2 border-t border-line-subtle px-3.5 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Plus size={14} aria-hidden className="shrink-0 text-ink-3" />
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add an item" aria-label={`Add an item to ${box.title || "this list"}`} className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3" />
        </form>
      ) : null}
    </section>
  );
}

function MonthCard({ doc, selected, today, onSelect }: { doc: PlanDoc; selected: string; today: string; onSelect: (day: string) => void }) {
  const [month, setMonth] = useState(() => {
    const [y, m] = selected.split("-").map(Number) as [number, number];
    return { y, m: m - 1 };
  });
  const days = useMemo(() => monthDays(month.y, month.m), [month]);
  const byDay = useMemo(() => {
    const map = new Map<string, string[]>();
    const add = (day: string, c: string) => map.set(day, [...(map.get(day) ?? []), c]);
    for (const m of doc.marks) add(m.date, COLOR_CSS[m.color]);
    for (const b of doc.boxes) for (const i of b.items) if (i.date && i.text.trim()) add(i.date, COLOR_CSS[b.color]);
    return map;
  }, [doc]);
  const shift = (n: number) => setMonth(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const label = new Date(month.y, month.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <section aria-label="Calendar" className="rounded-xl border border-line-subtle bg-raised p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <header className="mb-3 flex items-center gap-1">
        <h2 className="flex-1 text-sm font-semibold">{label}</h2>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => {
            const [y, m] = today.split("-").map(Number) as [number, number];
            setMonth({ y, m: m - 1 });
            onSelect(today);
          }}
        >
          Today
        </Button>
        <IconButton label="Previous month" size="xs" onClick={() => shift(-1)}>
          <ChevronLeft size={14} aria-hidden />
        </IconButton>
        <IconButton label="Next month" size="xs" onClick={() => shift(1)}>
          <ChevronRight size={14} aria-hidden />
        </IconButton>
      </header>
      <div className="grid grid-cols-7 gap-0.5 text-center" role="grid" aria-label={label}>
        {WEEKDAYS.map((w) => (
          <span key={w} className="pb-1 text-2xs font-medium text-ink-3">
            {w}
          </span>
        ))}
        {days.map((d) => {
          const k = dayKey(d);
          const dots = byDay.get(k) ?? [];
          const out = d.getMonth() !== month.m;
          return (
            <button
              key={k}
              type="button"
              onClick={() => onSelect(k)}
              aria-pressed={k === selected}
              aria-label={`${d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}${dots.length ? `, ${dots.length} marked` : ""}`}
              className={cx(
                "relative grid h-9 place-items-center rounded-md text-xs tabular-nums transition-colors focus-visible:shadow-focus",
                out ? "text-ink-3/60" : "text-ink-2",
                k === selected ? "bg-[color:var(--icon-accent)] font-semibold text-white" : k === today ? "bg-[color:color-mix(in_oklab,var(--icon-accent)_14%,transparent)] font-semibold text-[color:var(--icon-accent)]" : "hover:bg-sunken",
              )}
            >
              {d.getDate()}
              {dots.length ? (
                <span className="absolute bottom-1 flex gap-0.5">
                  {dots.slice(0, 3).map((c, i) => (
                    <span key={i} className="size-1 rounded-full" style={{ background: k === selected ? "#fff" : c }} />
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function DayCard({ doc, day, editable, update }: { doc: PlanDoc; day: string; editable: boolean; update: (fn: (d: PlanDoc) => PlanDoc) => void }) {
  const [label, setLabel] = useState("");
  const [time, setTime] = useState("");
  const [color, setColor] = useState<PlanColor>("rose");
  const marks = doc.marks.filter((m) => m.date === day).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const due = doc.boxes.flatMap((b) => b.items.filter((i) => i.date === day && i.text.trim()).map((i) => ({ ...i, box: b })));
  const title = new Date(`${day}T00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <section aria-label={`On ${title}`} className="rounded-xl border border-line-subtle bg-raised p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="mt-2 grid gap-1">
        {marks.map((m) => (
          <li key={m.id} className="group/mark flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-sunken/60">
            <span aria-hidden className="h-4 w-1 shrink-0 rounded-full" style={{ background: COLOR_CSS[m.color] }} />
            <span className="min-w-0 flex-1 truncate text-sm">
              {m.time ? <span className="mr-1.5 tabular-nums text-ink-3">{m.time}</span> : null}
              {m.label || "Marked"}
            </span>
            <a href={googleCalendarLink(m.label, m.date, m.time)} target="_blank" rel="noopener noreferrer" title="Open in Google Calendar to save it there" className="grid size-6 shrink-0 place-items-center rounded-sm text-ink-3 hover:bg-sunken hover:text-accent">
              <CalendarPlus size={13} aria-hidden />
              <span className="sr-only">Add to Google Calendar</span>
            </a>
            {editable ? (
              <button type="button" aria-label={`Remove ${m.label}`} onClick={() => update((d) => ({ ...d, marks: d.marks.filter((x) => x.id !== m.id) }))} className="grid size-6 shrink-0 place-items-center rounded-sm text-ink-3 opacity-0 hover:bg-sunken hover:text-ink group-hover/mark:opacity-100 focus-visible:opacity-100">
                <X size={13} aria-hidden />
              </button>
            ) : null}
          </li>
        ))}
        {due.map((i) => (
          <li key={i.id} className="flex items-center gap-2 px-1.5 py-1 text-sm">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: COLOR_CSS[i.box.color] }} />
            <span className={cx("min-w-0 flex-1 truncate", i.done && "text-ink-3 line-through")}>{i.text}</span>
            <span className="shrink-0 text-2xs text-ink-3">{i.box.title}</span>
          </li>
        ))}
        {!marks.length && !due.length ? <li className="px-1.5 py-1 text-sm text-ink-3">Nothing on this day.</li> : null}
      </ul>
      {editable ? (
        <form
          className="mt-3 grid gap-2 border-t border-line-subtle pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!label.trim()) return;
            update((d) => ({ ...d, marks: [...d.marks, { id: newId(), date: day, label: label.trim().slice(0, 300), color, ...(time ? { time } : {}) }].slice(0, MAX_MARKS) }));
            setLabel("");
            setTime("");
          }}
        >
          <div className="flex gap-2">
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Mark this day: birthday, exam…" aria-label="What's on this day" className="h-8 min-w-0 flex-1 rounded-md border border-line-subtle bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:border-accent" />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time (optional)" className="h-8 w-[92px] rounded-md border border-line-subtle bg-surface px-1.5 text-xs text-ink-2 outline-none focus-visible:border-accent" />
          </div>
          <div className="flex items-center gap-1.5">
            {PLAN_COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} className={cx("size-4 rounded-full ring-offset-2 ring-offset-raised", color === c && "ring-2 ring-[color:var(--text-2)]")} style={{ background: COLOR_CSS[c] }} />
            ))}
            <span className="flex-1" />
            <Button size="xs" variant="primary" type="submit" disabled={!label.trim()}>
              Mark
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
