"use client";

import { splitName } from "@crate/file-core";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBackup, useBackupNeed } from "@/components/backup/backup-context";
import { useFileDates } from "@/components/dates/use-file-dates";
import { useLibrary } from "@/components/library/library-context";
import { useMoney } from "@/components/money/use-money";
import { useClients } from "@/components/work/use-clients";
import { useRenewals } from "@/components/work/use-renewals";
import { useSync, type DriveSyncState } from "@/components/sync/sync-context";
import { onDesktop } from "@/lib/desktop/native";
import { translate, type T } from "@/lib/i18n";
import { among, byTone, forgetGone, newsKey, noNotices, noticesNow, onNotices, someNames, type Notice } from "@/lib/notices";
import { daysTo, monthReport, nearLimit } from "@/lib/money/month";
import { fileHref } from "@/lib/places";
import { addDays, dayKey, isDone, overdue, parseDay, tasksOn, type Task } from "@/lib/planner/model";
import { onPlannerChange, plannerStore } from "@/lib/planner/store";
import { toolHref } from "@/lib/tools/list";
import { teamNews } from "@/lib/team/news";
import { useOnline } from "@/lib/use-online";
import { WHATS_NEW } from "@/lib/whats-new";
import { gotOf, isLate } from "@/lib/work/papers";
import { decideBy, stateOf } from "@/lib/work/renewals";
import { useShell } from "./shell-context";

/** Dates in your files are said this many days ahead, and at most this many of them. */
const AHEAD = 7;
const DATES = 4;
/** A release is worth a line in the list for this long. After that it's only under What's new. */
const RELEASE_DAYS = 10;

const PLANNER = "/app/planner/";
const MONEY = "/app/money/";
const SYNC = "/app/account/#sync-title";
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};
const shortDay = (key: string) => parseDay(key).toLocaleDateString(undefined, { day: "numeric", month: "short" });
/** A day as a number that grows, so a later one counts as news. */
const dayNumber = (key: string) => Number(key.replaceAll("-", ""));

/** The Planner's tasks and today's date, read again when either may have changed. */
function useTasks(): { tasks: Task[]; today: string } | null {
  const [state, setState] = useState<{ tasks: Task[]; today: string } | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => {
      if (document.visibilityState === "hidden") return;
      void plannerStore.allTasks().then(
        (tasks) => live && setState({ tasks, today: dayKey(new Date()) }),
        () => live && setState({ tasks: [], today: dayKey(new Date()) }), // storage blocked
      );
    };
    read();
    const off = onPlannerChange(read);
    const timer = window.setInterval(read, 5 * 60_000);
    window.addEventListener("focus", read);
    return () => {
      live = false;
      off();
      window.clearInterval(timer);
      window.removeEventListener("focus", read);
    };
  }, []);
  return state;
}

const NO_SYNC: { state: DriveSyncState; message: string | null } = { state: "off", message: null };
/** How the last sync that finished went. While one is running it's still that, so a problem doesn't come and go each minute. */
function useSettledSync() {
  const { driveOn, state, message } = useSync();
  const [last, setLast] = useState(NO_SYNC);
  const busy = state === "connecting" || state === "syncing";
  if (!busy && (last.state !== state || last.message !== message)) setLast({ state, message });
  return driveOn ? last : NO_SYNC;
}

/**
 * Everything the bell has to say: what has happened, kept in lib/notices.ts, and what is simply so right
 * now (late tasks, dates that are near, a sync that stopped), which goes away once it's put right.
 */
export function useNotices(version: boolean): { list: Notice[]; fresh: ReadonlySet<string>; told: ReadonlySet<string>; ready: boolean } {
  const lang = useShell().prefs.language;
  const kept = useSyncExternalStore(onNotices, noticesNow, noNotices);
  const planner = useTasks();
  const dates = useFileDates();
  const sync = useSettledSync();
  const online = useOnline();
  const need = useBackupNeed();
  const needs = need?.state ?? null;
  const changed = need?.files ?? 0;
  const { auto } = useBackup().automatic;
  const { entries, settings, show } = useMoney();
  const { clients } = useClients();
  const { list: renewals } = useRenewals();
  const team = teamNews.use();

  const now = useMemo(() => {
    const t: T = (text, vars) => translate(lang, text, vars);
    const out: Notice[] = [];
    const and = t("and");
    const more = (n: number) => t("{n} more", { n });

    if (sync.state === "reconnect") out.push({ id: "sync:reconnect", tone: "bad", about: "sync", title: t("Google Drive sync is paused"), note: t("Reconnect it so your devices stay the same."), href: SYNC, quiet: true });
    else if (sync.state === "error" && online) out.push({ id: "sync:error", tone: "bad", about: "sync", title: t("The last sync didn't finish"), ...(sync.message ? { note: sync.message } : {}), href: SYNC });
    else if (sync.state === "synced" && sync.message) out.push({ id: "sync:left", tone: "bad", about: "sync", title: t("Some files didn't sync"), note: sync.message, href: SYNC, quiet: true });

    if (auto.every !== "off" && auto.problem) out.push({ id: "backup:problem", tone: "bad", about: "backup", title: t("The automatic backup needs a look"), note: auto.problem, href: "/app/settings/storage/", quiet: true });
    else if (needs)
      out.push({
        id: `backup:${needs}`,
        tone: "soon",
        about: "backup",
        title: needs === "stale" ? t("{n} files changed since your last backup", { n: changed }) : onDesktop() ? t("Your files are only on this Mac") : t("Your files are only in this browser"),
        note: t("Turn on Google Drive, or save a backup."),
        href: "/app/settings/storage/",
      });

    if (planner) {
      const { tasks, today } = planner;
      const late = overdue(tasks, today).sort((a, b) => b.date!.localeCompare(a.date!));
      const one = late[0];
      if (one)
        out.push({
          id: "tasks:late",
          tone: "bad",
          about: "tasks",
          title: late.length === 1 ? t("Late: {name}", { name: one.title }) : t("{n} tasks are late", { n: late.length }),
          note: late.length === 1 ? t("It was for {day}.", { day: shortDay(one.date!) }) : someNames(late.map((x) => x.title), more, and),
          href: PLANNER,
          since: dayNumber(one.date!),
        });
      const left = tasksOn(tasks, today).filter((x) => !isDone(x, today));
      const label = (x: Task) => (x.time ? `${x.title} (${clock(x.time)})` : x.title);
      if (left.length)
        out.push({
          id: "tasks:today",
          tone: "soon",
          about: "tasks",
          title: left.length === 1 ? t("Today: {name}", { name: label(left[0]!) }) : t("{n} tasks for today", { n: left.length }),
          ...(left.length === 1 ? {} : { note: someNames(left.map(label), more, and) }),
          href: PLANNER,
          since: dayNumber(today),
        });
    }

    if (planner) {
      const { today } = planner;
      for (const b of settings.bills) {
        const left = daysTo(b.due, today);
        if (left > 1) continue;
        const name = b.amount ? `${b.name}, ${show(b.amount)}` : b.name;
        out.push({ id: `bill:${b.id}:${b.due}`, tone: left < 1 ? "bad" : "soon", about: "money", title: left < 0 ? t("Late: {name}", { name }) : left === 0 ? t("Today: {name}", { name }) : t("Tomorrow: {name}", { name }), note: t("A bill to pay"), href: MONEY, since: left < 0 ? 2 : 1 - left });
      }
      const month = today.slice(0, 7);
      if (settings.limit || Object.values(settings.limits).some(Boolean)) {
        const r = monthReport(entries, month, today, settings.limit, settings.limits);
        for (const [name, spent, limit] of [["", r.spent, settings.limit] as const, ...r.groups.map((g) => [g.name, g.amount, g.limit] as const)]) {
          const near = nearLimit(spent, limit);
          if (near === "fine") continue;
          const of = name || t("this month");
          out.push({ id: `limit:${month}:${name}`, tone: near === "over" ? "bad" : "soon", about: "money", title: near === "over" ? t("Over the limit for {name}", { name: of }) : t("Close to the limit for {name}", { name: of }), note: t("{spent} of {limit}", { spent: show(spent), limit: show(limit) }), href: MONEY, since: near === "over" ? 1 : 0, quiet: true });
        }
      }
    }

    if (planner) {
      const { today } = planner;
      for (const r of renewals ?? []) {
        const s = stateOf(r, today);
        if (s !== "now" && s !== "late") continue;
        const by = decideBy(r)!;
        const [title, note] =
          s === "late"
            ? [t("Too late to give notice: {name}", { name: r.name }), r.auto ? t("It renews on {day}. Ask them today.", { day: shortDay(r.end!) }) : t("It runs until {day}.", { day: shortDay(r.end!) })]
            : r.notice === null
              ? [t("{name} ends on {day}", { name: r.name, day: shortDay(r.end!) }), r.auto ? t("It renews by itself.") : t("Decide what comes next.")]
              : [t("Say no to {name} by {day}", { name: r.name, day: shortDay(by) }), r.auto ? t("Or it renews by itself.") : t("If you don't want to go on.")];
        out.push({ id: `renewal:${r.id}:${r.end}`, tone: s === "late" || by <= today ? "bad" : "soon", about: "work", title, note, href: toolHref("renewals"), since: s === "late" ? 1 : 0 });
      }
      for (const c of clients ?? []) {
        const href = `${toolHref("clients")}&c=${c.id}`;
        const left = t("{got} of {all} so far", { got: gotOf(c), all: c.needs.length });
        if (isLate(c, today)) out.push({ id: `client:late:${c.id}:${c.due}`, tone: "bad", about: "work", title: t("Papers from {name} are late", { name: c.name }), note: left, href });
        // Each file was said as it came in, so this only stands in the list.
        if (c.fresh) out.push({ id: `client:new:${c.id}`, tone: "soon", about: "work", title: c.fresh === 1 ? t("A new paper from {name}", { name: c.name }) : t("{n} new papers from {name}", { n: c.fresh, name: c.name }), note: left, href, since: c.came ?? 0, quiet: true });
      }
    }

    out.push(...team);

    // A paper that's on “Dates that cost money” is told from there.
    const kept = new Set((renewals ?? []).map((r) => r.fileId));
    const near = dates?.filter((d) => !d.hidden && d.left <= AHEAD && !(kept.has(d.file.id) && ["Ends", "Renewal", "Expires"].includes(d.what))) ?? [];
    for (const d of near.slice(0, DATES)) {
      const what = d.left === 0 ? t("Today: {name}", { name: d.what }) : d.left === 1 ? t("Tomorrow: {name}", { name: d.what }) : t("In {n} days: {name}", { n: d.left, name: d.what });
      // News again the day before, and on the day.
      out.push({ id: `date:${d.key}`, tone: d.left === 0 ? "bad" : "soon", about: "date", title: what, note: splitName(d.file.name).base, href: fileHref(d.file.id), since: d.left > 1 ? 0 : 2 - d.left, quiet: d.left <= 1 });
    }
    if (near.length > DATES) out.push({ id: "dates:more", tone: "soon", about: "date", title: t("{n} more dates this week", { n: near.length - DATES }), href: toolHref("dates"), since: near.length, quiet: true });

    if (version) out.push({ id: "version", tone: "good", about: "update", title: t("A new version of Crate is ready") });
    const release = WHATS_NEW[0]!;
    if (planner && planner.today < addDays((release.on ?? release.id).slice(0, 10), RELEASE_DAYS)) out.push({ id: `news:${release.id}`, tone: "good", about: "crate", title: release.title, note: t("See what's new in Crate.") });
    return out;
  }, [lang, planner, dates, sync, online, needs, changed, auto.every, auto.problem, version, entries, settings, show, clients, renewals, team]);

  const ready = planner !== null && dates !== null;
  const list = useMemo(() => [...now, ...kept.list].sort(byTone), [now, kept.list]);

  useEffect(() => {
    if (ready) forgetGone(list);
  }, [list, ready]);

  const { seen, told } = kept;
  const { files } = useLibrary().snapshot;
  return useMemo(() => {
    const read = among(seen);
    const said = among([...told, ...seen]);
    // A file that has been opened since has been seen, however it was opened.
    const opened = new Map(files.map((f) => [`file:${f.id}`, f.openedAt ?? 0]));
    const seenIt = (n: Notice) => read(n) || (n.at !== undefined && (opened.get(n.id) ?? 0) >= n.at);
    return { list, fresh: new Set(list.filter((n) => !seenIt(n)).map(newsKey)), told: new Set(list.filter((n) => said(n) || seenIt(n)).map(newsKey)), ready };
  }, [list, seen, told, ready, files]);
}
