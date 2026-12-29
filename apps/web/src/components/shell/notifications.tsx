"use client";

import { Button, cx, IconButton, Segmented } from "@crate/ui";
import { BriefcaseBusiness, AlarmClock, ArrowDownToLine, Bell, CalendarClock, ChevronRight, Cloud, DatabaseBackup, FileText, ListTodo, Package, Wallet } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { showUpdate, useUpdate } from "@/lib/desktop/updates";
import { useOnDesktop } from "@/lib/desktop/native";
import { useT, type T } from "@/lib/i18n";
import { clearNotices, labelShown, newsKey, readNotices, worst, type About, type Notice, type Tone } from "@/lib/notices";
import { firstVisit, WHATS_NEW } from "@/lib/whats-new";
import { useShell } from "./shell-context";
import { useNotices } from "./use-notices";

const EVERY = 30 * 60_000;
const LABEL_MS = 6000;

async function buildNow(): Promise<string | null> {
  try {
    // Not /crate-build.json: Vercel doesn't publish files added after the build (scripts/vercel-build.mjs).
    const r = await fetch("/app-update/manifest.json", { cache: "no-store" });
    const v = r.ok ? ((await r.json()) as { version?: unknown }).version : null;
    return typeof v === "string" ? v : null;
  } catch {
    return null; // offline, or a development build
  }
}

/** True once the website has a newer Crate than the one this page is running. The Mac app has its own updates. */
function useNewerBuild(off: boolean): boolean {
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (off) return;
    let mine: string | null = null;
    let last = 0;
    const look = async () => {
      last = Date.now();
      const v = await buildNow();
      if (!v) return;
      if (mine === null) mine = v;
      else if (v !== mine) setNewer(true);
    };
    void look();
    const timer = window.setInterval(() => void look(), EVERY);
    const focus = () => Date.now() - last > EVERY / 3 && void look();
    window.addEventListener("focus", focus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [off]);
  return newer;
}

const ICONS: Record<About, typeof Bell> = { files: FileText, sync: Cloud, backup: DatabaseBackup, reminder: AlarmClock, date: CalendarClock, tasks: ListTodo, money: Wallet, work: BriefcaseBusiness, update: ArrowDownToLine, crate: Package };
/** What each one is about, on the notice itself. */
function aboutLabel(t: T, about: About): string {
  switch (about) {
    case "files":
      return t("Files");
    case "sync":
      return t("Sync");
    case "backup":
      return t("Backup");
    case "reminder":
      return t("Reminder");
    case "date":
      return t("Date in a file");
    case "tasks":
      return t("Plan");
    case "money":
      return t("Money");
    case "work":
      return t("Work");
    case "update":
      return t("Update");
    case "crate":
      return t("New in Crate");
  }
}
/** What the colours mean, as the headings of the list. */
function toneLabel(t: T, tone: Tone): string {
  return tone === "bad" ? t("Needs you") : tone === "soon" ? t("Coming up") : t("New and updated");
}
const TONES: Tone[] = ["bad", "soon", "good"];

function ago(at: number, now: number, lang: string): string {
  const minutes = Math.round((now - at) / 60_000);
  const f = new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" });
  if (minutes < 1) return f.format(0, "second");
  if (minutes < 60) return f.format(-minutes, "minute");
  if (minutes < 24 * 60) return f.format(-Math.round(minutes / 60), "hour");
  return f.format(-Math.round(minutes / 1440), "day");
}

function Row({ n, isNew, now, onOpen, action }: { n: Notice; isNew: boolean; now: number; onOpen: () => void; action?: { label: string; run: () => void } }) {
  const t = useT();
  const { prefs } = useShell();
  const Icon = ICONS[n.about] ?? Bell;
  return (
    <li className="relative">
      <button type="button" onClick={action ? action.run : onOpen} className="group flex w-full items-start gap-3 rounded-md px-2.5 py-2.5 text-left outline-none transition-colors hover:bg-hover focus-visible:shadow-focus">
        <span data-tone={n.tone} aria-hidden className="crate-tone-chip mt-px grid size-8 shrink-0 place-items-center rounded-md">
          <Icon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-xs">
            <span data-tone={n.tone} className="crate-tone-text font-medium">
              {aboutLabel(t, n.about)}
            </span>
            {n.at ? <span className="text-ink-3">{ago(n.at, now, prefs.language)}</span> : null}
            {isNew ? (
              <>
                <span aria-hidden data-tone={n.tone} className="crate-tone-dot ml-auto size-2 shrink-0 rounded-full" />
                <span className="sr-only">{t("New")}</span>
              </>
            ) : null}
          </span>
          <span className="mt-0.5 block text-sm font-medium text-ink [overflow-wrap:anywhere]">{n.title}</span>
          {n.note ? <span className="mt-0.5 line-clamp-3 text-sm text-ink-2 [overflow-wrap:anywhere]">{n.note}</span> : null}
        </span>
        {action ? (
          <span className="mt-1.5 shrink-0 rounded-sm bg-accent px-2.5 py-1 text-xs font-medium text-accent-ink">{action.label}</span>
        ) : n.href || n.about === "crate" ? (
          <ChevronRight size={15} aria-hidden className="mt-2 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
        ) : null}
      </button>
    </li>
  );
}

/** Everything added to Crate, newest first. */
function Releases({ onGo }: { onGo: (href: string) => void }) {
  const t = useT();
  return WHATS_NEW.map((r) => (
    <section key={r.id} className="border-b border-line-subtle px-4 py-3 last:border-0">
      <h3 className="text-xs text-ink-3">{new Date(`${(r.on ?? r.id).slice(0, 10)}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</h3>
      <ul className="mt-2 flex flex-col gap-2.5">
        {r.items.map((i) => (
          <li key={i.title}>
            <p className="text-sm font-medium text-ink">{i.title}</p>
            <p className="text-sm text-ink-2">
              {i.note}{" "}
              {i.href ? (
                <button type="button" onClick={() => onGo(i.href!)} className="rounded-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
                  {t("Open")}
                </button>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  ));
}

/**
 * The bell. It takes the colour of the most serious thing it has to say (red needs you, yellow is coming
 * up, green is good news) with how many are new, and says what it's about beside it, once. The list
 * groups them the same way.
 */
export function NotificationBell() {
  const t = useT();
  const { navigate } = useShell();
  const desktop = useOnDesktop();
  const { update } = useUpdate();
  const newer = useNewerBuild(desktop);
  const { list, fresh, told, ready } = useNotices(newer || !!update);
  const [label, setLabel] = useState<{ text: string; tone: Tone } | null>(null);
  const [out, setOut] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"you" | "crate">("you");
  /** What was new when the list was opened: marked in it until it's closed. */
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(0);
  const host = useRef<HTMLDivElement>(null);

  // Nothing until it has all been looked up, so the bell doesn't light for something already read.
  const news = useMemo(() => (ready ? list.filter((n) => fresh.has(newsKey(n))) : []), [ready, list, fresh]);
  const count = open ? 0 : news.length;
  const tone = open ? null : worst(news);

  // Nothing is "new" to someone on their first visit.
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current || !ready) return;
    checked.current = true;
    if (firstVisit()) readNotices(list.filter((n) => n.about === "crate"));
  }, [ready, list]);

  // What it's about slides out beside the bell, once for each thing that hasn't been said another way.
  useEffect(() => {
    if (!ready || open) return;
    const waiting = news.filter((n) => !told.has(newsKey(n)));
    if (!waiting.length) return;
    const say = waiting.find((n) => !n.quiet);
    const show = window.setTimeout(() => {
      labelShown(waiting);
      if (!say) return;
      setLabel({ text: say.title, tone: say.tone });
      setOut(true);
    }, 1500);
    return () => window.clearTimeout(show);
  }, [news, told, ready, open]);
  useEffect(() => {
    if (!out) return;
    const hide = window.setTimeout(() => setOut(false), LABEL_MS);
    return () => window.clearTimeout(hide);
  }, [out, label]);

  // While it's open, whatever comes in is read as it comes.
  useEffect(() => {
    if (open && news.length) readNotices(news);
  }, [open, news]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !host.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      host.current?.querySelector<HTMLElement>("[data-bell]")?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = () => {
    setOut(false);
    if (!open) {
      setMarked(fresh);
      setNow(Date.now());
      setView("you");
    }
    setOpen(!open);
  };
  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };
  const actionOf = (n: Notice) => {
    if (n.id !== "version") return undefined;
    return update ? { label: t("Update"), run: () => (setOpen(false), showUpdate(true)) } : { label: t("Refresh"), run: () => window.location.reload() };
  };

  return (
    <div ref={host} className="relative flex items-center">
      <button type="button" tabIndex={-1} aria-hidden={!out} onClick={toggle} data-tone={label?.tone} className={cx("crate-news-label crate-tone-fill rounded-full text-xs font-medium outline-none", out && "is-out")}>
        <span className="block truncate px-2.5">{label?.text}</span>
      </button>
      <IconButton data-bell="" data-tone={tone ?? undefined} label={count ? t("Notifications: {n} new", { n: count }) : t("Notifications")} aria-expanded={open} aria-haspopup="dialog" onClick={toggle} className={cx("relative", tone && "crate-bell")}>
        <Bell size={16} aria-hidden className={cx("origin-top", out && "crate-news-ring")} />
        {tone ? (
          <span aria-hidden data-tone={tone} className={cx("crate-tone-fill absolute rounded-full ring-2 ring-[color:var(--bg-surface)]", count ? "-right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center px-1 text-[10px] font-semibold leading-none tabular-nums" : "right-1 top-1 size-2")}>
            {count > 9 ? "9+" : count || null}
          </span>
        ) : null}
      </IconButton>
      {open ? (
        <div role="dialog" aria-label={t("Notifications")} className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-overlay)] flex max-h-[min(620px,78vh)] w-[min(392px,calc(100vw-24px))] flex-col overflow-hidden rounded-lg bg-raised shadow-2 max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(var(--titlebar-h)+4px)] max-sm:w-auto">
          <div className="flex shrink-0 items-center gap-2 border-b border-line-subtle py-2.5 pl-4 pr-3">
            <h2 className="min-w-0 flex-1 truncate text-md font-semibold">{t("Notifications")}</h2>
            <Segmented
              label={t("Notifications")}
              value={view}
              onValueChange={setView}
              options={[
                { value: "you", label: t("For you") },
                { value: "crate", label: t("What's new") },
              ]}
            />
          </div>
          <div className="min-h-0 overflow-y-auto">
            {view === "crate" ? (
              <Releases onGo={go} />
            ) : list.length ? (
              <div className="p-1.5">
                {TONES.map((tone) => {
                  const some = list.filter((n) => n.tone === tone);
                  if (!some.length) return null;
                  return (
                    <section key={tone} className="pb-1.5 last:pb-0">
                      <div className="flex h-8 items-center gap-2 px-2.5">
                        {some.some((n) => marked.has(newsKey(n)) || fresh.has(newsKey(n))) ? <span aria-hidden data-tone={tone} className="crate-tone-dot size-2 rounded-full" /> : null}
                        <h3 className="flex-1 text-xs font-medium text-ink-2">
                          {toneLabel(t, tone)} <span className="tabular-nums text-ink-3">{some.length}</span>
                        </h3>
                        {some.some((n) => n.at) ? (
                          <Button size="xs" variant="ghost" onClick={() => clearNotices(tone)}>
                            {t("Clear")}
                          </Button>
                        ) : null}
                      </div>
                      <ul>
                        {some.map((n) => (
                          <Row key={n.id} n={n} now={now} isNew={marked.has(newsKey(n)) || fresh.has(newsKey(n))} onOpen={() => (n.about === "crate" ? setView("crate") : n.href ? go(n.href) : undefined)} {...(actionOf(n) ? { action: actionOf(n)! } : {})} />
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="px-6 py-10 text-center">
                <Bell size={20} aria-hidden className="mx-auto text-ink-3" />
                <p className="mt-3 text-sm font-medium text-ink">{t("Nothing new")}</p>
                <p className="mx-auto mt-1 max-w-[30ch] text-pretty text-sm text-ink-2">{t("Files that come in or change, reminders and anything that needs you show here.")}</p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
