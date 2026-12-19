"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, inputClass, useToast } from "@crate/ui";
import { CalendarClock, Check, Copy, Eye, Link2, Loader2, LockKeyhole, Trash2, Users } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { liveKind } from "@/components/live/live-kind";
import { supabase } from "@/lib/account/client";
import { createShortLink, deleteShortLink, forgetShortLink, myShortLinks, rememberShortLink, type MyShortLink } from "@/lib/account/short-links";
import { formatBytes } from "@/lib/pdf/forms";
import { encodeShare, LONG_LINK_CHARS, MAX_LINK_CHARS, shareLink } from "@/lib/share";
import { sealIntoLink } from "@/lib/share-seal";

/** Files above this aren't packed at all (they would be far over every limit). */
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const ENDS = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 0, label: "Never" },
] as const;

const timeNow = () => Date.now();
const endsAt = (days: number) => (days ? timeNow() + days * DAY : null);
const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** One way to share: choose what people can do, when the link ends and whether it has a password. */
export default function ShareDialog({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { getBytes } = useLibrary();
  const { status } = useAccount();
  const ui = useLibraryUI();
  const toast = useToast();
  const [ends, setEnds] = useState<number>(7);
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [inside, setInside] = useState(false);
  const [openedAt] = useState(timeNow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ link: string; stored: boolean; password: boolean } | null>(null);
  const [mine, setMine] = useState<MyShortLink[]>(() => myShortLinks().filter((l) => l.fileId === file.id));

  const canStore = status === "signed-in";
  const stored = canStore && !inside;
  const canEdit = liveKind(file) !== null;

  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (locked && password.length < 4) return setError("Use at least 4 characters for the password.");
    setBusy(true);
    setError(null);
    try {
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
      setMade({ link, stored: !!sb, password: locked });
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
        made ? (
          <>
            <Button variant="ghost" onClick={() => setMade(null)}>
              Make another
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
          <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-ink-2">
            {made.password ? <li>Send the password separately. Crate doesn&apos;t keep it, so it can&apos;t be looked up later.</li> : null}
            <li>It holds the file as it is now. Share again to send later changes.</li>
            {file.formatId === "pdf" ? <li>Marks that aren&apos;t saved into the PDF yet aren&apos;t included.</li> : null}
            {!made.stored && made.link.length > LONG_LINK_CHARS ? <li className="text-warn">This link is long ({formatBytes(made.link.length)}), and some chat and email apps cut long links.</li> : null}
          </ul>
        </div>
      ) : (
        <form id="share-form" onSubmit={(e) => void make(e)} className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-ink-2">People with the link can</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice on icon={<Eye size={16} aria-hidden />} title="View" note="Read it and save a copy. Yours can't be changed." />
              <Choice
                icon={<Users size={16} aria-hidden />}
                title="Edit together"
                note={canEdit ? "Work in the same file live. Opens the live editing setup." : "Not available for this kind of file."}
                disabled={!canEdit}
                onClick={() => ui.openLive(file)}
              />
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-2">
              <CalendarClock size={13} aria-hidden /> Link ends after
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {ENDS.map((x) => (
                <label key={x.days} className={cx("cursor-pointer rounded-full border px-3 py-1 text-sm has-[:focus-visible]:shadow-focus", ends === x.days ? "border-accent bg-selected font-medium text-ink" : "border-line text-ink-2 hover:bg-hover")}>
                  <input type="radio" name="ends" className="sr-only" checked={ends === x.days} onChange={() => setEnds(x.days)} />
                  {x.label}
                </label>
              ))}
            </div>
            {ends ? <p className="mt-2 text-xs text-ink-3">Crate stops opening the link then. Someone who already saved a copy keeps it.</p> : null}
          </fieldset>

          <div>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
              <LockKeyhole size={14} aria-hidden className="text-ink-2" /> Ask for a password
            </label>
            {locked ? <input type="text" autoFocus aria-label="Password for the link" autoComplete="off" spellCheck={false} value={password} placeholder="Choose a password" onChange={(e) => setPassword(e.target.value)} className={cx(inputClass, "mt-2")} /> : null}
          </div>

          <div className="rounded-md bg-sunken px-3 py-2.5 text-xs text-ink-2">
            {stored
              ? "The file is encrypted on this device, then the encrypted copy is stored so the link can be short. The key is only in the link, so Crate can't read it. You can delete the link any time."
              : "The file is packed inside the link itself, so nothing is stored anywhere. The link is long, and it can't be deleted later."}
            {canStore ? (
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
        </form>
      )}

      {others.length ? (
        <section className="mt-5 border-t border-line-subtle pt-4">
          <h3 className="mb-2 text-xs font-medium text-ink-2">Links to this file</h3>
          <ul className="grid gap-1.5">
            {others.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-xs text-ink-2">
                <span className="min-w-0 flex-1">
                  Made {day.format(l.at)} · {l.expires ? (l.expires < openedAt ? "ended" : `ends ${day.format(l.expires)}`) : "no end date"}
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
