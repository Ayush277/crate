"use client";

import { letGuest } from "@/lib/account/guest";
import { LinkButton } from "@/components/link-button";
import { Button, EmptyState, TextField } from "@crate/ui";
import { Loader2, Radio, TriangleAlert } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useLibrary } from "@/components/library/library-context";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { useAccount } from "@/components/account/account-context";
import { parseInvite, type Invite } from "@/lib/live/keys";
import type { LiveProvider } from "@/lib/live/provider";
import { wakeRelay } from "@/lib/live/default-relay";
import { fileFrom } from "@/lib/live/files";
import { acquire, liveByRoom, release, saveLive } from "@/lib/live/rooms";
import { fileHref } from "@/lib/places";
import { LinkNote, LIVE_GUEST_NOTE } from "@/components/share/link-note";
import { displayName } from "./use-room";

// The shell's tab routing drops the #fragment after load, so read it as early as possible.
const atLoad = typeof window === "undefined" ? "" : window.location.hash;
let lastInvite: Invite | null = null;

/** Opened from an invite link: shows what you're joining, then adds your own copy to the library. */
export function JoinView() {
  const { prefs, setPrefs, navigate } = useShell();
  const { profile } = useAccount();
  const lib = useLibrary();
  // Undefined until the link has been read, which happens in the browser only.
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined);
  useEffect(() => {
    const found = parseInvite(window.location.hash || atLoad);
    if (found) lastInvite = found;
    setInvite(found ?? lastInvite); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const [p, setP] = useState<LiveProvider | null>(null);
  // Null until edited: saved preferences load after the first render.
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? prefs.liveName;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linked = invite ? liveByRoom(invite.room) : undefined;
  const have = linked && lib.snapshot.files.find((f) => f.id === linked.fileId && f.trashedAt === null);

  // Already joined on this device: go straight to your copy.
  useEffect(() => {
    if (have) navigate(fileHref(have.id));
  }, [have, navigate]);

  useEffect(() => {
    if (!invite || have) return;
    void wakeRelay(invite.relay);
    const provider = acquire(invite, { user: { name: displayName(prefs.liveName || profile?.display_name || ""), color: prefs.liveColor, picture: profile?.avatar_url ?? null } });
    setP(provider); // eslint-disable-line react-hooks/set-state-in-effect
    return () => release(invite.room);
    // Connect once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite?.room, have]);
  useSyncExternalStore(p ? p.subscribe : () => () => {}, p ? p.snapshot : () => 0, () => 0);

  // The relay sleeps when nobody needs it, so a wait is explained instead of looking stuck.
  const waiting = !!invite && !have && (!p || p.status === "connecting" || (p.status === "offline" && !p.synced));
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, [waiting]);

  if (invite === undefined) return <p className="p-8 text-sm text-ink-3" role="status">Opening…</p>;
  if (!invite) {
    return (
      <AppPage title="Join a live file">
        <EmptyState icon={<TriangleAlert size={18} aria-hidden />} title="This link is incomplete" actions={<LinkButton href="/app/">Go to Home</LinkButton>}>
          Live links end with a long code after #. Ask for the link again and paste all of it.
        </EmptyState>
      </AppPage>
    );
  }
  if (lib.status.state === "loading" || have) return <p className="p-8 text-sm text-ink-3" role="status">Opening…</p>;

  const host = new URL(invite.relay).host;
  const role = invite.sign ? "edit" : "view";

  const join = async () => {
    if (!p?.meta) return;
    setBusy(true);
    setError(null);
    try {
      const { name: fileName, blob } = await fileFrom(p.doc, p.meta);
      const file = await letGuest(() => lib.createFile(fileName, null, blob));
      saveLive({ fileId: file.id, relay: invite.relay, room: invite.room, key: invite.key, sign: invite.sign, role: invite.sign ? "editor" : "viewer", name: file.name, kind: p.meta.kind, since: Date.now() });
      if (typed !== null) setPrefs({ liveName: typed.trim() });
      navigate(fileHref(file.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add the file to your library.");
      setBusy(false);
    }
  };

  return (
    <AppPage title="Join a live file" description="Someone shared a file to edit together. Its contents are encrypted; the relay passing them on can't read them.">
      <div className="max-w-[520px] space-y-5 rounded-lg border border-line-subtle bg-surface p-5">
        {p?.status === "closed" ? (
          <p role="alert" className="text-sm text-ink-2">
            The person who shared this file has stopped sharing it.
          </p>
        ) : p?.status === "gone" ? (
          <p role="status" className="text-sm text-ink-2">
            This file isn&apos;t live right now. Ask the person who shared it to open it in Crate; keep this page open and it appears here by itself.
          </p>
        ) : p?.status === "denied" ? (
          <p role="alert" className="text-sm text-danger">
            {p.error}
          </p>
        ) : waiting || !p?.meta ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />
            {slow ? "Waking up the live server. After a quiet spell this can take up to a minute…" : "Connecting…"}
          </p>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void join();
            }}
          >
            <div>
              <div className="text-md font-semibold text-ink">{p.meta.name}</div>
              <div className="mt-0.5 text-xs text-ink-2">
                You can {role} it · {p.peers} connected · relay {host}
              </div>
            </div>
            <TextField label="Your name" hint="Shown to others beside your cursor." value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={profile?.display_name.trim() || "Add your name"} />
            <p className="text-xs text-ink-2">Joining adds your own copy to your library. It follows the others&apos; changes while you&apos;re connected{role === "edit" ? ", and your edits reach them" : ""}. If sharing stops, your copy stays.</p>
            <LinkNote>{LIVE_GUEST_NOTE}</LinkNote>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" icon={<Radio size={14} aria-hidden />} disabled={busy}>
              {busy ? "Joining…" : "Join"}
            </Button>
          </form>
        )}
      </div>
    </AppPage>
  );
}
