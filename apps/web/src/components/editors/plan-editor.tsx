"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { Bell, BellRing, CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, Flame, ImagePlus, MoreHorizontal, Palette, Plus, Smile, Star, Trash2, Upload, X } from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { BannerPicker, BannerStrip } from "@/components/banner/banner-strip";
import { Meta, Sep, ViewerError, type ViewerProps, ViewerFrame } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { downloadBlob } from "@/lib/download";
import { ResizeGrip, useBoxSize } from "@/components/resize-grip";
import {
  BOX_COLS,
  BOX_W,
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
  logTick,
  streak,
  timedThings,
  type PlanBox,
  type PlanColor,
  type PlanDoc,
  type PlanItem,
  type PlanLook,
} from "@/lib/plan/model";
import { askToNotify, cardClass, confetti, FocusCard, FONT_CSS, greeting, IconDialog, inWords, LookDialog, lookOf, PageIcon, useNow, useReminders } from "./plan-extras";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";

const BANNER_NOTE = "A colour, a moving banner, or your own picture or GIF, saved inside this organizer.";
const BOX_EMOJIS = ["📌", "✅", "🔥", "💡", "🛒", "🏋️", "📚", "💼", "🎯", "🌱", "🎉", "❤️"];
const MOODS = ["🤩", "😄", "🙂", "😐", "😴", "😣"];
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
  const [picking, setPicking] = useState<"banner" | "icon" | "look" | null>(null);
  const now = useNow();
  const today = dayKey(now);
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
  const look = lookOf(doc);
  const accent = COLOR_CSS[look.accent];
  const card = cardClass(look);
  const days = streak(doc.log, today);
  const next = timedThings(doc).find((t) => !t.done && t.at.getTime() > now.getTime());
  const reminders = timedThings(doc).filter((t) => t.remind && !t.done && t.at.getTime() > now.getTime()).length;
  useReminders(doc);
  const onTick = (box: PlanBox, item: PlanItem, at: HTMLElement) => {
    const done = !item.done;
    update((d) => {
      const next = { ...d, boxes: d.boxes.map((b) => (b.id === box.id ? { ...b, items: b.items.map((i) => (i.id === item.id ? { ...i, done } : i)) } : b)) };
      return done ? logTick(next, dayKey(new Date())) : next;
    });
    if (!done || !look.confetti) return;
    const real = box.items.filter((i) => i.text.trim());
    const left = real.filter((i) => !i.done && i.id !== item.id).length;
    if (real.length > 1 && left === 0) {
      const r = at.getBoundingClientRect();
      confetti(r.left + r.width / 2, r.top + r.height / 2, [COLOR_CSS[box.color], accent, "#f6c344", "#ff6b9a", "#4fd1c5"]);
      toast.show({ message: `${box.emoji ?? "🎉"} ${box.title || "List"} is all done!` });
    }
  };

  return (
    <ViewerFrame
      toolbar={
        <>
          {editable ? (
            <SaveStatus session={session} sep />
          ) : (
            <>
              <Meta>View only</Meta>
              <Sep />
            </>
          )}
          <Meta>
            {p.done}/{p.total} done · {doc.marks.length} marked {doc.marks.length === 1 ? "day" : "days"}
            {reminders ? ` · ${reminders} ${reminders === 1 ? "reminder" : "reminders"} set` : ""}
          </Meta>
          <span className="flex-1" />
          {editable ? (
            <Button size="sm" variant="ghost" icon={<Palette size={14} aria-hidden />} onClick={() => setPicking("look")}>
              Customize
            </Button>
          ) : null}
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
        <div
          className="plan-page min-h-0 flex-1 overflow-auto bg-surface"
          style={{ "--plan-accent": accent, fontFamily: FONT_CSS[look.font] } as CSSProperties}
        >
          {/* Banner, icon and title */}
          <div className="group/head">
            <BannerStrip banner={doc.banner} onChange={(b) => update((d) => ({ ...d, banner: b }))} editable={editable} note={BANNER_NOTE} className={look.banner === "tall" ? "h-64" : "h-44"} />
            <div className={cx("mx-auto max-w-[1180px] px-6", doc.banner && doc.icon ? "-mt-10" : "pt-6")}>
              {doc.icon ? (
                <button type="button" disabled={!editable} onClick={() => setPicking("icon")} aria-label="Change page icon" className="relative transition-transform motion-reduce:transition-none">
                  <PageIcon icon={doc.icon} motion={doc.iconMotion} size={68} />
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
                <span className="rounded-full bg-sunken px-2.5 py-1 font-medium text-ink">
                  {greeting(now)} <span className="ml-1 tabular-nums text-ink-3">{now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
                </span>
                <span className="rounded-full bg-sunken px-2.5 py-1">{now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
                {p.total ? (
                  <span className="inline-flex items-center gap-2 rounded-full bg-sunken px-2.5 py-1">
                    <span className="relative h-1.5 w-24 overflow-hidden rounded-full bg-[color:var(--border)]">
                      <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500" style={{ width: `${(p.done / p.total) * 100}%`, background: accent }} />
                    </span>
                    {Math.round((p.done / p.total) * 100)}% done
                  </span>
                ) : null}
                <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1", days ? "bg-[#fff1e6] font-medium text-[#c2410c] dark:bg-[#3a1d0a] dark:text-[#fdba74]" : "bg-sunken text-ink-3")} title="Days in a row with something ticked off">
                  <Flame size={13} aria-hidden className={days ? "plan-flame" : undefined} />
                  {days ? `${days}-day streak` : "Tick something to start a streak"}
                </span>
                {next ? (
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-white" style={{ background: COLOR_CSS[next.color] }}>
                    <Clock size={13} aria-hidden />
                    <span className="truncate">
                      Next: {next.text} · {inWords(next.at.getTime() - now.getTime())}
                    </span>
                    {next.remind ? <BellRing size={12} aria-hidden /> : null}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mx-auto grid max-w-[1180px] gap-5 px-6 pb-16 pt-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-label="Lists" className="grid content-start items-start gap-4 [grid-auto-flow:dense] sm:grid-cols-6">
              {doc.boxes.map((b, i) => (
                <BoxCard
                  key={b.id}
                  box={b}
                  card={card}
                  onTick={(item, at) => onTick(b, item, at)}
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
                  className="grid min-h-[140px] place-items-center rounded-xl border-2 sm:col-span-3 border-dashed border-line text-sm text-ink-3 transition-colors hover:border-[color:var(--plan-accent)] hover:text-[color:var(--plan-accent)] focus-visible:shadow-focus"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Plus size={15} aria-hidden /> Add a box
                  </span>
                </button>
              ) : null}
            </section>

            <aside className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
              <MonthCard doc={doc} card={card} selected={selected} today={today} onSelect={setSelected} />
              <DayCard doc={doc} card={card} day={selected} editable={editable} update={update} />
              <FocusCard className={card} accent={accent} />
              <section className={cx(card, "p-4")}>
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
      <IconDialog
        open={picking === "icon"}
        icon={doc.icon}
        motion={doc.iconMotion}
        onClose={() => setPicking(null)}
        onPick={(icon, motion) =>
          update((d) => {
            const next: PlanDoc = { ...d, icon };
            if (motion === "none") delete next.iconMotion;
            else next.iconMotion = motion;
            return next;
          })
        }
      />
      <LookDialog open={picking === "look"} look={look} onClose={() => setPicking(null)} onChange={(l: PlanLook) => update((d) => ({ ...d, look: l }))} />
    </ViewerFrame>
  );
}

function BoxCard({ box, card, onTick, editable, first, last, onChange, onMove, onDelete }: { box: PlanBox; card: string; onTick: (item: PlanItem, at: HTMLElement) => void; editable: boolean; first: boolean; last: boolean; onChange: (fn: (b: PlanBox) => PlanBox) => void; onMove: (dir: -1 | 1) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState("");
  const tint = COLOR_CSS[box.color];
  const frame = useRef<HTMLElement>(null);
  const { size, resizing, grip } = useBoxSize({
    box: frame,
    saved: { w: box.w, h: box.h },
    cols: BOX_COLS,
    normalW: BOX_W,
    onSave: ({ w, h }) =>
      onChange((b) => {
        const n = { ...b };
        delete n.w;
        delete n.h;
        if (w && w !== BOX_W) n.w = w;
        if (h) n.h = h;
        return n;
      }),
  });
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
    <section ref={frame} aria-label={box.title || "List"} className={cx("group/box relative flex min-w-0 flex-col overflow-hidden sm:[grid-column:span_var(--w)]", card, resizing && "select-none border-accent")} style={{ "--w": size.w ?? BOX_W, height: box.collapsed ? undefined : size.h } as CSSProperties}>
      <span aria-hidden className="h-1.5" style={{ background: tint }} />
      <header className="flex items-center gap-2 px-3.5 pt-3">
        {box.emoji ? (
          <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg text-base" style={{ background: `color-mix(in oklab, ${tint} 14%, transparent)` }}>
            {box.emoji}
          </span>
        ) : (
          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: tint }} />
        )}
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
        <IconButton label={box.collapsed ? `Show ${box.title || "list"}` : `Hide ${box.title || "list"}`} size="xs" className="opacity-60 group-hover/box:opacity-100" onClick={() => onChange((b) => ({ ...b, collapsed: !b.collapsed }))} disabled={!editable}>
          <ChevronDown size={14} aria-hidden className={cx("transition-transform", box.collapsed && "-rotate-90")} />
        </IconButton>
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
              <div className="grid grid-cols-6 gap-0.5 px-1.5 pb-1.5" role="group" aria-label="List emoji">
                {BOX_EMOJIS.map((e) => (
                  <button key={e} type="button" aria-label={e} aria-pressed={box.emoji === e} onClick={() => onChange((b) => ({ ...b, emoji: e }))} className={cx("grid size-7 place-items-center rounded-sm text-base hover:bg-sunken", box.emoji === e && "bg-selected")}>
                    {e}
                  </button>
                ))}
              </div>
              {box.emoji ? (
                <MenuItem
                  onSelect={() =>
                    onChange((b) => {
                      const n = { ...b };
                      delete n.emoji;
                      return n;
                    })
                  }
                >
                  Remove emoji
                </MenuItem>
              ) : null}
              <MenuSeparator />
              <MenuItem onSelect={() => onChange((b) => ({ ...b, items: [...b.items].sort((x, y) => Number(!!y.star) - Number(!!x.star)) }))}>Starred first</MenuItem>
              <MenuItem onSelect={() => onChange((b) => ({ ...b, items: [...b.items].sort((x, y) => Number(x.done) - Number(y.done)) }))}>Undone first</MenuItem>
              <MenuItem onSelect={() => onChange((b) => ({ ...b, items: [...b.items].sort((x, y) => `${x.date ?? "9999"}${x.time ?? ""}`.localeCompare(`${y.date ?? "9999"}${y.time ?? ""}`)) }))}>By date</MenuItem>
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
        <div className="mx-3.5 mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(done / real.length) * 100}%`, background: tint }} />
        </div>
      ) : null}
      {box.collapsed ? <p className="px-3.5 pb-3 pt-2 text-xs text-ink-3">{real.length ? `${real.length - done} left` : "Empty"} · hidden</p> : null}
      <ul className={cx("min-h-0 flex-1 overflow-y-auto px-2 py-2", box.collapsed && "hidden")}>
        {box.items.map((i) => (
          <li key={i.id} className="group/item flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-sunken/60">
            <button
              type="button"
              role="checkbox"
              aria-checked={i.done}
              aria-label={i.done ? `Untick ${i.text}` : `Tick ${i.text}`}
              disabled={!editable}
              onClick={(e) => onTick(i, e.currentTarget)}
              className={cx("mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] transition-colors focus-visible:shadow-focus", i.done ? "text-white" : "border-[color:var(--text-3)] bg-surface enabled:hover:border-[color:var(--plan-accent)]")}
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
                <span className="mt-0.5 inline-flex flex-wrap items-center gap-1 text-2xs text-ink-3">
                  <CalendarDays size={11} aria-hidden />
                  {new Date(`${i.date}T00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
                  {i.time ? ` · ${i.time}` : ""}
                  {i.remind ? <BellRing size={11} aria-label="Reminder on" className="text-[color:var(--plan-accent)]" /> : null}
                  <a href={googleCalendarLink(i.text, i.date, i.time)} target="_blank" rel="noopener noreferrer" className="ml-1 text-accent hover:underline">
                    Add to Google Calendar
                  </a>
                </span>
              ) : null}
            </div>
            {i.star && !editable ? <Star size={13} aria-label="Starred" className="mt-1.5 shrink-0 fill-[#f6b73c] text-[#f6b73c]" /> : null}
            {editable ? (
              <div className="flex shrink-0 items-center">
                <button type="button" aria-label={i.star ? `Unstar ${i.text}` : `Star ${i.text}`} aria-pressed={!!i.star} onClick={() => setItem(i.id, { star: !i.star })} className={cx("grid size-6 place-items-center rounded-sm hover:bg-sunken", i.star ? "text-[#f6b73c]" : "text-ink-3 opacity-0 transition-opacity group-hover/item:opacity-100 focus-visible:opacity-100")}>
                  <Star size={13} aria-hidden className={i.star ? "fill-current" : undefined} />
                </button>
                <div className="flex items-center opacity-0 transition-opacity group-hover/item:opacity-100 focus-within:opacity-100">
                <label className="relative grid size-6 cursor-pointer place-items-center rounded-sm text-ink-3 hover:bg-sunken hover:text-ink" title={i.date ? "Change the date" : "Give it a date"}>
                  <CalendarPlus size={13} aria-hidden />
                  <span className="sr-only">Date</span>
                  <input type="date" value={i.date ?? ""} onChange={(e) => setItem(i.id, e.target.value ? { date: e.target.value } : { date: undefined, time: undefined, remind: undefined })} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
                {i.date ? (
                  <label className="relative grid size-6 cursor-pointer place-items-center rounded-sm text-ink-3 hover:bg-sunken hover:text-ink" title={i.time ? "Change the time" : "Give it a time"}>
                    <Clock size={13} aria-hidden />
                    <span className="sr-only">Time</span>
                    <input type="time" value={i.time ?? ""} onChange={(e) => setItem(i.id, e.target.value ? { time: e.target.value } : { time: undefined, remind: undefined })} className="absolute inset-0 cursor-pointer opacity-0" />
                  </label>
                ) : null}
                <button
                  type="button"
                  aria-label={i.remind ? `Turn off the reminder for ${i.text}` : `Remind me about ${i.text}`}
                  aria-pressed={!!i.remind}
                  title={i.remind ? "Reminder on" : "Remind me (rings while Crate is open)"}
                  onClick={() => {
                    if (i.remind) return setItem(i.id, { remind: undefined });
                    askToNotify();
                    setItem(i.id, { remind: true, date: i.date ?? dayKey(new Date()), time: i.time ?? nextHour() });
                  }}
                  className={cx("grid size-6 place-items-center rounded-sm hover:bg-sunken", i.remind ? "text-[color:var(--plan-accent)]" : "text-ink-3 hover:text-ink")}
                >
                  {i.remind ? <BellRing size={13} aria-hidden /> : <Bell size={13} aria-hidden />}
                </button>
                <button type="button" aria-label={`Remove ${i.text}`} onClick={() => onChange((b) => ({ ...b, items: b.items.filter((x) => x.id !== i.id) }))} className="grid size-6 place-items-center rounded-sm text-ink-3 hover:bg-sunken hover:text-ink">
                  <X size={13} aria-hidden />
                </button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
        {!box.items.length && !editable ? <li className="px-2 py-1 text-sm text-ink-3">Nothing here yet.</li> : null}
      </ul>
      {editable && !box.collapsed ? (
        <form
          className="flex shrink-0 items-center gap-2 border-t border-line-subtle py-2 pl-3.5 pr-7"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Plus size={14} aria-hidden className="shrink-0 text-ink-3" />
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add an item" aria-label={`Add an item to ${box.title || "this list"}`} className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3" />
        </form>
      ) : null}
      {editable && !box.collapsed ? <ResizeGrip bothWays label={`Resize ${box.title || "this list"}: arrow keys change the size`} grip={grip} /> : null}
    </section>
  );
}

function MonthCard({ doc, card, selected, today, onSelect }: { doc: PlanDoc; card: string; selected: string; today: string; onSelect: (day: string) => void }) {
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
    <section aria-label="Calendar" className={cx(card, "p-4")}>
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
                k === selected ? "bg-[color:var(--plan-accent)] font-semibold text-white" : k === today ? "bg-[color:color-mix(in_oklab,var(--plan-accent)_14%,transparent)] font-semibold text-[color:var(--plan-accent)]" : "hover:bg-sunken",
              )}
            >
              {d.getDate()}
              {doc.moods?.[k] ? (
                <span aria-hidden className="absolute -right-0.5 -top-1 text-[10px] leading-none">
                  {doc.moods[k]}
                </span>
              ) : null}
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

function DayCard({ doc, card, day, editable, update }: { doc: PlanDoc; card: string; day: string; editable: boolean; update: (fn: (d: PlanDoc) => PlanDoc) => void }) {
  const [label, setLabel] = useState("");
  const [time, setTime] = useState("");
  const [remind, setRemind] = useState(false);
  const [color, setColor] = useState<PlanColor>("rose");
  const marks = doc.marks.filter((m) => m.date === day).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const due = doc.boxes.flatMap((b) => b.items.filter((i) => i.date === day && i.text.trim()).map((i) => ({ ...i, box: b })));
  const title = new Date(`${day}T00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <section aria-label={`On ${title}`} className={cx(card, "p-4")}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="mt-2 flex items-center gap-1" role="group" aria-label="How was this day?">
        <span className="mr-1 text-xs text-ink-3">Mood</span>
        {MOODS.map((m) => {
          const on = doc.moods?.[day] === m;
          return (
            <button
              key={m}
              type="button"
              aria-label={m}
              aria-pressed={on}
              disabled={!editable}
              onClick={() =>
                update((d) => {
                  const moods = { ...(d.moods ?? {}) };
                  if (on) delete moods[day];
                  else moods[day] = m;
                  return { ...d, moods };
                })
              }
              className={cx("grid size-7 place-items-center rounded-full text-base", on ? "bg-selected" : "opacity-60 enabled:hover:opacity-100")}
            >
              {m}
            </button>
          );
        })}
      </div>
      <ul className="mt-2 grid gap-1">
        {marks.map((m) => (
          <li key={m.id} className="group/mark flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-sunken/60">
            <span aria-hidden className="h-4 w-1 shrink-0 rounded-full" style={{ background: COLOR_CSS[m.color] }} />
            <span className="min-w-0 flex-1 truncate text-sm">
              {m.time ? <span className="mr-1.5 tabular-nums text-ink-3">{m.time}</span> : null}
              {m.label || "Marked"}
            </span>
            {editable && m.time ? (
              <button
                type="button"
                aria-label={m.remind ? `Turn off the reminder for ${m.label}` : `Remind me about ${m.label}`}
                aria-pressed={!!m.remind}
                onClick={() => {
                  if (!m.remind) askToNotify();
                  update((d) => ({ ...d, marks: d.marks.map((x) => (x.id === m.id ? { ...x, remind: !m.remind || undefined } : x)) }));
                }}
                className={cx("grid size-6 shrink-0 place-items-center rounded-sm hover:bg-sunken", m.remind ? "text-[color:var(--plan-accent)]" : "text-ink-3 hover:text-ink")}
              >
                {m.remind ? <BellRing size={13} aria-hidden /> : <Bell size={13} aria-hidden />}
              </button>
            ) : m.remind ? (
              <BellRing size={13} aria-label="Reminder on" className="shrink-0 text-[color:var(--plan-accent)]" />
            ) : null}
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
          className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-line-subtle pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!label.trim()) return;
            if (remind && time) askToNotify();
            update((d) => ({ ...d, marks: [...d.marks, { id: newId(), date: day, label: label.trim().slice(0, 300), color, ...(time ? { time } : {}), ...(remind && time ? { remind: true } : {}) }].slice(0, MAX_MARKS) }));
            setLabel("");
            setTime("");
            setRemind(false);
          }}
        >
          <div className="flex gap-2">
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Mark this day: birthday, exam…" aria-label="What's on this day" className="h-8 min-w-0 flex-1 rounded-md border border-line-subtle bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:border-accent" />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time (optional)" className="h-8 w-[92px] rounded-md border border-line-subtle bg-surface px-1.5 text-xs text-ink-2 outline-none focus-visible:border-accent" />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {PLAN_COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} className={cx("size-4 rounded-full ring-offset-2 ring-offset-raised", color === c && "ring-2 ring-[color:var(--text-2)]")} style={{ background: COLOR_CSS[c] }} />
            ))}
            <span className="flex-1" />
            <label className={cx("inline-flex items-center gap-1 text-xs", time ? "text-ink-2" : "text-ink-3")} title={time ? "Ring at this time while Crate is open" : "Pick a time to set a reminder"}>
              <input type="checkbox" checked={remind && !!time} disabled={!time} onChange={(e) => setRemind(e.target.checked)} className="size-3.5" />
              <Bell size={12} aria-hidden /> Remind
            </label>
            <Button size="xs" variant="primary" type="submit" disabled={!label.trim()}>
              Mark
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

/** The next whole hour, as HH:MM: a sensible first time for a new reminder. */
function nextHour(): string {
  const d = new Date();
  return `${String((d.getHours() + 1) % 24).padStart(2, "0")}:00`;
}
