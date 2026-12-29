"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { ArrowLeft, CalendarPlus, Check, CircleHelp, Clock, Copy, FolderOpen, Link2, ListChecks, Loader2, MessageCircle, MoreHorizontal, Paperclip, Pencil, Plus, QrCode, RotateCcw, Sparkles, Square, Trash2, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { Qr } from "@/components/send/qr";
import { useShell } from "@/components/shell/shell-context";
import { Field } from "@/components/tools/common";
import { useClients } from "@/components/work/use-clients";
import { folderMap, fileActive } from "@/lib/library/ops";
import { fromB64 } from "@/lib/live/keys";
import { relayOrDefault } from "@/lib/live/default-relay";
import { folderHref, hrefParam } from "@/lib/places";
import { addDays, dayKey, newTask, parseDay } from "@/lib/planner/model";
import { plannerStore } from "@/lib/planner/store";
import { sendLink } from "@/lib/send/code";
import { endLink, startLink, useSendState } from "@/lib/send/hosts";
import { makeStore } from "@/lib/store";
import { askText, gotOf, isDoneFor, isLate, isMany, lastMonth, monthName, newClient, nextMonth, place, tellByAi, tellPaper, waPhone, type Client, type Need, type PaperList } from "@/lib/work/papers";
import { AiNote, DropFiles, FileChip, useProof, useStopper } from "./parts";

/** Which client is open, kept while you look at something else. */
const open = makeStore<string | null>(null);
const short = (d: string) => parseDay(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const TOP = "Client papers";

export default function ClientsJob() {
  const { clients, lists, problem, put, edit, remove, putList, removeList } = useClients();
  const { href } = useShell();
  const { requireAccount } = useAccount();
  const toast = useToast();
  const id = open.use();
  const [adding, setAdding] = useState(false);
  const [listing, setListing] = useState(false);
  const [today] = useState(() => dayKey(new Date()));
  const asked = hrefParam(href, "c");
  useEffect(() => {
    if (asked) open.set(asked);
  }, [asked]);

  if (!clients || !lists) return problem ? <p className="text-sm text-warn">{problem}</p> : <Loader2 size={18} aria-label="Loading" className="m-8 animate-spin text-ink-3 motion-reduce:animate-none" />;
  const failed = (e: unknown) => toast.show({ message: e instanceof Error ? e.message : "It couldn't be saved.", tone: "danger" });
  const one = clients.find((c) => c.id === id);
  if (one)
    return (
      <OneClient
        key={one.id}
        c={one}
        today={today}
        edit={(fn) => edit(one.id, fn).catch(failed)}
        onBack={() => open.set(null)}
        onRemove={() => {
          if (one.linkId) endLink(one.linkId);
          open.set(null);
          void remove(one.id).then(() => toast.show({ message: `${one.name} is off the list. Their files are kept.`, action: { label: "Undo", onClick: () => void put({ ...one, linkId: null }) } }), failed);
        }}
      />
    );

  const rank = (c: Client) => (isLate(c, today) ? 0 : isDoneFor(c) ? 2 : 1);
  const sorted = [...clients].sort((a, b) => rank(a) - rank(b) || (a.due ?? "9").localeCompare(b.due ?? "9") || a.name.localeCompare(b.name));
  const late = clients.filter((c) => isLate(c, today)).length;
  return (
    <div className="space-y-4">
      {clients.length ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm text-ink-2">
              {clients.length} {clients.length === 1 ? "client" : "clients"}, {clients.filter(isDoneFor).length} complete
              {late ? <span className="text-warn">, {late} late</span> : null}
            </p>
            <Button icon={<ListChecks size={14} aria-hidden />} onClick={() => setListing(true)}>
              Checklists
            </Button>
            <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => requireAccount("extract") && setAdding(true)}>
              Add a client
            </Button>
          </div>
          <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
            {sorted.map((c) => {
              const got = gotOf(c);
              const check = c.needs.filter((n) => n.state === "check").length;
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => open.set(c.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
                    <span className="min-w-[180px] flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
                      <span className="block truncate text-xs text-ink-2">
                        {c.what}
                        {c.period ? `, ${monthName(c.period)}` : ""}
                      </span>
                    </span>
                    {c.fresh ? <span className="rounded-full bg-accent/12 px-2 py-0.5 text-xs font-medium text-accent">{c.fresh} new</span> : null}
                    {check ? <span className="rounded-full bg-warn/12 px-2 py-0.5 text-xs font-medium text-warn">{check} to check</span> : null}
                    <span className="flex w-[150px] items-center gap-2">
                      <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                        <span className={cx("block h-full rounded-full", isDoneFor(c) ? "bg-ok" : "bg-accent")} style={{ width: `${c.needs.length ? (got / c.needs.length) * 100 : 0}%` }} />
                      </span>
                      <span className="text-xs tabular-nums text-ink-2">
                        {got} of {c.needs.length}
                      </span>
                    </span>
                    <span className={cx("w-[92px] text-right text-xs", isLate(c, today) ? "font-medium text-warn" : "text-ink-2")}>{isDoneFor(c) ? "Complete" : c.due ? `${isLate(c, today) ? "Late, " : "By "}${short(c.due)}` : ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-accent/10 text-accent">
            <Users size={22} aria-hidden />
          </span>
          <div>
            <p className="text-md font-semibold tracking-[-0.01em] text-ink">Stop chasing papers</p>
            <p className="mx-auto mt-1 max-w-[56ch] text-sm text-ink-2">Choose a checklist and send your client one link. They see what&apos;s still missing and send it from their phone, with no account. Crate works out what each paper is and ticks it off.</p>
          </div>
          <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => requireAccount("extract") && setAdding(true)}>
            Add your first client
          </Button>
          <button type="button" onClick={() => setListing(true)} className="rounded-xs text-sm font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
            See the checklists
          </button>
        </div>
      )}
      {adding ? (
        <AddClient
          lists={lists}
          today={today}
          onClose={() => setAdding(false)}
          onAdd={(c) => {
            setAdding(false);
            void put(c).then(() => open.set(c.id), failed);
          }}
        />
      ) : null}
      {listing ? <Lists lists={lists} onSave={(l) => void putList(l).catch(failed)} onRemove={(x) => void removeList(x).catch(failed)} onClose={() => setListing(false)} /> : null}
    </div>
  );
}

function AddClient({ lists, today, onAdd, onClose }: { lists: PaperList[]; today: string; onAdd: (c: Client) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [listId, setListId] = useState(lists[0]?.id ?? "");
  const [period, setPeriod] = useState(lastMonth(today));
  const [due, setDue] = useState(addDays(today, 7));
  const list = lists.find((l) => l.id === listId);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add a client"
      width={480}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!name.trim() || !list} onClick={() => list && onAdd(newClient(name, phone, list, list.monthly ? period || null : null, due || null))}>
            Add
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name, as on their papers" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Kiran Books" className="col-span-2" />
        <Field label="WhatsApp number (optional)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
        <Field label="Needed by" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <label className={cx("block text-sm", !list?.monthly && "col-span-2")}>
          <span className="mb-1 block font-medium text-ink">Checklist</span>
          <select value={listId} onChange={(e) => setListId(e.target.value)} className={cx(inputClass, "h-9 w-full")}>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        {list?.monthly ? <Field label="For the month" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /> : null}
        {list ? <p className="col-span-2 text-xs text-ink-2">{list.needs.map((n) => n.name).join(" · ")}</p> : null}
      </div>
    </Dialog>
  );
}

function Lists({ lists, onSave, onRemove, onClose }: { lists: PaperList[]; onSave: (l: PaperList) => void; onRemove: (id: string) => void; onClose: () => void }) {
  const [edit, setEdit] = useState<{ id: string; name: string; monthly: boolean; text: string } | null>(null);
  const start = (l: PaperList) => setEdit({ id: l.id, name: l.name, monthly: l.monthly, text: l.needs.map((n) => (n.hint ? `${n.name}: ${n.hint}` : n.name)).join("\n") });
  const needs = edit?.text.split("\n").flatMap((x) => ((t) => (t ? [((i) => (i > 0 ? { name: t.slice(0, i).trim(), hint: t.slice(i + 1).trim() } : { name: t, hint: "" }))(t.indexOf(":"))] : []))(x.trim()));
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={edit ? "Checklist" : "Checklists"}
      width={480}
      footer={
        edit ? (
          <>
            <Button onClick={() => setEdit(null)}>Back</Button>
            <Button variant="primary" disabled={!edit.name.trim() || !needs?.length} onClick={() => (onSave({ id: edit.id, name: edit.name.trim(), monthly: edit.monthly, needs: needs! }), setEdit(null))}>
              Save
            </Button>
          </>
        ) : (
          <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setEdit({ id: crypto.randomUUID(), name: "", monthly: false, text: "" })}>
            New checklist
          </Button>
        )
      }
    >
      {edit ? (
        <div className="space-y-3">
          <Field label="Name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Company registration" />
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">One paper on each line</span>
            <textarea rows={8} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} placeholder={"PAN card\nBank statement: The last six months"} className="block w-full resize-y rounded-sm border border-line bg-surface p-2.5 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent focus-visible:shadow-focus" />
          </label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={edit.monthly} onChange={(e) => setEdit({ ...edit, monthly: e.target.checked })} className="accent-[var(--accent)]" />
            Asked for every month
          </label>
        </div>
      ) : (
        <ul className="divide-y divide-line-subtle">
          {lists.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{l.name}</span>
                <span className="block truncate text-xs text-ink-2">{l.needs.map((n) => n.name).join(", ")}</span>
              </span>
              <IconButton label={`Edit ${l.name}`} size="sm" onClick={() => start(l)}>
                <Pencil size={14} aria-hidden />
              </IconButton>
              <IconButton label={`Remove ${l.name}`} size="sm" disabled={lists.length < 2} onClick={() => onRemove(l.id)}>
                <Trash2 size={14} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function OneClient({ c, today, edit, onBack, onRemove }: { c: Client; today: string; edit: (fn: (c: Client) => Client) => Promise<unknown>; onBack: () => void; onRemove: () => void }) {
  const { prefs, navigate } = useShell();
  const { snapshot, createFolder } = useLibrary();
  const { links, live } = useSendState();
  const toast = useToast();
  const ai = useAi();
  const read = useReadings();
  const { busy, run, stop } = useStopper();
  const { proof, show, pane } = useProof();
  const [picking, setPicking] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [changing, setChanging] = useState(false);
  const link = links.find((l) => l.id === c.linkId) ?? null;
  const url = link ? sendLink({ mode: "collect", relay: link.relay, room: link.room, host: fromB64(link.pub) }, window.location.origin) : null;
  const files = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return new Map(snapshot.files.filter((f) => fileActive(fm, f)).map((f) => [f.id, f]));
  }, [snapshot]);
  const placed = new Set(c.needs.flatMap((n) => n.files));
  const loose = c.seen.flatMap((id) => (placed.has(id) ? [] : (files.get(id) ?? [])));
  const toCheck = c.needs.flatMap((n) => (n.state === "check" ? n.files : [])).concat(loose.map((f) => f.id)).filter((id) => files.has(id));

  // Seen now: the count beside the name goes.
  useEffect(() => {
    if (c.fresh) void edit((x) => ({ ...x, fresh: 0 }));
  }, [c.fresh, edit]);

  const folder = async (): Promise<string> => {
    const have = snapshot.folders.find((f) => f.id === c.folderId && !f.trashedAt);
    if (have) return have.id;
    const make = async (name: string, parent: string | null) => {
      const there = snapshot.folders.find((f) => f.parentId === parent && !f.trashedAt && !f.archivedAt && f.name.toLowerCase() === name.toLowerCase());
      if (there) return there.id;
      const made = await createFolder(name, parent);
      if ("error" in made) throw new Error(made.error);
      return made.id;
    };
    const id = await make(c.name.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim(), await make(TOP, null));
    await edit((x) => ({ ...x, folderId: id }));
    return id;
  };
  const failed = (e: unknown) => toast.show({ message: e instanceof Error ? e.message : "That didn't work.", tone: "danger" });
  const makeLink = async () => {
    const relay = relayOrDefault(prefs.relayUrl);
    if (!relay) return failed(new Error("Two devices find each other through a small relay, and this copy of Crate has none. Set one in Team."));
    try {
      const l = await startLink(`${c.what || "Papers"}${c.period ? ` for ${monthName(c.period)}` : ""}`.slice(0, 80), relay, { folderId: await folder(), asks: c.needs.map((n) => ({ text: n.name, note: n.hint, got: n.state === "got" })) });
      await edit((x) => ({ ...x, linkId: l.id }));
    } catch (e) {
      failed(e);
    }
  };
  const ask = async () => {
    if (!link) await makeLink();
    setAsking(true);
  };
  const setNeed = (id: string, patch: Partial<Need>) => void edit((x) => ({ ...x, needs: x.needs.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));
  const put = (needId: string | null, list: FileRecord[]) => void edit((x) => list.reduce((now, f) => place(now, f.id, { needId, state: isMany(x.needs.find((n) => n.id === needId)?.name ?? "") ? "check" : "got", why: "You put it here." }), x));
  const checkByAi = () =>
    void run(async (signal) => {
      for (const id of toCheck) {
        try {
          const r = await read(id);
          const told = await tellByAi(ai.settings, r.kind === "sheet" ? r : { ...r, lines: r.lines.slice(0, 400) }, c, signal);
          signal.throwIfAborted();
          await edit((x) => place(x, id, told));
        } catch (e) {
          if (!signal.aborted) failed(e);
          return;
        }
      }
    });
  const plan = () =>
    void plannerStore.putTask(newTask({ title: `Papers from ${c.name}`, date: c.due && c.due > today ? c.due : addDays(today, 1), notes: c.needs.filter((n) => n.state === "waiting").map((n) => `• ${n.name}`).join("\n") })).then(() => toast.show({ message: "It's in Plan." }), failed);

  const here = link ? (live.get(link.id)?.view().filter((g) => g.here).length ?? 0) : 0;
  const text = askText(c, url);
  const copy = (what: string, said: string) => void navigator.clipboard.writeText(what).then(() => toast.show({ message: said }), () => toast.show({ message: "This browser didn't allow copying.", tone: "danger" }));

  const mark = (n: Need) => (
    <button
      type="button"
      role="checkbox"
      aria-checked={n.state === "got"}
      aria-label={n.name}
      title={n.state === "got" ? "Press if it isn't right after all" : "Press when you have it"}
      onClick={() => setNeed(n.id, n.state === "got" ? { state: n.files.length ? "check" : "waiting", why: n.files.length ? "You opened it again." : "" } : { state: "got", why: n.files.length ? "You checked it." : "You ticked it yourself." })}
      className={cx("relative mt-0.5 grid size-[20px] shrink-0 place-items-center rounded-full outline-none after:absolute after:-inset-2 focus-visible:shadow-focus", n.state === "got" ? "bg-ok text-white" : n.state === "check" ? "bg-warn/16 text-warn" : "border-[1.5px] border-line-strong text-transparent hover:border-ok")}
    >
      {n.state === "check" ? <CircleHelp size={13} aria-hidden /> : <Check size={12} strokeWidth={3} aria-hidden />}
    </button>
  );
  const chip = (id: string) => {
    const f = files.get(id);
    if (!f) return null;
    return (
      <span key={id} className="inline-flex items-center">
        <button type="button" onClick={() => show({ id, name: f.name, quote: f.name })} className="rounded-md outline-none focus-visible:shadow-focus">
          <FileChip file={f} />
        </button>
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={`Move ${f.name}`} size="xs">
              <MoreHorizontal size={13} aria-hidden />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="start">
            {c.needs
              .filter((n) => !n.files.includes(id))
              .map((n) => (
                <MenuItem key={n.id} onSelect={() => put(n.id, [f])}>
                  It&apos;s: {n.name}
                </MenuItem>
              ))}
            {placed.has(id) ? (
              <>
                <MenuSeparator />
                <MenuItem icon={<X size={14} aria-hidden />} onSelect={() => void edit((x) => place(x, id, { needId: null, state: "check", why: "" }))}>
                  Not on the list
                </MenuItem>
              </>
            ) : null}
          </MenuContent>
        </Menu>
      </span>
    );
  };

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <IconButton label="All clients" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden />
          </IconButton>
          <div className="min-w-[180px] flex-1">
            <h3 className="truncate text-lg font-semibold tracking-[-0.02em] text-ink">{c.name}</h3>
            <p className={cx("text-xs", isLate(c, today) ? "text-warn" : "text-ink-2")}>
              {c.what}
              {c.period ? `, ${monthName(c.period)}` : ""} · {gotOf(c)} of {c.needs.length}
              {c.due ? ` · ${isLate(c, today) ? "was due" : "by"} ${short(c.due)}` : ""}
              {c.asked ? ` · asked ${short(dayKey(new Date(c.asked)))}` : ""}
            </p>
          </div>
          {c.monthly && isDoneFor(c) ? (
            <Button icon={<RotateCcw size={14} aria-hidden />} onClick={() => void edit(nextMonth)}>
              Start the next month
            </Button>
          ) : null}
          {isDoneFor(c) ? null : (
            <Button variant="primary" icon={<MessageCircle size={14} aria-hidden />} onClick={() => void ask()}>
              {c.asked ? "Remind them" : "Ask for the papers"}
            </Button>
          )}
          <Menu>
            <MenuTrigger asChild>
              <IconButton label="More">
                <MoreHorizontal size={16} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem icon={<Pencil size={14} aria-hidden />} onSelect={() => setChanging(true)}>
                Edit
              </MenuItem>
              {c.folderId ? (
                <MenuItem icon={<FolderOpen size={14} aria-hidden />} onSelect={() => navigate(folderHref(c.folderId))}>
                  Show their folder
                </MenuItem>
              ) : null}
              <MenuItem icon={<CalendarPlus size={14} aria-hidden />} onSelect={plan}>
                Add to Plan
              </MenuItem>
              {c.monthly && !isDoneFor(c) ? (
                <MenuItem icon={<RotateCcw size={14} aria-hidden />} onSelect={() => void edit(nextMonth)}>
                  Start the next month
                </MenuItem>
              ) : null}
              {link ? (
                <MenuItem icon={<Link2 size={14} aria-hidden />} onSelect={() => (endLink(link.id), void edit((x) => ({ ...x, linkId: null })))}>
                  Stop their link
                </MenuItem>
              ) : null}
              <MenuSeparator />
              <MenuItem icon={<Trash2 size={14} aria-hidden />} onSelect={onRemove}>
                Take off the list
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>

        <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
          {c.needs.map((n) => (
            <li key={n.id} className="flex items-start gap-3 px-4 py-3">
              {mark(n)}
              <div className="min-w-0 flex-1">
                <p className={cx("text-sm", n.state === "got" ? "text-ink-2" : "font-medium text-ink")}>
                  {n.name}
                  {n.hint ? <span className="ml-1.5 font-normal text-ink-2">{n.hint}</span> : null}
                </p>
                {n.why && n.state !== "waiting" ? <p className={cx("mt-0.5 text-xs", n.state === "check" ? "text-warn" : "text-ink-2")}>{n.why}</p> : null}
                {n.files.some((f) => files.has(f)) ? <div className="mt-1.5 flex flex-wrap gap-1.5">{n.files.map(chip)}</div> : null}
              </div>
              {n.state === "check" ? (
                <Button size="sm" icon={<Check size={13} aria-hidden />} onClick={() => setNeed(n.id, { state: "got", why: "You checked it." })}>
                  {isMany(n.name) ? "That's all" : "It's right"}
                </Button>
              ) : null}
              <IconButton label={`Choose a file for ${n.name}`} size="sm" onClick={() => setPicking(n.id)}>
                <Paperclip size={14} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
        {loose.length ? (
          <section aria-label="Not on the list" className="rounded-xl border border-dashed border-line-strong p-4">
            <p className="text-sm font-medium text-ink">Crate couldn&apos;t place {loose.length === 1 ? "this one" : "these"}</p>
            <ul className="mt-2 space-y-1.5">
              {loose.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
                  {chip(f.id)}
                  {c.notes[f.id]}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          {toCheck.length && ai.ready ? (
            busy ? (
              <Button size="sm" icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
                Checking. Stop
              </Button>
            ) : (
              <Button size="sm" icon={<Sparkles size={13} aria-hidden />} onClick={checkByAi}>
                Check {toCheck.length} with AI
              </Button>
            )
          ) : null}
          {link ? (
            <p className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-ink-2">
              <span aria-hidden className={cx("size-2 rounded-full", here ? "bg-ok" : "bg-line-strong")} />
              {here ? "They have the page open now" : "Their link is on. Papers come in while Crate is open."}
              <Button size="xs" icon={<Copy size={11} aria-hidden />} onClick={() => copy(url!, "Link copied.")}>
                Copy the link
              </Button>
            </p>
          ) : c.needs.some((n) => n.state === "waiting") ? (
            <p className="flex items-center gap-1.5 text-xs text-ink-2">
              <Clock size={12} aria-hidden /> They get a link when you ask, or drop what they sent you here.
            </p>
          ) : null}
        </div>
        {isDoneFor(c) ? null : (
          <DropFiles
            many
            compact
            accept={() => true}
            icon={<Paperclip size={16} aria-hidden />}
            title="Papers you already have"
            note="From WhatsApp or email, for example. Crate puts each one in its place."
            action="Choose papers"
            onFiles={(list) =>
              void (async () => {
                // Copies nothing: a file that's already in Crate stays where it is and is looked at here.
                for (const f of list) {
                  const r = await read(f.id).catch(() => null);
                  const words = r?.lines.map((l) => l.text).join("\n") ?? "";
                  await edit((x) => place(x, f.id, tellPaper(x, f.name, words, !words.trim() && Boolean(r?.picture))));
                }
              })()
            }
          />
        )}
        <AiNote without="Crate knows the common papers by itself. An AI can check the month, the name and the rest." />
      </div>
      {proof ? pane : null}
      {picking ? <PickFiles title={c.needs.find((n) => n.id === picking)?.name ?? "Files"} many accept={() => true} action="Use" onPick={(f) => put(picking, f)} onClose={() => setPicking(null)} /> : null}
      {asking ? (
        <Dialog open onOpenChange={(o) => !o && setAsking(false)} title={c.asked ? `Remind ${c.name}` : `Ask ${c.name}`} width={480}>
          <Message
            text={text}
            onCopy={(t) => (copy(t, "Message copied."), void edit((x) => ({ ...x, asked: Date.now() })), setAsking(false))}
            onSend={(t) => (window.open(`https://wa.me/${waPhone(c.phone)}?text=${encodeURIComponent(t)}`, "_blank", "noopener,noreferrer"), void edit((x) => ({ ...x, asked: Date.now() })), setAsking(false))}
          />
          {url ? (
            <details className="mt-3 text-sm text-ink-2">
              <summary className="flex cursor-pointer items-center gap-1.5">
                <QrCode size={14} aria-hidden /> Show it as a code to scan
              </summary>
              <Qr text={url} label={`Code for ${c.name}`} className="mx-auto mt-2 aspect-square w-full max-w-[220px] rounded-lg bg-white" />
            </details>
          ) : null}
        </Dialog>
      ) : null}
      {changing ? <EditClient c={c} onClose={() => setChanging(false)} onSave={(x) => (setChanging(false), void edit((now) => ({ ...now, ...x })))} /> : null}
    </div>
  );
}

function Message({ text, onCopy, onSend }: { text: string; onCopy: (t: string) => void; onSend: (t: string) => void }) {
  const [t, setT] = useState(text);
  return (
    <>
      <textarea rows={11} aria-label="Message" value={t} onChange={(e) => setT(e.target.value)} className="block w-full resize-y rounded-md border border-line bg-surface p-3 text-sm text-ink outline-none focus-visible:border-accent focus-visible:shadow-focus" />
      <div className="mt-3 flex justify-end gap-2">
        <Button icon={<Copy size={13} aria-hidden />} onClick={() => onCopy(t)}>
          Copy
        </Button>
        <Button variant="primary" icon={<MessageCircle size={14} aria-hidden />} onClick={() => onSend(t)}>
          Open WhatsApp
        </Button>
      </div>
    </>
  );
}

function EditClient({ c, onSave, onClose }: { c: Client; onSave: (x: Partial<Client>) => void; onClose: () => void }) {
  const [x, setX] = useState({ name: c.name, phone: c.phone, due: c.due ?? "", period: c.period ?? "" });
  const [needs, setNeeds] = useState(c.needs);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Edit ${c.name}`}
      width={500}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!x.name.trim()} onClick={() => onSave({ name: x.name.trim(), phone: x.phone.trim(), due: x.due || null, period: x.period || null, needs: needs.filter((n) => n.name.trim()) })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} />
        <Field label="WhatsApp number" type="tel" value={x.phone} onChange={(e) => setX({ ...x, phone: e.target.value })} />
        <Field label="Needed by" type="date" value={x.due} onChange={(e) => setX({ ...x, due: e.target.value })} />
        <Field label="For the month" type="month" value={x.period} onChange={(e) => setX({ ...x, period: e.target.value })} />
      </div>
      <p className="mb-1.5 mt-4 text-sm font-medium text-ink">Papers</p>
      <ul className="space-y-1.5">
        {needs.map((n) => (
          <li key={n.id} className="flex gap-1.5">
            <input value={n.name} aria-label="Paper" placeholder="Paper" onChange={(e) => setNeeds(needs.map((y) => (y.id === n.id ? { ...y, name: e.target.value } : y)))} className={cx(inputClass, "w-[44%]")} />
            <input value={n.hint} aria-label="Note" placeholder="A note for them" onChange={(e) => setNeeds(needs.map((y) => (y.id === n.id ? { ...y, hint: e.target.value } : y)))} className={cx(inputClass, "flex-1")} />
            <IconButton label={`Remove ${n.name || "paper"}`} onClick={() => setNeeds(needs.filter((y) => y.id !== n.id))}>
              <X size={14} aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" className="mt-2" icon={<Plus size={13} aria-hidden />} onClick={() => setNeeds([...needs, { id: crypto.randomUUID(), name: "", hint: "", state: "waiting", files: [], why: "" }])}>
        Add a paper
      </Button>
    </Dialog>
  );
}
