"use client";

import { Button, cx, Dialog, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Segmented, useToast } from "@crate/ui";
import { ArrowLeft, FileCheck2, FolderLock, ListTodo, Loader2, MoreHorizontal, Newspaper, Plus, TriangleAlert, UserPlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LiveFiles } from "@/components/live/team-view";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { describeError } from "@/lib/library/import";
import { relayOrDefault } from "@/lib/live/default-relay";
import { COLOURS } from "@/lib/live/colours";
import type { LiveProvider } from "@/lib/live/provider";
import { hrefParam } from "@/lib/places";
import { lookAt, put, setInfo, startTeam, type TeamView } from "@/lib/team/hub";
import { readTeamLink, type TeamRoom } from "@/lib/team/keys";
import { here, readTeam } from "@/lib/team/model";
import { TeamApprovals } from "./approvals";
import { Face } from "./common";
import { TeamFiles } from "./files";
import { InviteDialog, TeamPeople } from "./people";
import { TeamReport } from "./report";
import { TeamTasks } from "./tasks";
import { useMyName, useTeams, useTeamViews } from "./use-teams";

type Tab = "tasks" | "files" | "approvals" | "report" | "people";
const TABS: { value: Tab; label: string }[] = [
  { value: "tasks", label: "Tasks" },
  { value: "files", label: "Files" },
  { value: "approvals", label: "Approvals" },
  { value: "report", label: "Report" },
  { value: "people", label: "People" },
];

// The shell drops the #fragment soon after the page opens, so it's read as early as possible.
const atLoad = typeof window === "undefined" ? "" : window.location.hash;
let invited = atLoad ? readTeamLink(atLoad) : null;

export function TeamPage() {
  const t = useT();
  const { href, navigate } = useShell();
  const { teams, me, problem } = useTeams();
  const views = useTeamViews();
  const toast = useToast();
  const [link, setLink] = useState<{ room: TeamRoom; owner: string } | null>(null);
  const [making, setMaking] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [naming, setNaming] = useState(false);
  const { remove } = useTeams();
  useEffect(() => {
    const look = () => {
      const found = readTeamLink(window.location.hash) ?? invited;
      invited = null;
      if (found) setLink(found);
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);

  const at = hrefParam(href, "v");
  const chosen = hrefParam(href, "team");
  const team = views.find((v) => v.id === chosen) ?? views[0] ?? null;
  const go = (v: string, id = team?.id) => navigate(`/app/team/?${new URLSearchParams({ ...(id ? { team: id } : {}), v }).toString()}`);
  const tab: Tab = TABS.some((x) => x.value === at) ? (at as Tab) : "tasks";

  if (problem) return <AppPage title={t("Team")}><p role="alert" className="text-sm text-danger">{problem}</p></AppPage>;
  if (link) return <Join link={link} onDone={(id) => (setLink(null), id ? go("tasks", id) : undefined)} />;
  if (teams === null || (teams.length > 0 && !team)) return <AppPage title={t("Team")}><p role="status" className="text-sm text-ink-3">Opening…</p></AppPage>;

  if (at === "live" || (!team && at !== null && at !== "tasks"))
    return (
      <AppPage
        title="Live files"
        description="Edit one document, sheet or PDF together at the same moment. People join with a link."
        actions={
          <Button variant="ghost" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => go("tasks")}>
            Team
          </Button>
        }
      >
        <LiveFiles />
      </AppPage>
    );

  const dialogs = (
    <>
      {making ? <Start onClose={() => setMaking(false)} onMade={(id) => (setMaking(false), go("files", id))} /> : null}
      {pasting ? <Paste onClose={() => setPasting(false)} onLink={(l) => (setPasting(false), setLink(l))} /> : null}
      {naming && team ? <Rename name={team.data.name} onClose={() => setNaming(false)} onSave={(n) => (setNaming(false), setInfo(team.id, "name", n))} /> : null}
      {inviting && team && me ? <InviteDialog team={team} me={me} onClose={() => setInviting(false)} /> : null}
    </>
  );

  if (!team || !me)
    return (
      <AppPage
        title={t("Team")}
        description="One place for your team's files, tasks and approvals. No team server and no accounts to make: people join with a link."
        actions={
          <Button variant="ghost" onClick={() => go("live")}>
            Live files
          </Button>
        }
      >
        <div className="rounded-2xl bg-surface p-6 shadow-1 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-2">
            {(
              [
                [FolderLock, "Team folders", "In everyone's Files, always the same. You choose who sees each one."],
                [ListTodo, "Who does what", "Each person sees their own list. You see what's late and who has too much."],
                [FileCheck2, "Approvals", "Send a bill for a Yes or a No. Crate checks its totals and dates first."],
                [Newspaper, "Monday report", "The week, written from finished tasks and changed files, for you to edit."],
              ] as const
            ).map(([Icon, title, note]) => (
              <div key={title} className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
                  <Icon size={19} aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink">{title}</span>
                  <span className="mt-0.5 block text-sm text-ink-2">{note}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <Button variant="primary" size="lg" icon={<Plus size={15} aria-hidden />} onClick={() => setMaking(true)}>
              Start a team
            </Button>
            <Button size="lg" onClick={() => setPasting(true)}>
              I have an invite
            </Button>
          </div>
        </div>
        {dialogs}
      </AppPage>
    );

  const props = { team, me };
  const waiting = team.data.approvals.filter((a) => !a.closed && a.to.includes(me.id) && !a.answers[me.id]).length;
  return (
    <AppPage
      title={team.data.name}
      heading={
        <span className="flex flex-wrap items-center gap-3">
          <h2 data-ui="title" className="text-xl font-semibold tracking-[-0.022em] text-ink">{team.data.name}</h2>
          <span className="flex -space-x-1.5">
            {here(team.data).slice(0, 6).map((p) => (
              <Face key={p.id} person={p} online={team.online.has(p.id)} size={26} />
            ))}
          </span>
        </span>
      }
      description={<State team={team} />}
      actions={
        <>
          {team.state === "out" ? null : (
            <Button icon={<UserPlus size={14} aria-hidden />} onClick={() => setInviting(true)}>
              Invite
            </Button>
          )}
          <Menu>
            <MenuTrigger asChild>
              <IconButton label="More for this team">
                <MoreHorizontal size={16} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end">
              {views.length > 1
                ? views.map((v) => (
                    <MenuItem key={v.id} onSelect={() => go(tab, v.id)}>
                      {v.id === team.id ? `${v.data.name} (open)` : v.data.name}
                    </MenuItem>
                  ))
                : null}
              {views.length > 1 ? <MenuSeparator /> : null}
              {team.data.owner === me.id ? (
                <MenuItem onSelect={() => setNaming(true)}>Rename…</MenuItem>
              ) : null}
              <MenuItem onSelect={() => setMaking(true)}>Start another team</MenuItem>
              <MenuItem onSelect={() => setPasting(true)}>I have an invite</MenuItem>
              <MenuItem onSelect={() => go("live")}>Live files</MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  const mine = team.data.people.find((p) => p.id === me.id);
                  if (mine && team.state !== "out") put(team.id, "people", me.id, { ...mine, left: true });
                  // A moment for the others to hear it.
                  setTimeout(() => void remove(team.id), 900);
                  toast.show({ message: `You left ${team.data.name}. Your copies of its files are still in Files.`, duration: 7000 });
                }}
              >
                Leave this team
              </MenuItem>
            </MenuContent>
          </Menu>
        </>
      }
    >
      {team.state === "out" ? (
        <p className="rounded-xl bg-surface p-5 text-sm text-ink-2 shadow-1">The owner took you out of this team, so nothing new arrives. The files you already have are still in your Files.</p>
      ) : (
        <>
          <div className="mb-5 max-w-full overflow-x-auto [scrollbar-width:none]">
            <Segmented label="Part of the team" value={tab} onValueChange={(v) => go(v)} options={TABS.map((x) => (x.value === "approvals" && waiting ? { ...x, label: `Approvals ${waiting}` } : x))} />
          </div>
          {tab === "tasks" ? <TeamTasks key={team.id} {...props} /> : tab === "files" ? <TeamFiles key={team.id} {...props} /> : tab === "approvals" ? <TeamApprovals key={team.id} {...props} /> : tab === "report" ? <TeamReport key={team.id} {...props} /> : <TeamPeople key={team.id} {...props} onInvite={() => setInviting(true)} />}
        </>
      )}
      {dialogs}
    </AppPage>
  );
}

function State({ team }: { team: TeamView }) {
  const others = here(team.data).filter((p) => team.online.has(p.id)).length;
  const words = team.state === "live" ? (others > 1 ? `${others} people have Crate open` : "Up to date. Nobody else has Crate open now") : team.state === "out" ? "You're not in this team any more" : team.state === "connecting" ? "Connecting…" : "Offline. What you change is sent when you're back";
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={cx("size-2 rounded-full", team.state === "live" ? "bg-ok" : "bg-ink-3")} /> {words}
    </span>
  );
}

function Start({ onMade, onClose }: { onMade: (id: string) => void; onClose: () => void }) {
  const { identity, put: keep } = useTeams();
  const { prefs, setPrefs } = useShell();
  const mine = useMyName();
  const [name, setName] = useState("");
  const [who, setWho] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const relay = relayOrDefault(prefs.relayUrl);
  const my = (who ?? mine.name).trim();
  const make = async () => {
    setBusy(true);
    try {
      const me = await identity();
      const ref = await startTeam(me, relay, name.trim(), { name: my, color: mine.color, phone: "" });
      if (my !== mine.name) setPrefs({ liveName: my });
      await keep({ ...ref, name: name.trim(), local: null, folders: {} });
      onMade(ref.id);
    } catch (e) {
      setProblem(describeError(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Start a team"
      width={420}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !name.trim() || !my || !relay} onClick={() => void make()}>
            Start
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block text-sm font-medium text-ink">
          Name of the team
          <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Kiran Books" className={cx(inputClass, "mt-1 w-full font-normal")} />
        </label>
        <label className="block text-sm font-medium text-ink">
          Your name
          <input value={who ?? mine.name} maxLength={60} onChange={(e) => setWho(e.target.value)} className={cx(inputClass, "mt-1 w-full font-normal")} />
        </label>
        {relay ? null : <p className="text-sm text-danger">Set a relay under Live files first.</p>}
        {problem ? (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

function Paste({ onLink, onClose }: { onLink: (l: { room: TeamRoom; owner: string }) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const link = text.trim() ? readTeamLink(/\S*#t1\.\S+/.exec(text)?.[0] ?? text) : null;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Join a team"
      width={420}
      footer={
        <Button variant="primary" disabled={!link} onClick={() => link && onLink(link)}>
          Go on
        </Button>
      }
    >
      <textarea autoFocus rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Invite link" placeholder="Paste the invite link" className={cx(inputClass, "h-auto w-full resize-none break-all py-2")} />
      {text.trim() && !link ? <p className="mt-2 text-sm text-danger">That isn&apos;t a whole invite link. It ends with a long code after #.</p> : null}
    </Dialog>
  );
}

function Rename({ name, onSave, onClose }: { name: string; onSave: (name: string) => void; onClose: () => void }) {
  const [n, setN] = useState(name);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Rename the team"
      width={400}
      footer={
        <Button variant="primary" disabled={!n.trim()} onClick={() => onSave(n.trim())}>
          Rename
        </Button>
      }
    >
      <input autoFocus value={n} maxLength={80} onChange={(e) => setN(e.target.value)} aria-label="Name of the team" className={cx(inputClass, "w-full")} />
    </Dialog>
  );
}

const nothing = () => () => undefined;
function Join({ link, onDone }: { link: { room: TeamRoom; owner: string }; onDone: (id: string | null) => void }) {
  const { teams, identity, put: keep } = useTeams();
  const { setPrefs } = useShell();
  const mine = useMyName();
  const [p, setP] = useState<LiveProvider | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useSyncExternalStore(p ? p.subscribe : nothing, p ? p.snapshot : () => 0, () => 0);
  useEffect(() => {
    let done: (() => void) | null = null;
    let gone = false;
    void lookAt(link.room).then((x) => {
      if (gone) return x.done();
      done = x.done;
      setP(x.p);
    });
    return () => {
      gone = true;
      done?.();
    };
  }, [link]);
  const id = p ? p.doc.getMap("info").get("id") : null;
  const data = p && typeof id === "string" ? readTeam(p.doc, link.owner) : null;
  const have = typeof id === "string" && teams?.some((t) => t.id === id);
  const my = (who ?? mine.name).trim();
  const join = async () => {
    if (!data || typeof id !== "string") return;
    setBusy(true);
    try {
      await identity();
      // Everyone starts out blue; a colour nobody has yet tells people apart.
      const taken = new Set(here(data).map((x) => x.color.toLowerCase()));
      const free = taken.has(mine.color.toLowerCase()) ? COLOURS.find((c) => !taken.has(c)) : undefined;
      setPrefs({ ...(my !== mine.name ? { liveName: my } : {}), ...(free ? { liveColor: free } : {}) });
      await keep({ id, room: link.room, owner: link.owner, name: data.name, local: null, folders: {} });
      onDone(id);
    } catch (e) {
      setProblem(describeError(e));
      setBusy(false);
    }
  };
  return (
    <AppPage title="Join a team">
      <div className="max-w-[460px] space-y-4 rounded-2xl bg-surface p-6 shadow-1">
        {data ? (
          <>
            <div>
              <h3 className="text-lg font-semibold text-ink">{data.name}</h3>
              <p className="mt-0.5 text-sm text-ink-2">{here(data).map((x) => x.name).join(", ")}</p>
            </div>
            {have ? (
              <Button variant="primary" onClick={() => onDone(id as string)}>
                You&apos;re in it. Open
              </Button>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (my) void join();
                }}
              >
                <label className="block text-sm font-medium text-ink">
                  Your name
                  <input autoFocus value={who ?? mine.name} maxLength={60} onChange={(e) => setWho(e.target.value)} className={cx(inputClass, "mt-1 w-full font-normal")} />
                </label>
                <Button type="submit" variant="primary" disabled={!my || busy || teams === null}>
                  Join
                </Button>
              </form>
            )}
          </>
        ) : p && (p.status === "gone" || p.status === "denied") ? (
          <p className="flex gap-2 text-sm text-ink-2">
            <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-warn" /> This team can&apos;t be reached now. Ask whoever sent the link to open Crate, then try again.
          </p>
        ) : (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> {p?.error ?? "Finding the team…"}
          </p>
        )}
        {problem ? (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        ) : null}
        <button type="button" onClick={() => onDone(null)} className="rounded-xs text-sm text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus">
          Not now
        </button>
      </div>
    </AppPage>
  );
}
