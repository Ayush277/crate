"use client";

import { Button, cx, Dialog, Segmented, useToast } from "@crate/ui";
import { Bell, ImagePlus, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { COLOR_CSS, DEFAULT_LOOK, ICON_MOTIONS, isPictureIcon, MAX_ICON_CHARS, PLAN_COLORS, timedThings, type IconMotion, type PlanDoc, type PlanLook } from "@/lib/plan/model";

/* ---------- Page icon ---------- */

const ICON_SETS: { name: string; icons: string[] }[] = [
  { name: "Plans", icons: ["🗓️", "📅", "✅", "📝", "📌", "🎯", "⏰", "📒", "📚", "💼", "🧠", "💡"] },
  { name: "Fun", icons: ["🎉", "🥳", "🚀", "🔥", "⭐", "✨", "🌈", "🎈", "🎮", "🎧", "🍕", "🦄"] },
  { name: "Calm", icons: ["🌱", "🌸", "🌙", "☀️", "🌊", "🍃", "☕", "🧘", "🕯️", "🌻", "🐢", "🫶"] },
  { name: "Life", icons: ["🏠", "✈️", "🏋️", "🏃", "🛒", "💰", "🎓", "🩺", "🐶", "🐱", "❤️", "👨‍👩‍👧"] },
];
const MOTION_LABEL: Record<IconMotion, string> = { none: "Still", bounce: "Bounce", wiggle: "Wiggle", pulse: "Pulse", float: "Float", spin: "Spin" };

/** The page icon: an emoji or a picture/GIF, moving the way the page asks. */
export function PageIcon({ icon, motion, size = 64, className }: { icon: string; motion?: IconMotion | undefined; size?: number; className?: string }) {
  const cls = cx("inline-grid place-items-center leading-none", motion && motion !== "none" && `plan-icon-${motion}`, className);
  if (isPictureIcon(icon))
    return <img src={icon} alt="" width={size} height={size} className={cx(cls, "rounded-[18px] object-cover shadow-md")} style={{ width: size, height: size }} />;
  return (
    <span className={cls} style={{ fontSize: size * 0.88, width: size, height: size }}>
      {icon}
    </span>
  );
}

export function IconDialog({ open, icon, motion, onClose, onPick }: { open: boolean; icon: string | null; motion: IconMotion | undefined; onClose: () => void; onPick: (icon: string | null, motion: IconMotion) => void }) {
  const toast = useToast();
  const upload = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState<string | null>(icon);
  const [move, setMove] = useState<IconMotion>(motion ?? "none");
  const [typed, setTyped] = useState("");
  if (!open) return null;
  const preview = current ?? "🗓️";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Page icon"
      description="An emoji or your own picture. GIFs keep moving."
      width={480}
      footer={
        <>
          {icon ? (
            <Button variant="ghost" onClick={() => (onPick(null, "none"), onClose())}>
              Remove icon
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button variant="primary" onClick={() => (onPick(preview, move), onClose())}>
            Use this icon
          </Button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-4 rounded-lg bg-sunken p-3">
        <PageIcon icon={preview} motion={move} size={56} />
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 text-xs font-medium text-ink-3">Movement</p>
          <Segmented label="Icon movement" value={move} onValueChange={setMove} options={ICON_MOTIONS.map((m) => ({ value: m, label: MOTION_LABEL[m] }))} />
        </div>
      </div>
      {ICON_SETS.map((set) => (
        <div key={set.name} className="mb-2">
          <p className="mb-1 text-xs font-medium text-ink-3">{set.name}</p>
          <div className="grid grid-cols-12 gap-0.5">
            {set.icons.map((e) => (
              <button key={e} type="button" aria-label={e} aria-pressed={current === e} onClick={() => setCurrent(e)} className={cx("grid aspect-square place-items-center rounded-sm text-xl hover:bg-sunken focus-visible:shadow-focus", current === e && "bg-selected")}>
                {e}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="mt-3 flex gap-2">
        <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={16} placeholder="Or type any emoji" aria-label="Any emoji" className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
        <Button size="sm" disabled={!typed.trim()} onClick={() => setCurrent([...typed.trim()].slice(0, 2).join(""))}>
          Try it
        </Button>
        <Button size="sm" icon={<ImagePlus size={14} aria-hidden />} onClick={() => upload.current?.click()}>
          Picture or GIF
        </Button>
      </div>
      <input
        ref={upload}
        type="file"
        accept="image/png,image/gif,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!/^image\/(png|gif|jpeg|webp)$/.test(f.type) || f.size > (MAX_ICON_CHARS * 3) / 4) return toast.show({ message: "Use a PNG, GIF, JPEG or WebP under 500 KB.", tone: "danger" });
          const r = new FileReader();
          r.onload = () => setCurrent(String(r.result));
          r.readAsDataURL(f);
        }}
      />
    </Dialog>
  );
}

/* ---------- Customize ---------- */

export function LookDialog({ open, look, onClose, onChange }: { open: boolean; look: PlanLook; onClose: () => void; onChange: (l: PlanLook) => void }) {
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  if (!open) return null;
  const set = (patch: Partial<PlanLook>) => onChange({ ...look, ...patch });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Customize this organizer" description="Saved inside the file, so it looks the same wherever it opens." width={480} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="grid gap-5">
        <div>
          <p className="mb-2 text-xs font-medium text-ink-3">Accent colour</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Accent colour">
            {PLAN_COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={look.accent === c} onClick={() => set({ accent: c })} className={cx("size-7 rounded-full ring-offset-2 ring-offset-raised transition-transform hover:scale-110", look.accent === c && "ring-2 ring-[color:var(--text-2)]")} style={{ background: COLOR_CSS[c] }} />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-ink-3">Cards</p>
          <Segmented label="Card style" value={look.cards} onValueChange={(cards) => set({ cards })} options={[{ value: "soft", label: "Soft" }, { value: "glass", label: "Glass" }, { value: "bold", label: "Bold" }]} />
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-ink-3">Font</p>
          <Segmented label="Font" value={look.font} onValueChange={(font) => set({ font })} options={[{ value: "sans", label: "Clean" }, { value: "round", label: "Rounded" }, { value: "serif", label: "Serif" }, { value: "mono", label: "Mono" }]} />
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-ink-3">Banner</p>
          <Segmented label="Banner height" value={look.banner} onValueChange={(banner) => set({ banner })} options={[{ value: "short", label: "Short" }, { value: "tall", label: "Tall" }]} />
        </div>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={look.confetti} onChange={(e) => set({ confetti: e.target.checked })} className="size-4" />
          Confetti when a list is finished 🎉
        </label>
        <div className="rounded-lg bg-sunken p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Bell size={14} aria-hidden /> Reminders
          </p>
          <p className="mt-1 text-ink-2">Items and days with a time and the bell on ring while this organizer is open in Crate: a notification, a chime and a message. For reminders when Crate is closed, add them to Google Calendar.</p>
          {perm === "default" ? (
            <Button size="sm" className="mt-2" onClick={() => void Notification.requestPermission().then(setPerm)}>
              Allow notifications
            </Button>
          ) : (
            <p className="mt-2 text-xs text-ink-3">{perm === "granted" ? "Notifications are on for Crate." : perm === "denied" ? "Notifications are blocked for this site in your browser's settings; you'll still get the chime and message." : "This browser can't show notifications; you'll still get the chime and message."}</p>
          )}
        </div>
      </div>
    </Dialog>
  );
}

export const lookOf = (doc: PlanDoc): PlanLook => doc.look ?? DEFAULT_LOOK;

export const FONT_CSS: Record<PlanLook["font"], string> = {
  sans: "inherit",
  round: 'ui-rounded, "SF Pro Rounded", "Nunito", "Quicksand", system-ui, sans-serif',
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};

/** The card classes for a look. */
export function cardClass(look: PlanLook): string {
  if (look.cards === "glass") return "rounded-2xl border border-white/40 bg-[color:color-mix(in_oklab,var(--bg-raised)_72%,transparent)] shadow-[0_10px_40px_-18px_rgb(0_0_0/0.35)] backdrop-blur-xl dark:border-white/10";
  if (look.cards === "bold") return "rounded-2xl border-2 border-[color:var(--text)] bg-raised shadow-[4px_4px_0_0_var(--text)]";
  return "rounded-2xl border border-line-subtle bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-16px_rgb(0_0_0/0.18)]";
}

/* ---------- Sound, notifications, confetti ---------- */

/** A short two-note chime, made in the browser (no sound file). */
export function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    // No sound: the message still shows.
  }
}

export function notify(title: string, body: string, tag: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body, tag, icon: "/icon.svg" });
  } catch {
    // Some browsers only allow notifications from a service worker; the in-page message covers it.
  }
}

/** Asks for notification permission once, when someone first turns a reminder on. */
export function askToNotify() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
}

/** A burst of confetti from a point on the screen. Skipped with reduced motion. */
export function confetti(x: number, y: number, colors: string[]) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.className = "plan-confetti-layer";
  for (let i = 0; i < 36; i++) {
    const p = document.createElement("span");
    p.className = "plan-confetti";
    const angle = Math.random() * Math.PI * 2;
    const power = 70 + Math.random() * 130;
    p.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(angle) * power}px;--dy:${Math.sin(angle) * power - 90}px;--r:${Math.round(Math.random() * 720 - 360)}deg;animation-delay:${Math.random() * 60}ms;${i % 3 === 0 ? "border-radius:50%;width:7px;height:7px;" : ""}`;
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1500);
}

const FIRED_KEY = "crate.plan.reminded.v1";
function readFired(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(FIRED_KEY) ?? "[]") as unknown;
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * Rings reminders that come due while this organizer is open: within the last 15 minutes, once each
 * (remembered on this device, so reopening the page doesn't ring them again).
 */
export function useReminders(doc: PlanDoc) {
  const toast = useToast();
  const latest = useRef(doc);
  useEffect(() => {
    latest.current = doc;
  }, [doc]);
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      const fired = readFired();
      let changed = false;
      for (const t of timedThings(latest.current)) {
        if (!t.remind || t.done) continue;
        const ms = t.at.getTime();
        const key = `${t.id}@${ms}`;
        if (ms > now || now - ms > 15 * 60_000 || fired.has(key)) continue;
        fired.add(key);
        changed = true;
        chime();
        notify(`⏰ ${t.text}`, `${latest.current.title || "Organizer"} · ${t.at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`, key);
        toast.show({ message: `⏰ ${t.text} (${t.at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })})`, duration: 15_000 });
      }
      if (changed)
        try {
          localStorage.setItem(FIRED_KEY, JSON.stringify([...fired].slice(-500)));
        } catch {
          // ignore
        }
    };
    check();
    const iv = window.setInterval(check, 15_000);
    return () => clearInterval(iv);
  }, [toast]);
}

/** The time now, refreshed every 20 seconds. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const iv = window.setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(iv);
  }, []);
  return now;
}

export function inWords(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `in ${h} h ${m} min` : `in ${h} h`;
  const d = Math.round(h / 24);
  return `in ${d} ${d === 1 ? "day" : "days"}`;
}

export function greeting(d: Date): string {
  const h = d.getHours();
  return h < 5 ? "Up late 🌙" : h < 12 ? "Good morning ☀️" : h < 17 ? "Good afternoon 🌤️" : h < 22 ? "Good evening 🌆" : "Good night 🌙";
}

/* ---------- Focus timer ---------- */

const PRESETS = [15, 25, 45, 60];

/** A focus timer: pick minutes, start, and it chimes and notifies when the time is up. */
export function FocusCard({ className, accent }: { className: string; accent: string }) {
  const toast = useToast();
  const [minutes, setMinutes] = useState(25);
  const [left, setLeft] = useState(25 * 60);
  const [endsAt, setEndsAt] = useState<number | null>(null);

  useEffect(() => {
    if (endsAt === null) return;
    const iv = window.setInterval(() => {
      const s = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setEndsAt(null);
        chime();
        notify("Focus time is up 🎉", "Take a short break.", "crate-focus");
        toast.show({ message: "Focus time is up. Take a short break 🎉", duration: 12_000 });
      }
    }, 250);
    return () => clearInterval(iv);
  }, [endsAt, toast]);

  const total = minutes * 60;
  const frac = 1 - left / total;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const R = 34;
  const C = 2 * Math.PI * R;

  return (
    <section aria-label="Focus timer" className={cx(className, "p-4")}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Timer size={14} aria-hidden /> Focus
      </h2>
      <div className="flex items-center gap-4">
        <div className="relative grid size-[84px] shrink-0 place-items-center">
          <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="40" cy="40" r={R} fill="none" stroke="var(--border)" strokeWidth="6" />
            <circle cx="40" cy="40" r={R} fill="none" stroke={accent} strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} style={{ transition: "stroke-dashoffset 0.3s linear" }} />
          </svg>
          <span className="text-lg font-semibold tabular-nums" role="timer" aria-live="off">
            {mm}:{ss}
          </span>
        </div>
        <div className="grid flex-1 gap-2">
          <div className="flex gap-1" role="group" aria-label="Minutes">
            {PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={minutes === m}
                disabled={endsAt !== null}
                onClick={() => (setMinutes(m), setLeft(m * 60))}
                className={cx("h-7 flex-1 rounded-md text-xs tabular-nums transition-colors disabled:opacity-50", minutes === m ? "font-semibold text-white" : "bg-sunken text-ink-2 hover:text-ink")}
                style={minutes === m ? ({ background: accent } as CSSProperties) : undefined}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {endsAt === null ? (
              <Button size="sm" variant="primary" className="flex-1" icon={<Play size={13} aria-hidden />} onClick={() => (askToNotify(), setEndsAt(Date.now() + (left || total) * 1000), left || setLeft(total))}>
                {left < total && left > 0 ? "Resume" : "Start"}
              </Button>
            ) : (
              <Button size="sm" className="flex-1" icon={<Pause size={13} aria-hidden />} onClick={() => setEndsAt(null)}>
                Pause
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={<RotateCcw size={13} aria-hidden />} aria-label="Reset" onClick={() => (setEndsAt(null), setLeft(total))} />
          </div>
        </div>
      </div>
    </section>
  );
}
