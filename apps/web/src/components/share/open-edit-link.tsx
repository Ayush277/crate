"use client";

import { Button, EmptyState, TextField } from "@crate/ui";
import { Link2Off, Loader2, LockKeyhole } from "lucide-react";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { displayName } from "@/components/live/use-room";
import { letGuest } from "@/lib/account/guest";
import { saveLeft } from "@/lib/left-at";
import { openEditLink, parseEditLink } from "@/lib/live/edit-links";
import { arrived, fileFrom } from "@/lib/live/files";
import { acquire, liveByRoom, release, saveLive } from "@/lib/live/rooms";
import { fileHref } from "@/lib/places";
import { SITE_URL } from "@/lib/share";
import { PasswordNeeded } from "@/lib/share-seal";

/** Links being opened, so drawing the page twice never makes two copies. */
const opening = new Map<string, Promise<string>>();

/** An Edit link goes straight to the file, ready to change. It only stops to ask for a password. */
export function OpenEditLink({ fragment, actions }: { fragment: string; actions?: ReactNode }) {
  const { prefs, navigate } = useShell();
  const { profile } = useAccount();
  const lib = useLibrary();
  const [state, setState] = useState<{ at: "opening" } | { at: "locked"; wrong: boolean } | { at: "failed"; why: string }>({ at: "opening" });
  const [password, setPassword] = useState("");

  const make = async (given: string): Promise<string> => {
    const link = parseEditLink(fragment);
    const known = liveByRoom(link.id);
    const mine = known && lib.snapshot.files.find((f) => f.id === known.fileId && f.trashedAt === null);
    if (mine) return mine.id;
    const { invite, meta, ends } = await openEditLink(link, given);
    const p = acquire(invite, { user: { name: displayName(prefs.liveName || profile?.display_name || ""), color: prefs.liveColor, picture: profile?.avatar_url ?? null } });
    try {
      await arrived(p);
      const { name, blob } = await fileFrom(p.doc, meta);
      const file = await letGuest(() => lib.createFile(name, null, blob));
      const origin = /^https?:/.test(window.location.origin) ? window.location.origin : SITE_URL;
      saveLive({ fileId: file.id, relay: "", room: invite.room, key: invite.key, sign: invite.sign, role: "editor", name: file.name, kind: meta.kind, since: Date.now(), via: "link", link: `${origin}/app/shared/#${fragment}`, expires: ends });
      saveLeft(file.id, { edit: true });
      return file.id;
    } finally {
      release(invite.room); // the file's page picks the same connection up
    }
  };
  const open = (given = "") => {
    let job = opening.get(fragment);
    if (!job) opening.set(fragment, (job = make(given).finally(() => opening.delete(fragment))));
    job.then(
      (id) => navigate(fileHref(id)),
      (e: unknown) => setState(e instanceof PasswordNeeded ? { at: "locked", wrong: e.wrong } : { at: "failed", why: e instanceof Error ? e.message : "This link couldn't be opened." }),
    );
  };
  const start = useEffectEvent(() => open());
  const ready = lib.status.state !== "loading";
  useEffect(() => {
    if (ready) start();
  }, [ready, fragment]);

  if (state.at === "locked")
    return (
      <form
        className="mx-auto mt-[12vh] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-4 rounded-lg bg-raised p-6 shadow-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!password) return;
          setState({ at: "opening" });
          open(password);
        }}
      >
        <span className="grid size-10 place-items-center rounded-full bg-accent/12 text-accent">
          <LockKeyhole size={18} aria-hidden />
        </span>
        <div>
          <h1 className="text-md font-semibold text-ink">This file needs a password</h1>
          <p className="mt-1 text-sm text-ink-2">Ask the person who sent you the link. The file is unlocked on this device.</p>
        </div>
        <TextField label="Password" type="password" autoFocus autoComplete="off" value={password} error={state.wrong ? "That password doesn't open this file." : null} onChange={(e) => setPassword(e.target.value)} />
        <Button variant="primary" type="submit" disabled={!password}>
          Open the file
        </Button>
      </form>
    );
  if (state.at === "failed")
    return (
      <EmptyState
        icon={<Link2Off size={18} aria-hidden />}
        title="This link didn't open"
        actions={
          <>
            <Button onClick={() => (setState({ at: "opening" }), open())}>Try again</Button>
            {actions}
          </>
        }
      >
        {state.why}
      </EmptyState>
    );
  return (
    <p className="flex items-center justify-center gap-2 pt-[20vh] text-sm text-ink-2" role="status">
      <Loader2 size={16} aria-hidden className="animate-spin motion-reduce:animate-none" /> Opening the file for you to edit…
    </p>
  );
}
