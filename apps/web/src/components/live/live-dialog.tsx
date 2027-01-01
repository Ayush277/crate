"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, Dialog, TextField, useToast } from "@crate/ui";
import { Check, Copy, Link2, Loader2, Radio } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { useAccount } from "@/components/account/account-context";
import { flushFile } from "@/lib/editing/bus";
import { newRoom, normaliseRelay } from "@/lib/live/keys";
import { defaultRelay, reachRelay, relayOrDefault, wakeRelay } from "@/lib/live/default-relay";
import { LIVE_PDF_MAX } from "@/lib/live/content";
import { arrived, bringIn, seedFrom } from "@/lib/live/files";
import { acquire, forgetLive, linksFor, liveFor, release, roleLabel, saveLive, useLiveFiles, type LiveFile } from "@/lib/live/rooms";
import { LinkNote, LIVE_GUEST_NOTE, LIVE_NOTE } from "@/components/share/link-note";
import { liveKind } from "./live-kind";
import { displayName, useRoom } from "./use-room";

/** One box from start to finish: only what's in it changes, so it doesn't close and open again when the file goes live. */
export default function LiveDialog({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  useLiveFiles(); // re-render when this file becomes live or stops
  const rec = liveFor(file.id);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const state = rec?.via === "link" ? "link" : rec ? "live" : liveKind(file) ? "start" : "no";
  const props = { file, onClose, foot };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      width={480}
      title={state === "live" ? `${file.name} is live` : state === "link" ? "This file has an Edit link" : "Edit together, live"}
      description={state === "start" ? "Work in the same file at the same time, and see everyone's cursor as they type." : undefined}
      footer={<span ref={setFoot} className="contents" />}
    >
      {state === "live" ? <LiveNow {...props} rec={rec!} /> : state === "link" ? <HasEditLink {...props} /> : state === "start" ? <Start {...props} /> : <NotThisKind {...props} />}
    </Dialog>
  );
}

interface PartProps {
  file: FileRecord;
  onClose: () => void;
  /** Where the box keeps its buttons. */
  foot: HTMLElement | null;
}
const Foot = ({ at, children }: { at: HTMLElement | null; children: ReactNode }) => (at ? createPortal(children, at) : null);

function NotThisKind({ onClose, foot }: PartProps) {
  return (
    <>
      <p className="text-ink-2">Live editing works with documents (Crate and Word), spreadsheets (Excel, CSV, TSV), PDFs (everyone&apos;s marks, live), Markdown, text and code files. Slides, images and media can be shared with a link instead.</p>
      <Foot at={foot}>
        <Button onClick={onClose}>Close</Button>
      </Foot>
    </>
  );
}

/** One file is shared one way at a time, so two copies of it never drift apart. */
function HasEditLink({ file, onClose, foot }: PartProps) {
  const ui = useLibraryUI();
  return (
    <>
      <p className="text-ink-2">People can already change it any time with that link. To work in it live instead, with everyone&apos;s cursors, stop the Edit link first.</p>
      <Foot at={foot}>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button variant="primary" icon={<Link2 size={14} aria-hidden />} onClick={() => ui.openShare(file)}>
          Open sharing
        </Button>
      </Foot>
    </>
  );
}

function Start({ file, onClose, foot }: PartProps) {
  const { prefs, setPrefs } = useShell();
  const { profile } = useAccount();
  const { getBytes, annotations } = useLibrary();
  const toast = useToast();
  // Null until edited: saved preferences may load after the first render.
  const [typedRelay, setRelay] = useState<string | null>(null);
  const [typedName, setName] = useState<string | null>(null);
  const relay = typedRelay ?? relayOrDefault(prefs.relayUrl);
  const name = typedName ?? prefs.liveName;
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = liveKind(file)!;
  // Leaving stops whatever is still under way.
  const leaving = useRef<AbortController | null>(null);
  useEffect(() => () => leaving.current?.abort(), []);

  // The shared relay sleeps when nobody needs it. It's woken as this opens, so it's often up by the time Start is pressed.
  const saved = relayOrDefault(prefs.relayUrl);
  useEffect(() => {
    void wakeRelay(saved);
  }, [saved]);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, [busy]);

  const start = async () => {
    setError(null);
    const url = normaliseRelay(relay);
    if (!url) return setError("Enter the relay's address, like wss://relay.example.com. Plain ws:// works only for a relay on this computer.");
    if (!navigator.onLine) return setError("You're not connected to the internet. Connect, then try again.");
    const ctl = new AbortController();
    leaving.current = ctl;
    setSlow(false);
    setBusy(true);
    try {
      if (!(await reachRelay(url, ctl.signal))) {
        throw new Error(url === defaultRelay ? "The live server didn't wake up. Try once more in a minute, or send an Edit link from Share: that works without it." : "The relay didn't answer. Check the address, or that it's running.");
      }
      if (ctl.signal.aborted) return;
      await flushFile(file.id);
      const blob = await getBytes(file);
      if (!blob) throw new Error("The file's contents are missing.");
      const r = await newRoom(url);
      const seed = await seedFrom(file, kind, blob, () => annotations.get(file.id), LIVE_PDF_MAX);
      if (ctl.signal.aborted) return;
      const p = acquire(r.invite, { create: { verify: r.verify, ownerHash: r.ownerHash, meta: { name: file.name, kind } }, keep: async () => ({ verify: r.verify, ownerHash: r.ownerHash, meta: { name: file.name, kind } }), seed, user: { name: displayName(name || profile?.display_name || ""), color: prefs.liveColor, picture: profile?.avatar_url ?? null } });
      // Wait until the relay has the room, so the links work the moment they're shared.
      try {
        await arrived(p);
      } catch (e) {
        release(r.invite.room);
        throw e;
      }
      if (ctl.signal.aborted) {
        p.closeRoom(r.ownerToken);
        return release(r.invite.room);
      }
      setPrefs({ relayUrl: url === defaultRelay ? "" : url, liveName: name.trim() });
      saveLive({ fileId: file.id, relay: url, room: r.invite.room, key: r.invite.key, sign: r.invite.sign, role: "owner", ownerToken: r.ownerToken, name: file.name, kind, since: Date.now() });
      release(r.invite.room); // the file view picks the same connection up
      toast.show({ message: `${file.name} is live. Copy a link to invite people.` });
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "Couldn't start live editing.");
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  };

  return (
    <>
      <form
        id="live-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void start();
        }}
      >
        <TextField label="Your name" hint="Shown to others beside your cursor." value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={profile?.display_name.trim() || "Add your name"} />
        <ul className="list-disc space-y-1 pl-5 text-xs text-ink-2">
          <li>You get two links: one lets people edit, the other only look. Anyone who has one can join.</li>
          <li>Changes are encrypted on each device. The server passing them on can&apos;t read them.</li>
          <li>For changes at any time, send an Edit link from Share instead. It lasts up to 7 days.</li>
        </ul>
        <LinkNote>{LIVE_NOTE}</LinkNote>
        <details className="text-xs text-ink-2">
          <summary className="w-fit cursor-pointer rounded-xs outline-none hover:text-ink focus-visible:shadow-focus">Use your own relay</summary>
          <div className="mt-3">
            <TextField
              label="Relay address"
              hint={defaultRelay && relay === defaultRelay ? "This is Crate's shared relay, the server that passes the encrypted changes on." : "Run your own with npm run relay, or use one your team runs."}
              value={relay}
              spellCheck={false}
              onChange={(e) => setRelay(e.target.value)}
              placeholder="wss://relay.example.com"
            />
          </div>
        </details>
        {/* Always there, so nothing moves when it has something to say. */}
        <p role={error ? "alert" : "status"} className={error ? "min-h-10 text-sm text-danger" : "min-h-10 text-sm text-ink-2"}>
          {error ?? (busy ? (slow ? "Waking up the live server. After a quiet spell this can take up to a minute; you can keep waiting or cancel." : "Connecting…") : null)}
        </p>
      </form>
      <Foot at={foot}>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" form="live-form" variant="primary" icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Radio size={14} aria-hidden />} disabled={busy}>
          {busy ? "Starting…" : "Start live editing"}
        </Button>
      </Foot>
    </>
  );
}

export function CopyLink({ label, link, hint }: { label: string; link: string; hint: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-ink">{label}</span>
        <span className="text-xs text-ink-3">{hint}</span>
      </div>
      <div className="flex gap-2">
        <input readOnly value={link} aria-label={label} onFocus={(e) => e.target.select()} className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-sunken px-2 font-mono text-xs text-ink-2 outline-none focus:shadow-focus" />
        <Button
          size="sm"
          icon={copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          onClick={() =>
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

function LiveNow({ file, rec, onClose, foot }: PartProps & { rec: LiveFile }) {
  const lib = useLibrary();
  const [leaving, setLeaving] = useState(false);
  const p = useRoom(rec);
  const links = linksFor(rec, location.origin);
  const [confirm, setConfirm] = useState(false);
  const people = p?.people() ?? [];
  const host = (() => {
    try {
      return new URL(rec.relay).host;
    } catch {
      return rec.relay;
    }
  })();
  const toast = useToast();
  // Everyone's changes go into this person's own file first: without the room, that's all there is.
  const leave = async (close: boolean) => {
    setLeaving(true);
    try {
      await bringIn(rec, file, lib);
      if (close && p && rec.ownerToken) p.closeRoom(rec.ownerToken);
      await forgetLive(rec.fileId);
      onClose();
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "This file couldn't be saved, so it's still shared.", tone: "danger" });
      setLeaving(false);
    }
  };
  return (
    <>
      <div className="space-y-4">
        <p className="text-sm text-ink-2">
          {roleLabel[rec.role]} · relay {host} · {p?.status === "live" ? `${p.peers} connected` : p?.status === "offline" || p?.status === "connecting" ? "connecting…" : (p?.error ?? "not connected")}
        </p>
        {people.length ? (
          <ul aria-label="People here" className="flex flex-wrap gap-2">
            {people.map((u) => (
              <li key={u.id} className="flex items-center gap-1.5 rounded-full border border-line-subtle px-2 py-0.5 text-xs text-ink-2">
                <span aria-hidden className="size-2 rounded-full" style={{ background: u.color }} />
                {u.name}
                {u.me ? " (you)" : ""}
              </li>
            ))}
          </ul>
        ) : null}
        {links.edit ? <CopyLink label="Edit link" link={links.edit} hint="People can change the file" /> : null}
        <CopyLink label="View link" link={links.view} hint="People can only read it" />
        <LinkNote>{rec.role === "owner" ? LIVE_NOTE : LIVE_GUEST_NOTE}</LinkNote>
        <p className="text-xs text-ink-3">Send links privately: anyone who has one can join. Links can&apos;t be narrowed later, but stopping sharing ends them all.</p>
      </div>
      <Foot at={foot}>
        {rec.role === "owner" ? (
          confirm ? (
            <>
              <span className="mr-auto self-center text-xs text-ink-2">Everyone is disconnected.</span>
              <Button variant="ghost" onClick={() => setConfirm(false)}>
                Keep sharing
              </Button>
              <Button
                variant="danger"
                disabled={leaving}
                onClick={() => void leave(true)}
              >
                Stop for everyone
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirm(true)}>
              Stop sharing…
            </Button>
          )
        ) : (
          <Button
            variant="ghost"
            disabled={leaving}
            onClick={() => void leave(false)}
          >
            Leave (keep my copy)
          </Button>
        )}
        {confirm ? null : <Button onClick={onClose}>Done</Button>}
      </Foot>
    </>
  );
}
