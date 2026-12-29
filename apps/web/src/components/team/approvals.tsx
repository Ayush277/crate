"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuTrigger, useToast } from "@crate/ui";
import { BadgeCheck, Check, ClipboardCheck, FileCheck2, Loader2, MessageCircle, MoreHorizontal, Plus, Sparkles, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { AiNote, FileChip, useProof, useStopper } from "@/components/jobs/parts";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { Message } from "@/components/work/message";
import { readableByAi } from "@/lib/ai/readable";
import type { Finding } from "@/lib/check/finding";
import { checkByAi, checkByCrate } from "@/lib/check/run";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { dayKey } from "@/lib/planner/model";
import { put, putFile } from "@/lib/team/hub";
import { signAs } from "@/lib/team/keys";
import { answerWords, approvalState, here, nameOf, timeNow, type Answer, type Approval, type ApprovalState } from "@/lib/team/model";
import { MOST, type Row } from "@/lib/team/sync-plan";
import { toolHref } from "@/lib/tools/list";
import { waPhone } from "@/lib/work/papers";
import { Face, niceDay, niceTime, PeoplePicks, type TeamProps } from "./common";
import { useTeams } from "./use-teams";

const SAYS: Record<ApprovalState, [string, string]> = {
  waiting: ["Waiting", "bg-sunken text-ink-2"],
  yes: ["Approved", "bg-ok/12 text-ok"],
  no: ["Not approved", "bg-danger/10 text-danger"],
  changed: ["Changed since", "bg-warn/12 text-warn"],
  closed: ["Closed", "bg-sunken text-ink-3"],
};

/** The version of an approval's file the team has now, and this person's own copy of it. */
export function useApprovalFile({ team }: Pick<TeamProps, "team">) {
  const { snapshot } = useLibrary();
  const { teams } = useTeams();
  return (a: Approval): { row: Row | null; file: FileRecord | null } => {
    const row = team.folders.find((f) => f.id === a.folder)?.rows.find((r) => r.key === a.file.key && !r.gone) ?? null;
    const link = teams?.find((t) => t.id === team.id)?.folders[a.folder]?.links[a.file.key];
    return { row, file: (link && snapshot.files.find((f) => f.id === link.fileId && f.trashedAt === null)) ?? null };
  };
}

export function TeamApprovals(props: TeamProps) {
  const { team, me } = props;
  const toast = useToast();
  const fileOf = useApprovalFile(props);
  const { proof, show, pane } = useProof();
  const [asking, setAsking] = useState(false);
  const [no, setNo] = useState<Approval | null>(null);
  const [remind, setRemind] = useState<Approval | null>(null);
  const today = dayKey(new Date());

  const answer = async (a: Approval, yes: boolean, note: string) => {
    const r = { yes, note: note.trim(), at: Date.now(), sha: a.file.sha };
    const signed: Answer = { ...r, sig: await signAs(me, answerWords(a, r)) };
    put(team.id, "approvals", a.id, { ...a, answers: { ...a.answers, [me.id]: signed } });
    toast.show({ message: yes ? "You said Yes." : "You said No." });
  };

  // Mine to answer first, then what still waits, then the rest.
  const rank = (a: Approval, s: ApprovalState) => (s === "waiting" && a.to.includes(me.id) && !a.answers[me.id] ? 0 : s === "changed" ? 1 : s === "waiting" ? 2 : 3);
  const list = team.data.approvals
    .filter((a) => a.by === me.id || a.to.includes(me.id) || team.folders.some((f) => f.id === a.folder))
    .map((a) => ({ a, ...fileOf(a) }))
    .map((x) => ({ ...x, state: approvalState(x.a, x.row?.sha ?? null, team.signed) }))
    .sort((x, y) => rank(x.a, x.state) - rank(y.a, y.state) || y.a.at - x.a.at);

  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-[62ch] text-sm text-ink-2">Send a bill or a document for a Yes or a No. Crate checks its totals and dates first. A Yes is signed, and only for the version that was sent.</p>
          <Button variant="primary" icon={<Plus size={14} aria-hidden />} disabled={here(team.data).length < 2 || !team.folders.length} onClick={() => setAsking(true)}>
            Ask for a Yes
          </Button>
        </div>
        {here(team.data).length < 2 || !team.folders.length ? <p className="text-sm text-ink-2">{here(team.data).length < 2 ? "Invite someone first: a Yes has to come from another person." : "Make a team folder first, so they can get the file."}</p> : null}
        {list.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-2">Nothing is waiting for a Yes.</p>
        ) : (
          <ul className="space-y-3">
            {list.map(({ a, row, file, state }) => {
              const mine = a.to.includes(me.id) && !a.answers[me.id] && state === "waiting";
              const have = file && file.sha256 === a.file.sha;
              const [word, look] = SAYS[state];
              const waits = a.to.filter((id) => !a.answers[id]);
              return (
                <li key={a.id} className={cx("rounded-xl bg-surface p-4 shadow-1", mine && "ring-1 ring-accent")}>
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="flex flex-wrap items-center gap-2 text-md font-semibold text-ink">
                        {a.title} <span className={cx("rounded-full px-2 py-0.5 text-xs font-medium", look)}>{word}</span>
                      </h3>
                      <p className="mt-0.5 text-xs text-ink-2">
                        {a.by === me.id ? "You asked" : `${nameOf(team.data, a.by)} asked`}, {niceTime(a.at)}
                        {a.due ? <span className={cx(state === "waiting" && a.due < today && "text-danger")}>. Needed by {niceDay(a.due)}</span> : null}
                      </p>
                      {a.note ? <p className="mt-2 max-w-[66ch] whitespace-pre-line text-sm text-ink">{a.note}</p> : null}
                    </div>
                    {a.by === me.id && state !== "closed" ? (
                      <Menu>
                        <MenuTrigger asChild>
                          <IconButton label={`More for ${a.title}`}>
                            <MoreHorizontal size={15} aria-hidden />
                          </IconButton>
                        </MenuTrigger>
                        <MenuContent align="end">
                          {waits.length ? <MenuItem icon={<MessageCircle size={14} aria-hidden />} onSelect={() => setRemind(a)}>Remind on WhatsApp…</MenuItem> : null}
                          <MenuItem icon={<X size={14} aria-hidden />} onSelect={() => put(team.id, "approvals", a.id, { ...a, closed: true })}>Close it</MenuItem>
                        </MenuContent>
                      </Menu>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {file ? (
                      <Link href={fileHref(file.id)} className="rounded-md outline-none focus-visible:shadow-focus">
                        <FileChip file={{ id: file.id, name: a.file.name }} />
                      </Link>
                    ) : (
                      <span className="text-sm text-ink-2">
                        {a.file.name} <span className="text-ink-3">{row ? "is on its way to this device" : "isn't in a folder you see"}</span>
                      </span>
                    )}
                    {file && have ? (
                      <Button size="sm" onClick={() => show({ id: file.id, name: file.name, quote: "" })}>
                        Look at it here
                      </Button>
                    ) : null}
                  </div>
                  {a.check ? (
                    <div className="mt-3 rounded-lg bg-sunken px-3 py-2 text-sm">
                      <p className="flex items-center gap-1.5 text-ink">
                        {a.check.wrong ? <TriangleAlert size={14} aria-hidden className="text-danger" /> : <ClipboardCheck size={14} aria-hidden className="text-ok" />}
                        {a.check.wrong || a.check.look ? `Checked before sending: ${[a.check.wrong ? `${a.check.wrong} looks wrong` : "", a.check.look ? `${a.check.look} to look at` : ""].filter(Boolean).join(", ")}` : "Checked before sending: totals and dates are fine"}
                      </p>
                      {a.check.lines.length ? (
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-ink-2">
                          {a.check.lines.map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}
                  {state === "changed" ? (
                    <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-2">
                      The file was changed after it was sent, so an earlier Yes doesn&apos;t count for it.
                      {a.by === me.id && row ? (
                        <Button size="sm" onClick={() => put(team.id, "approvals", a.id, { ...a, file: { ...a.file, sha: row.sha, name: row.name }, at: Date.now(), check: null, answers: {} })}>
                          Ask again for the new version
                        </Button>
                      ) : null}
                    </p>
                  ) : null}

                  <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                    {a.to.map((id) => {
                      const r = team.signed.has(`${a.id}:${id}`) ? a.answers[id] : undefined;
                      const p = team.data.people.find((x) => x.id === id);
                      return (
                        <li key={id} className="flex items-center gap-2 text-sm">
                          <Face person={{ name: p?.name ?? "?", color: p?.color ?? "#888888" }} size={24} />
                          <span className="text-ink">{id === me.id ? "You" : (p?.name ?? "Someone")}</span>
                          {r ? (
                            <span className={cx("inline-flex items-center gap-1", r.yes ? "text-ok" : "text-danger")} title={`Signed ${niceTime(r.at)}`}>
                              {r.yes ? <BadgeCheck size={15} aria-hidden /> : <X size={14} aria-hidden />} {r.yes ? "Yes" : "No"}
                              <span className="text-xs text-ink-3">{niceTime(r.at)}</span>
                            </span>
                          ) : (
                            <span className="text-ink-3">not yet</span>
                          )}
                          {r?.note ? <span className="text-ink-2">“{r.note}”</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                  {mine ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
                      <Button variant="primary" icon={<Check size={14} aria-hidden />} disabled={!have} onClick={() => void answer(a, true, "")}>
                        Yes
                      </Button>
                      <Button icon={<X size={14} aria-hidden />} disabled={!have} onClick={() => setNo(a)}>
                        No
                      </Button>
                      {have ? null : <span className="text-xs text-ink-2">You can answer once that version is on this device.</span>}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {proof ? pane : null}
      {asking ? <AskDialog {...props} onClose={() => setAsking(false)} /> : null}
      {no ? <NoDialog title={no.title} onClose={() => setNo(null)} onSay={(note) => (setNo(null), void answer(no, false, note))} /> : null}
      {remind ? (
        <Dialog open onOpenChange={(o) => !o && setRemind(null)} title="Remind them" width={460}>
          <Message
            text={`Hi${remind.to.filter((id) => !remind.answers[id]).length === 1 ? ` ${nameOf(team.data, remind.to.find((id) => !remind.answers[id])!)}` : ""}, “${remind.title}” is waiting for your Yes or No in Crate${remind.due ? `, by ${niceDay(remind.due)}` : ""}: ${location.origin}/app/team/?v=approvals`}
            onCopy={(t) => (void navigator.clipboard.writeText(t).then(() => toast.show({ message: "Message copied." })), setRemind(null))}
            onSend={(t) => {
              const left = remind.to.filter((id) => !remind.answers[id]);
              const phone = left.length === 1 ? (team.data.people.find((p) => p.id === left[0])?.phone ?? "") : "";
              window.open(`https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(t)}`, "_blank", "noopener,noreferrer");
              setRemind(null);
            }}
          />
        </Dialog>
      ) : null}
    </div>
  );
}

function NoDialog({ title, onSay, onClose }: { title: string; onSay: (note: string) => void; onClose: () => void }) {
  const [note, setNote] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`No to “${title}”`}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!note.trim()} onClick={() => onSay(note)}>
            Say No
          </Button>
        </>
      }
    >
      <textarea autoFocus rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} aria-label="What has to change" placeholder="What has to change?" className={cx(inputClass, "h-auto w-full resize-y py-2")} />
    </Dialog>
  );
}

function AskDialog({ team, me, onClose }: TeamProps & { onClose: () => void }) {
  const { getBytes, createFile } = useLibrary();
  const { teams, editPlace } = useTeams();
  const read = useReadings();
  const ai = useAi();
  const { busy, run } = useStopper();
  const [file, setFile] = useState<FileRecord | null>(null);
  const [picking, setPicking] = useState(true);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [to, setTo] = useState<string[]>([]);
  const [found, setFound] = useState<Finding[] | null>(null);
  const [byAi, setByAi] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const rec = teams?.find((t) => t.id === team.id);
  const inside = file ? team.folders.find((f) => rec?.folders[f.id]?.local === file.folderId) : undefined;
  const people = here(team.data).filter((p) => p.id !== me.id);
  const sees = (folder: string, id: string) => {
    const f = team.data.folders.find((x) => x.id === folder);
    return Boolean(f && (f.open || f.locked[id]));
  };
  const usable = team.folders.filter((f) => rec?.folders[f.id]?.local && to.every((id) => sees(f.id, id)));
  const [into, setInto] = useState("");
  const folder = inside ?? usable.find((f) => f.id === into) ?? usable[0];
  const blocked = inside ? to.filter((id) => !sees(inside.id, id)) : [];

  const check = (f: FileRecord) => {
    setFound(null);
    setByAi(false);
    setProblem(null);
    if (!readableByAi(f) || f.formatId === "canvas") return;
    void run(async () => {
      const blob = await getBytes(f);
      const r = await read(f.id).catch(() => null);
      if (blob && r) setFound(await checkByCrate(r, blob, dayKey(new Date())));
    });
  };
  const more = async () => {
    const s = await ai.start();
    if (!s || !file) return;
    await run(async (signal) => {
      try {
        const known = found ?? [];
        const extra = await checkByAi(s, await read(file.id), known, signal);
        setFound([...known, ...extra]);
        setByAi(true);
      } catch (e) {
        if (!signal.aborted) setProblem(describeError(e));
      }
    });
  };

  const send = async () => {
    if (!file || !folder) return;
    setSending(true);
    setProblem(null);
    try {
      const local = rec!.folders[folder.id]!.local!;
      let mine = file;
      if (!inside) {
        const bytes = await getBytes(file);
        if (!bytes) throw new Error("The file's contents are missing.");
        mine = await createFile(file.name, local, bytes);
      }
      if (!mine.sha256) throw new Error("This file is too big to send for a Yes.");
      const link = Object.entries(rec!.folders[folder.id]!.links).find(([, l]) => l.fileId === mine.id);
      const now = timeNow();
      const key = link?.[0] ?? crypto.randomUUID();
      if (!link) {
        putFile(team.id, folder.id, { key, name: mine.name, sha: mine.sha256, size: mine.size, at: now, by: me.id, first: now, from: me.id, gone: false });
        await editPlace(team.id, folder.id, (p) => ({ ...p, links: { ...p.links, [key]: { fileId: mine.id, sha: mine.sha256!, name: mine.name } } }));
      }
      const real = (found ?? []).filter((f) => f.level !== "tip");
      const a: Approval = {
        id: crypto.randomUUID(),
        title: title.trim() || mine.name,
        note: note.trim(),
        by: me.id,
        at: now,
        due: due || null,
        to,
        folder: folder.id,
        file: { key, name: mine.name, sha: mine.sha256 },
        check: found ? { at: now, by: byAi ? "ai" : "crate", wrong: real.filter((f) => f.level === "wrong").length, look: real.filter((f) => f.level === "look").length, lines: real.slice(0, 5).map((f) => `${f.title}${f.note ? `: ${f.note}` : ""}`.slice(0, 280)) } : null,
        answers: {},
        closed: false,
      };
      put(team.id, "approvals", a.id, a);
      onClose();
    } catch (e) {
      setProblem(describeError(e));
      setSending(false);
    }
  };

  const real = (found ?? []).filter((f) => f.level !== "tip");
  if (picking) return <PickFiles title="What needs a Yes?" accept={(f) => f.size <= MOST} action="Use" onPick={([f]) => f && (setFile(f), setTitle(f.name.replace(/\.[^.]+$/, "")), check(f))} onClose={() => setPicking(false)} />;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Ask for a Yes"
      width={520}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<FileCheck2 size={14} aria-hidden />} disabled={!file || !to.length || !folder || sending || blocked.length > 0} onClick={() => void send()}>
            {real.some((f) => f.level === "wrong") ? "Send anyway" : "Send"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {file ? <FileChip file={file} /> : null}
          <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
            {file ? "Another file" : "Choose a file"}
          </Button>
        </div>
        <div className={cx("rounded-lg bg-sunken px-3 py-2.5 text-sm", !file && "hidden")} role="status">
          {busy ? (
            <span className="flex items-center gap-2 text-ink-2">
              <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Checking totals and dates…
            </span>
          ) : found === null ? (
            <span className="text-ink-2">Crate can&apos;t check this kind of file. You can still send it.</span>
          ) : real.length === 0 ? (
            <span className="flex items-center gap-1.5 text-ink">
              <Check size={14} aria-hidden className="text-ok" /> Totals and dates are fine.
            </span>
          ) : (
            <>
              <p className="flex items-center gap-1.5 font-medium text-ink">
                <TriangleAlert size={14} aria-hidden className={real.some((f) => f.level === "wrong") ? "text-danger" : "text-warn"} /> Look at {real.length === 1 ? "this" : `these ${real.length}`} first
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-ink-2">
                {real.slice(0, 5).map((f) => (
                  <li key={f.title + f.note}>
                    <span className="text-ink">{f.title}</span>
                    {f.note ? `: ${f.note}` : ""}
                  </li>
                ))}
              </ul>
              <Link href={`${toolHref("check")}&f=${file?.id}`} onClick={onClose} className="mt-1.5 inline-block text-xs font-medium text-accent hover:underline">
                Fix them in Check before you send
              </Link>
            </>
          )}
          {!busy && found !== null && !byAi ? (
            <div className="mt-2">
              <Button size="sm" icon={<Sparkles size={12} aria-hidden />} onClick={() => void more()}>
                Check it with AI too
              </Button>
              <div className="mt-1.5">
                <AiNote />
              </div>
            </div>
          ) : null}
        </div>
        <label className="block text-sm font-medium text-ink">
          What it&apos;s about
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={cx(inputClass, "mt-1 w-full font-normal")} />
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Who says Yes</p>
          <PeoplePicks people={people} chosen={to} onChange={setTo} />
          {to.length > 1 ? <p className="mt-1.5 text-xs text-ink-2">It&apos;s approved when all {to.length} say Yes.</p> : null}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <label className="block text-sm font-medium text-ink">
            A note
            <input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Optional" className={cx(inputClass, "mt-1 w-full font-normal")} />
          </label>
          <label className="block text-sm font-medium text-ink">
            Needed by
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={cx(inputClass, "mt-1 font-normal")} />
          </label>
        </div>
        {inside ? null : usable.length > 1 ? (
          <label className="block text-sm font-medium text-ink">
            Put it in
            <select value={folder?.id} onChange={(e) => setInto(e.target.value)} className={cx(inputClass, "mt-1 w-full font-normal")}>
              {usable.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-xs text-ink-2">{folder ? `A copy goes in ${folder.name}, so they can open it.` : to.length ? "None of your team folders is open to everyone you chose. Change who sees one first." : ""}</p>
        )}
        {blocked.length ? <p className="text-xs text-danger">{blocked.map((id) => nameOf(team.data, id)).join(", ")} can&apos;t see {inside!.name}, where this file is.</p> : null}
        {problem ? (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
