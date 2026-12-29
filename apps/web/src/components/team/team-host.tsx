"use client";

import type { FileRecord } from "@crate/file-core";
import { useEffect, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { fileActive, folderHidden, folderMap } from "@/lib/library/ops";
import { say, type Notice } from "@/lib/notices";
import { addDays, dayKey } from "@/lib/planner/model";
import { fileHref } from "@/lib/places";
import { onTeams, put, putFile, setTeams, teamsNow, type OpenFolder, type TeamView } from "@/lib/team/hub";
import { isQuiet, mondayOf, nameOf } from "@/lib/team/model";
import { teamNews } from "@/lib/team/news";
import { getFile, giveFile, wantSchema } from "@/lib/team/pass";
import { planSync, wasOf, type Link, type Row } from "@/lib/team/sync-plan";
import { factsOf } from "./report";
import { makePlace, noPlace, passing, useMyName, useTeams, type Place } from "./use-teams";

/** A file someone else has is asked for again after this long, when nobody answered. */
const AGAIN = 30_000;
/** A copy that isn't in the library may still be on its way from this person's other device. */
const ARRIVING = 5 * 60_000;

/** Today's list from one team: a Yes to give, tasks that are late or due, the week's report for its owner. */
function wantsOf(t: TeamView, me: string): Notice[] {
  const today = dayKey(new Date());
  const go = (v: string) => `/app/team/?${new URLSearchParams({ team: t.id, v }).toString()}`;
  const out: Notice[] = [];
  for (const a of t.data.approvals) {
    if (a.closed) continue;
    if (a.to.includes(me) && !a.answers[me]) out.push({ id: `team:ask:${a.id}:${a.file.sha.slice(0, 8)}`, tone: "soon", about: "work", title: `${nameOf(t.data, a.by)} asks for a Yes: ${a.title}`, note: t.data.name, href: go("approvals") });
    if (a.by === me && a.at > Date.now() - 14 * 86_400_000)
      for (const [id, r] of Object.entries(a.answers)) if (t.signed.has(`${a.id}:${id}`) && r.at > Date.now() - 2 * 86_400_000) out.push({ id: `team:said:${a.id}:${id}`, tone: r.yes ? "good" : "bad", about: "work", title: `${nameOf(t.data, id)} said ${r.yes ? "Yes" : "No"}: ${a.title}`, note: r.note || t.data.name, href: go("approvals"), since: r.at });
  }
  const mine = t.data.tasks.filter((x) => x.who === me && x.done === null && x.date && x.date <= today);
  for (const x of mine.slice(0, 5)) out.push({ id: `team:task:${x.id}:${x.date}`, tone: x.date! < today ? "bad" : "soon", about: "tasks", title: x.date! < today ? `Late: ${x.title}` : `Today: ${x.title}`, note: t.data.name, href: go("tasks") });
  const last = addDays(mondayOf(today), -7);
  if (t.data.owner === me && t.data.people.length > 1 && !t.data.reports.some((r) => r.from === last) && !isQuiet(factsOf({ team: t }, last))) out.push({ id: `team:report:${t.id}:${last}`, tone: "soon", about: "work", title: "Last week's report is ready to write", note: t.data.name, href: go("report") });
  return out;
}

/**
 * Keeps the teams connected while Crate is open, and each team folder the same on every device: what
 * you add or change goes to the others, what they add comes here, straight from one device to another.
 */
export default function TeamHost() {
  const lib = useLibrary();
  const store = useTeams();
  const mine = useMyName();
  const now = useRef({ lib, store, mine });
  useEffect(() => {
    now.current = { lib, store, mine };
  });
  const { me, teams } = store;
  const ready = lib.status.state === "ready" && teams !== null;
  // Which rooms to be in. File bookkeeping changes far more often than this.
  const rooms = JSON.stringify([me?.id, teams?.map((t) => [t.id, t.room.room])]);

  useEffect(() => {
    if (!ready) return;
    void setTeams(me, teams ?? [], (id, room) => void now.current.store.edit(id, (t) => ({ ...t, room })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, rooms]);

  // The team's own list of people says who you are, also after you change your name.
  useEffect(() => {
    if (!me) return;
    const tell = () => {
      for (const t of teamsNow()) {
        if (!t.loaded || t.state === "out") continue;
        const p = t.data.people.find((x) => x.id === me.id);
        const name = mine.name || p?.name || "Someone";
        if (p && p.name === name && p.color === mine.color) continue;
        put(t.id, "people", me.id, { phone: "", joined: Date.now(), left: false, ...p, id: me.id, pub: me.pub, name, color: mine.color });
      }
    };
    tell();
    return onTeams(tell);
  }, [me, mine.name, mine.color]);

  // What the teams want from this person now, for the bell and Home.
  useEffect(() => {
    if (!me) return teamNews.set([]);
    const tell = () => teamNews.set(teamsNow().flatMap((t) => (t.state === "out" ? [] : wantsOf(t, me.id))));
    tell();
    const every = setInterval(tell, 10 * 60_000);
    const off = onTeams(tell);
    return () => {
      off();
      clearInterval(every);
    };
  }, [me]);

  // Only one tab moves files.
  const [first, setFirst] = useState(false);
  const any = Boolean(teams?.length);
  useEffect(() => {
    if (!ready || !any) return;
    if (!navigator.locks) {
      setFirst(true); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const ctl = new AbortController();
    void navigator.locks
      .request("crate-team", { signal: ctl.signal }, () => {
        if (ctl.signal.aborted) return;
        setFirst(true);
        return held;
      })
      .catch(() => undefined);
    return () => {
      ctl.abort();
      release();
      setFirst(false);
    };
  }, [ready, any]);

  useEffect(() => {
    if (!first || !me) return;
    let stopped = false;
    const asked = new Map<string, number>();
    const missing = new Map<string, number>();
    const given = new Set<string>();
    let giving = 0;

    const folderFor = async (t: TeamView, f: OpenFolder): Promise<string | null> => {
      const rec = now.current.store.teams?.find((x) => x.id === t.id);
      if (!rec) return null;
      const has = (id: string | null) => {
        const s = now.current.lib.snapshot;
        return id !== null && s.folders.some((d) => d.id === id) && !folderHidden(folderMap(s.folders), id);
      };
      const place = rec.folders[f.id];
      if (place && has(place.local)) return place.local;
      // Thrown away by this person: it isn't made again behind their back.
      if (place?.local) {
        await now.current.store.editPlace(t.id, f.id, (p) => ({ ...p, local: null, off: true, links: {} }));
        return null;
      }
      const made = await makePlace(now.current.lib, now.current.store, { id: t.id, name: t.data.name }, f).catch(() => null);
      await new Promise((r) => setTimeout(r, 80));
      return made;
    };

    const syncOne = async (t: TeamView, f: OpenFolder): Promise<boolean> => {
      const place = now.current.store.teams?.find((x) => x.id === t.id)?.folders[f.id] ?? noPlace;
      if (place.off || !f.name || !(f.p.synced || f.rows.length)) return false;
      if (!f.rows.length && !place.local) return false; // nothing in it yet: no empty folder appears
      const local = await folderFor(t, f);
      if (!local) return false;
      const { snapshot } = now.current.lib;
      const fm = folderMap(snapshot.folders);
      const files = new Map(snapshot.files.filter((x) => x.folderId === local && fileActive(fm, x)).map((x) => [x.id, x]));
      const links: Record<string, Link> = {};
      for (const [k, l] of Object.entries(place.links)) {
        if (!snapshot.files.some((x) => x.id === l.fileId)) {
          const since = missing.get(l.fileId) ?? Date.now();
          missing.set(l.fileId, since);
          if (Date.now() - since < ARRIVING) continue;
        }
        links[k] = l;
      }
      const wait = new Set(Object.keys(place.links).filter((k) => !links[k]));
      const steps = planSync(f.rows.filter((r) => !wait.has(r.key)), links, place.skip, [...files.values()].map((x) => ({ id: x.id, name: x.name, sha: x.sha256, size: x.size })));
      const set: Record<string, Link | null> = {};
      const skip: string[] = [];
      let again = false;
      for (const s of steps) {
        if (stopped) break;
        const rec = "file" in s && s.file ? (files.get(s.file.id) as FileRecord) : null;
        const at = Date.now();
        try {
          if (s.do === "add") {
            const row: Row = { key: crypto.randomUUID(), name: rec!.name, sha: rec!.sha256!, size: rec!.size, at, by: me.id, first: at, from: me.id, gone: false };
            putFile(t.id, f.id, row);
            set[row.key] = { fileId: rec!.id, sha: row.sha, name: row.name, mine: true };
          } else if (s.do === "link" || s.do === "agree") set[s.row.key] = { fileId: rec!.id, sha: s.row.sha, name: s.row.name };
          else if (s.do === "tell") {
            putFile(t.id, f.id, { ...s.row, sha: rec!.sha256!, size: rec!.size, at, by: me.id, was: wasOf(s.row) });
            set[s.row.key] = { fileId: rec!.id, sha: rec!.sha256!, name: rec!.name, mine: true };
          } else if (s.do === "renameThere") {
            putFile(t.id, f.id, { ...s.row, name: rec!.name });
            set[s.row.key] = { ...place.links[s.row.key]!, name: rec!.name };
          } else if (s.do === "renameHere") {
            await now.current.lib.rename({ type: "file", file: rec! }, s.row.name);
            // Whatever it could be called here, both agree on it now.
            const got = now.current.lib.snapshot.files.find((x) => x.id === rec!.id)?.name ?? s.row.name;
            set[s.row.key] = { ...place.links[s.row.key]!, name: got };
          } else if (s.do === "keepMine") {
            const bytes = await now.current.lib.getBytes(rec!);
            const dot = rec!.name.lastIndexOf(".");
            const who = now.current.mine.name || "me";
            if (!bytes) continue;
            const copy = await now.current.lib.createFile(dot > 0 ? `${rec!.name.slice(0, dot)} (${who}'s copy)${rec!.name.slice(dot)}` : `${rec!.name} (${who}'s copy)`, local, bytes);
            set[s.row.key] = { ...place.links[s.row.key]!, sha: rec!.sha256!, mine: false };
            say({ id: `team:both:${s.row.key}:${s.row.sha}`, tone: "soon", about: "files", title: `You and ${nameOf(t.data, s.row.by)} both changed “${rec!.name}”`, note: `Yours is kept as “${copy.name}”.`, href: fileHref(copy.id) });
            again = true;
          } else if (s.do === "trash") {
            await now.current.lib.trash([{ type: "file", file: rec! }]);
            set[s.row.key] = null;
            say({ id: `team:gone:${s.row.key}`, tone: "soon", about: "files", title: `${nameOf(t.data, s.row.by)} took “${rec!.name}” out of ${f.name}`, note: "Your copy is in Trash.", href: "/app/trash/" });
          } else if (s.do === "forget") {
            set[s.key] = null;
            if (s.skip) skip.push(s.key);
          } else if (s.do === "get") {
            // One at a time, and only while someone else is there to ask.
            if (f.p.peers < 2 || f.p.status !== "live" || at - (asked.get(s.row.sha) ?? 0) < AGAIN) {
              passing.set((p) => (s.row.sha in p ? p : { ...p, [s.row.sha]: null }));
              continue;
            }
            asked.set(s.row.sha, at);
            const blob = await getFile(f.room.relay, s.row.sha, (w) => f.p.awareness.setLocalStateField("want", w), (n) => passing.set((p) => ({ ...p, [s.row.sha]: n })));
            passing.set(({ [s.row.sha]: _, ...rest }) => (blob ? rest : { ...rest, [s.row.sha]: null }));
            if (!blob || stopped) continue;
            const { lib } = now.current;
            const mineNow = rec ? lib.snapshot.files.find((x) => x.id === rec.id) : null;
            // Changed or thrown away while it travelled: decided again on the next round.
            if (rec && (!mineNow || mineNow.trashedAt !== null || mineNow.sha256 !== rec.sha256)) continue;
            const kept = mineNow ? await lib.saveContent(mineNow, blob, mineNow.modifiedAt) : await lib.createFile(s.row.name, local, new File([blob], s.row.name));
            set[s.row.key] = { fileId: kept.id, sha: s.row.sha, name: kept.name === s.row.name ? s.row.name : kept.name };
            say({ id: `file:${kept.id}`, tone: "good", about: "files", title: `${nameOf(t.data, s.row.by)} ${rec ? "changed" : "added"} “${s.row.name}”`, note: `${t.data.name}, ${f.name}`, href: fileHref(kept.id), quiet: true }, [kept.id]);
            again = true;
          }
        } catch {
          // Left as it was; the next round tries again.
        }
      }
      if (Object.keys(set).length || skip.length)
        await now.current.store.editPlace(t.id, f.id, (p): Place => {
          const next = { ...p.links };
          for (const [k, l] of Object.entries(set)) {
            if (l) next[k] = l;
            else delete next[k];
          }
          return { ...p, links: next, skip: [...new Set([...p.skip, ...skip])] };
        });
      return again;
    };

    const give = () => {
      for (const t of teamsNow())
        for (const f of t.folders)
          for (const [id, s] of f.p.awareness.getStates()) {
            const w = wantSchema.safeParse((s as { want?: unknown }).want);
            if (id === f.p.doc.clientID || !w.success || given.has(w.data.room.room) || giving >= 2) continue;
            const place = now.current.store.teams?.find((x) => x.id === t.id)?.folders[f.id];
            // Only a file that's in this very folder is ever handed out.
            const link = Object.values(place?.links ?? {}).find((l) => l.sha === w.data.sha);
            const file = link && now.current.lib.snapshot.files.find((x) => x.id === link.fileId && x.sha256 === w.data.sha && x.folderId === place!.local);
            if (!file) continue;
            given.add(w.data.room.room);
            giving++;
            void giveFile(w.data, me.id, () => now.current.lib.getBytes(file))
              .catch(() => false)
              .finally(() => {
                giving--;
                give();
              });
          }
    };

    let timer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    let more = false;
    const round = async () => {
      if (busy) return void (more = true);
      busy = true;
      more = false;
      try {
        for (const t of teamsNow()) {
          if (t.state === "out") continue;
          for (const f of t.folders) if (!stopped && (await syncOne(t, f))) more = true;
        }
      } finally {
        busy = false;
        if (more && !stopped) soon(400);
      }
    };
    const soon = (ms = 700) => {
      give();
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void round();
      }, ms);
    };
    wake.current = soon;
    soon();
    const off = onTeams(() => soon());
    const every = setInterval(() => soon(), AGAIN + 2000);
    return () => {
      stopped = true;
      off();
      clearInterval(every);
      if (timer) clearTimeout(timer);
      wake.current = null;
    };
  }, [first, me]);

  const wake = useRef<((ms?: number) => void) | null>(null);
  useEffect(() => wake.current?.(), [lib.snapshot, teams]);

  return null;
}
