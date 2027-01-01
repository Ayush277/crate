"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, inputClass, useToast } from "@crate/ui";
import { CalendarClock, Check, Copy, Eye, Link2, Loader2, LockKeyhole, Pencil, Radio, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { liveKind } from "@/components/live/live-kind";
import { supabase } from "@/lib/account/client";
import { createShortLink, deleteShortLink, forgetShortLink, myShortLinks, rememberShortLink, type MyShortLink } from "@/lib/account/short-links";
import { flushFile } from "@/lib/editing/bus";
import { createEditLink, EDIT_LINK_DAYS, stopEditLink } from "@/lib/live/edit-links";
import { bringIn, seedFrom } from "@/lib/live/files";
import { forgetLive, linkEnded, roomState, saveLive, useLiveFiles, type LiveFile } from "@/lib/live/rooms";
import { formatBytes } from "@/lib/pdf/forms";
import { editGuestNote, editNote, LinkNote, viewNote } from "./link-note";
import { encodeShare, LONG_LINK_CHARS, MAX_LINK_CHARS, shareLink } from "@/lib/share";
import { sealIntoLink } from "@/lib/share-seal";

/** Files above this aren't packed at all (they would be far over every limit). */
const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Edit links keep the whole file in Crate's own storage, so they carry smaller ones. */
const MAX_EDIT_PDF = 4 * 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const ENDS = {
  view: [
    { days: 1, label: "1 day" },
    { days: 7, label: "7 days" },
    { days: 30, label: "30 days" },
    { days: 0, label: "Never" },
  ],
  // What's kept for these takes room everyone shares, so it goes after a week at most.
  edit: [
    { days: 1, label: "1 day" },
    { days: 3, label: "3 days" },
    { days: EDIT_LINK_DAYS, label: `${EDIT_LINK_DAYS} days` },
  ],
};

const timeNow = () => Date.now();
const endsAt = (days: number) => (days ? timeNow() + days * DAY : null);
const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** One way to share: choose what people can do, when the link ends and whether it has a password. */
export default function ShareDialog({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { getBytes, saveContent, annotations, checkpoint } = useLibrary();
  const { status } = useAccount();
  const ui = useLibraryUI();
  const toast = useToast();
  // A file already shared for changes, with an Edit link or live.
  const rec = useLiveFiles().find((l) => l.fileId === file.id);
  const [can, setCan] = useState<"view" | "edit">(rec?.via ? "edit" : "view");
  const [chosen, setEnds] = useState<number>(7);
  const ends = ENDS[can].some((x) => x.days === chosen) ? chosen : 7;
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [inside, setInside] = useState(false);
  const [openedAt] = useState(timeNow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ link: string; stored: boolean; password: boolean; edit?: boolean; ends: number | null } | null>(null);
  const [mine, setMine] = useState<MyShortLink[]>(() => myShortLinks().filter((l) => l.fileId === file.id));

  const canStore = status === "signed-in";
  const stored = canStore && !inside;
  const kind = liveKind(file);
  const canEdit = kind !== null && canStore;
  const ended = rec && linkEnded(rec, openedAt) ? rec : null;
  const shared = can === "edit" && rec && !ended && !made ? rec : null;

  /** Makes the link people change the file with. From then on, everyone's copy follows the same shared one, this one too. */
  const makeEdit = async (options: { expires: number; password: string }) => {
    const sb = supabase();
    if (!sb || !kind) throw new Error("Sign in again to make an Edit link.");
    await flushFile(file.id); // what was typed a moment ago goes along
    const blob = (ended && (await bringIn(ended, file, { getBytes, saveContent, annotations }))) || (await getBytes(file));
    if (!blob) throw new Error("This file's contents are missing from the library.");
    const { Doc, applyUpdate } = await import("yjs");
    const doc = new Doc();
    // After a link has ended, the new one goes on from everything that came in through it.
    const before = ended && ended.kind === kind ? await roomState(ended.room) : undefined;
    if (before) applyUpdate(doc, before);
    else (await seedFrom(file, kind, blob, () => annotations.get(file.id), MAX_EDIT_PDF))(doc);
    // Whatever others do to it, the file as it is now can be put back.
    await checkpoint(file, blob, "Before it was shared for changes", "person").catch(() => false);
    const { invite, fragment } = await createEditLink(sb, { name: file.name, kind }, doc, options);
    const link = shareLink(fragment, window.location.origin);
    if (ended) await forgetLive(file.id);
    saveLive({ fileId: file.id, relay: "", room: invite.room, key: invite.key, sign: invite.sign, role: "owner", name: file.name, kind, since: timeNow(), via: "link", link, expires: options.expires });
    return link;
  };

  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (locked && password.length < 4) return setError("Use at least 4 characters for the password.");
    setBusy(true);
    setError(null);
    try {
      if (can === "edit") {
        const until = timeNow() + ends * DAY;
        const link = await makeEdit({ expires: until, password: locked ? password : "" });
        setMade({ link, stored: true, password: locked, edit: true, ends: until });
        await copy(link, true);
        return;
      }
      if (file.size > MAX_FILE_BYTES) throw new Error(`This file is ${formatBytes(file.size)}, too big for a link. Send the file itself instead.`);
      const blob = await getBytes(file);
      if (!blob) throw new Error("This file's contents are missing from the library.");
      // Let the button change before compressing, which can take a moment.
      await new Promise((r) => setTimeout(r, 30));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const options = { expires: endsAt(ends), password: locked ? password : "" };
      const sb = stored ? supabase() : null;
      let link: string;
      if (sb) {
        const { id, fragment } = await createShortLink(sb, file.name, bytes, options);
        link = shareLink(fragment, window.location.origin);
        const l: MyShortLink = { id, fileId: file.id, link, at: timeNow(), expires: options.expires, password: locked };
        rememberShortLink(l);
        setMine((m) => [l, ...m]);
      } else {
        link = shareLink(options.expires || options.password ? await sealIntoLink(file.name, bytes, options) : encodeShare(file.name, bytes), window.location.origin);
        if (link.length > MAX_LINK_CHARS) throw new Error("This file is too big to fit inside a link. Send the file itself instead.");
      }
      setMade({ link, stored: !!sb, password: locked, ends: options.expires });
      await copy(link, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The link couldn't be made.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (link: string, quiet = false) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.show({ message: "Link copied." });
    } catch {
      if (!quiet) toast.show({ message: "Couldn't copy. Select the link and copy it yourself." });
    }
  };

  const remove = async (l: MyShortLink) => {
    const sb = supabase();
    if (!sb) return;
    try {
      await deleteShortLink(sb, l.id);
      forgetShortLink(l.id);
      setMine((m) => m.filter((x) => x.id !== l.id));
      if (made?.link === l.link) setMade(null);
      toast.show({ message: "Link deleted. It no longer opens." });
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : "Couldn't delete it.", tone: "danger" });
    }
  };

  const others = mine.filter((l) => l.link !== made?.link);

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Share “${file.name}”`}
      width={520}
      tall
      footer={
        shared ? (
          <Button onClick={onClose}>Done</Button>
        ) : made ? (
          <>
            <Button variant="ghost" onClick={() => (setMade(null), setCan("view"))}>
              {made.edit ? "Make a View link too" : "Make another"}
            </Button>
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="share-form" disabled={busy} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Link2 size={14} aria-hidden />}>
              {busy ? "Making the link…" : "Create link"}
            </Button>
          </>
        )
      }
    >
      {made ? (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 font-medium text-ink">
            <Check size={16} aria-hidden className="text-ok" /> Your link is ready
          </p>
          <div className="flex gap-2">
            <input readOnly value={made.link} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className={cx(inputClass, "min-w-0 flex-1 font-mono text-xs")} />
            <Button icon={<Copy size={14} aria-hidden />} onClick={() => void copy(made.link)}>
              Copy
            </Button>
          </div>
          <LinkNote>{made.edit && made.ends ? editNote(made.ends) : viewNote(made.ends, made.stored)}</LinkNote>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-ink-2">
            {made.password ? <li>Send the password separately. Crate doesn&apos;t keep it, so it can&apos;t be looked up later.</li> : null}
            {made.edit ? (
              <>
                <li>Whoever opens it can change the file straight away, without an account and without you there.</li>
                <li>Their changes come into your file, and yours into theirs. Nobody overwrites anybody.</li>
                <li>Open the file before the link ends to get everyone&apos;s last changes.</li>
                <li>You can stop sharing here any time, and go back to the file as it is now from its versions.</li>
              </>
            ) : (
              <li>It holds the file as it is now. Share again to send later changes.</li>
            )}
            {file.formatId === "pdf" && !made.edit ? <li>Marks that aren&apos;t saved into the PDF yet aren&apos;t included.</li> : null}
            {!made.stored && made.link.length > LONG_LINK_CHARS ? <li className="text-warn">This link is long ({formatBytes(made.link.length)}), and some chat and email apps cut long links.</li> : null}
          </ul>
        </div>
      ) : (
        <form id="share-form" onSubmit={(e) => void make(e)} className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-ink-2">People with the link can</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice on={can === "view"} icon={<Eye size={16} aria-hidden />} title="View" note="Read it and save a copy. Yours stays as it is." onClick={() => setCan("view")} />
              <Choice
                on={can === "edit"}
                icon={<Pencil size={16} aria-hidden />}
                title="Edit"
                note={kind === null ? "Not for this kind of file yet. Send a View link." : canStore ? "Change the file itself, any time. You don't have to be there." : "Needs an account, to keep everyone's changes."}
                disabled={!canEdit}
                onClick={() => setCan("edit")}
              />
            </div>
            {kind === null ? null : (
              <button type="button" onClick={() => ui.openLive(file)} className="mt-2 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-ink-2 outline-none hover:bg-hover focus-visible:shadow-focus">
                <Radio size={15} aria-hidden className="shrink-0 text-ink-3" />
                <span>
                  Working on it at the same moment? <span className="font-medium text-accent">Edit together live</span>, with everyone&apos;s cursors.
                </span>
              </button>
            )}
          </fieldset>
          {shared ? (
            <SharedNow rec={shared} file={file} onLive={() => ui.openLive(file)} onCopy={(link) => void copy(link)} />
          ) : (
            <>
          {can === "edit" && ended?.expires ? <p className="text-sm text-ink-2">The last Edit link to this file ended {day.format(ended.expires)}. Make a new one to go on together.</p> : null}

          <fieldset>
            <legend className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-2">
              <CalendarClock size={13} aria-hidden /> Link ends after
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {ENDS[can].map((x) => (
                <label key={x.days} className={cx("cursor-pointer rounded-full border px-3 py-1 text-sm has-[:focus-visible]:shadow-focus", ends === x.days ? "border-accent bg-selected font-medium text-ink" : "border-line text-ink-2 hover:bg-hover")}>
                  <input type="radio" name="ends" className="sr-only" checked={ends === x.days} onChange={() => setEnds(x.days)} />
                  {x.label}
                </label>
              ))}
            </div>
            {/* As tall for every choice, so nothing below it moves. */}
            <LinkNote className="mt-2 min-h-8 max-sm:min-h-12">{can === "edit" ? editNote(openedAt + ends * DAY) : viewNote(ends ? openedAt + ends * DAY : null, stored)}</LinkNote>
          </fieldset>

          <div>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
              <LockKeyhole size={14} aria-hidden className="text-ink-2" /> Ask for a password
            </label>
            {locked ? <input type="text" autoFocus aria-label="Password for the link" autoComplete="off" spellCheck={false} value={password} placeholder="Choose a password" onChange={(e) => setPassword(e.target.value)} className={cx(inputClass, "mt-2")} /> : null}
          </div>

          <div className="rounded-md bg-sunken px-3 py-2.5 text-xs text-ink-2">
            {can === "edit"
              ? "The file and every change to it are encrypted on the device they're made on, then stored so the link always opens the latest. The key is only in the link, so Crate can't read them."
              : stored
              ? "The file is encrypted on this device, then the encrypted copy is stored so the link can be short. The key is only in the link, so Crate can't read it. You can delete the link any time."
              : "The file is packed inside the link itself, so nothing is stored anywhere. The link is long, and it can't be deleted later."}
            {canStore && can === "view" ? (
              <button type="button" onClick={() => setInside(!inside)} className="ml-1 font-medium text-accent hover:underline">
                {inside ? "Use a short link instead" : "Store nothing instead"}
              </button>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
            </>
          )}
        </form>
      )}

      {others.length ? (
        <section className="mt-5 border-t border-line-subtle pt-4">
          <h3 className="mb-2 text-xs font-medium text-ink-2">View links to this file</h3>
          <ul className="grid gap-1.5">
            {others.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-xs text-ink-2">
                <span className="min-w-0 flex-1">
                  Made {day.format(l.at)} · <span className="font-medium text-danger">{l.expires ? (l.expires < openedAt ? "ended, nobody can view it" : `nobody can view it after ${day.format(l.expires)}`) : "never ends until you delete it"}</span>
                  {l.password ? " · password" : ""}
                </span>
                <Button size="sm" variant="ghost" icon={<Copy size={13} aria-hidden />} onClick={() => void copy(l.link)}>
                  Copy
                </Button>
                <Button size="sm" variant="ghost" className="text-danger hover:text-danger" icon={<Trash2 size={13} aria-hidden />} onClick={() => void remove(l)}>
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Dialog>
  );
}

/** The link a file is already shared for changes with, and the way to stop. */
function SharedNow({ rec, file, onLive, onCopy }: { rec: LiveFile; file: FileRecord; onLive: () => void; onCopy: (link: string) => void }) {
  const toast = useToast();
  const lib = useLibrary();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!rec.via)
    return (
      <div className="flex items-center gap-3 rounded-lg border border-line-subtle p-3 text-sm text-ink-2">
        <span className="min-w-0 flex-1">This file is live right now, so people edit it with its live link. Stop that first to use an Edit link.</span>
        <Button size="sm" onClick={onLive}>
          Open live editing
        </Button>
      </div>
    );
  const owner = rec.role === "owner";
  const stop = async () => {
    setBusy(true);
    try {
      const sb = supabase();
      await bringIn(rec, file, lib);
      if (owner && sb) await stopEditLink(sb, rec.room);
      await forgetLive(rec.fileId);
      toast.show({ message: owner ? "Stopped sharing. The link no longer opens; everyone keeps their own copy." : "You've left. This copy is yours to keep." });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't stop sharing.", tone: "danger" });
      setBusy(false);
    }
  };
  return (
    <section aria-label="Edit link" className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input readOnly value={rec.link ?? ""} aria-label="Edit link" onFocus={(e) => e.currentTarget.select()} className={cx(inputClass, "min-w-0 flex-1 font-mono text-xs")} />
        <Button variant="primary" icon={<Copy size={14} aria-hidden />} onClick={() => onCopy(rec.link ?? "")}>
          Copy
        </Button>
      </div>
      <p className="text-xs text-ink-2">
        {owner ? "Anyone with this link can change the file, any time." : "You're changing this file together with everyone who has the link."}
      </p>
      {rec.expires ? <LinkNote>{owner ? editNote(rec.expires) : editGuestNote(rec.expires)}</LinkNote> : null}
      <div className="flex min-h-8 items-center gap-2 text-xs text-ink-2">
        {sure ? (
          <>
            <span className="min-w-0 flex-1">{owner ? "The link stops opening for everyone. Copies people have stay with them." : "Your copy stays, and no longer follows the others' changes."}</span>
            <Button size="sm" variant="ghost" onClick={() => setSure(false)}>
              Keep it
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void stop()}>
              {owner ? "Stop sharing" : "Leave"}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setSure(true)}>
            {owner ? "Stop sharing…" : "Leave…"}
          </Button>
        )}
      </div>
    </section>
  );
}

function Choice({ on = false, icon, title, note, disabled, onClick }: { on?: boolean; icon: ReactNode; title: string; note: string; disabled?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cx("flex gap-2.5 rounded-lg border p-3 text-left outline-none focus-visible:shadow-focus disabled:opacity-55", on ? "border-accent bg-selected" : "border-line-subtle enabled:hover:bg-hover")}
    >
      <span className={cx("mt-0.5", on ? "text-accent" : "text-ink-2")}>{icon}</span>
      <span>
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-2">{note}</span>
      </span>
    </button>
  );
}
