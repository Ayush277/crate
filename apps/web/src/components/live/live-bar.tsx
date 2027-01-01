"use client";

import { Button, cx, useToast } from "@crate/ui";
import { Link2, Pencil, Radio } from "lucide-react";
import { flushFile } from "@/lib/editing/bus";
import type { LiveProvider } from "@/lib/live/provider";
import { forgetLive, roleLabel, saveLive, type LiveFile } from "@/lib/live/rooms";
import { Avatar } from "@/components/account/avatar";

/** Above a file shared with an Edit link: that it's shared, whether everyone has what's here, and the link. */
function LinkBar({ rec, room, onShare, onLeave }: { rec: LiveFile; room: LiveProvider; onShare: () => void; onLeave: () => void }) {
  const ended = room.status === "gone" || room.status === "closed";
  const offline = room.status === "offline";
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle bg-sunken px-3 py-1 text-xs text-ink-2">
      <Pencil size={13} aria-hidden className="shrink-0 text-ink-3" />
      <span className="min-w-0 flex-1">
        {ended ? (
          rec.role === "owner" ? "The Edit link has ended. Your file stays as it is." : "Sharing has ended. This copy is yours to keep."
        ) : offline ? (
          "You're offline. Your changes are kept, and join everyone's when you're back."
        ) : (
          <>
            <span className="md:hidden">{rec.role === "owner" ? "Shared to edit" : "Yours to edit"}</span>
            <span className="max-md:hidden">{rec.role === "owner" ? "Anyone with the link can change this file." : "Shared with you to edit. Your changes go into everyone's copy."}</span>
          </>
        )}
        {rec.expires && !ended ? <span className="ml-2 font-medium text-danger">Ends {new Date(rec.expires).toLocaleDateString(undefined, { day: "numeric", month: "short" })}<span className="max-md:hidden">. After that, nobody can edit with the link.</span></span> : null}
        {room.error && !ended && !offline ? <span className="ml-2 text-danger">{room.error}</span> : null}
      </span>
      {ended || offline ? null : (
        // As wide for either word, so nothing beside it moves.
        <span role="status" className="flex w-[92px] shrink-0 items-center justify-end gap-1.5 text-ink-3">
          {room.status === "connecting" ? "Opening…" : room.saving ? "Saving…" : "Saved for all"}
        </span>
      )}
      {ended ? (
        <>
          {rec.role === "owner" ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<Link2 size={14} aria-hidden />}
              onClick={() => {
                // Stopped from another device, it ended sooner than this one knew.
                saveLive({ ...rec, expires: Math.min(rec.expires ?? Infinity, Date.now()) });
                onShare();
              }}
            >
              Share again
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={onLeave}>
            Got it
          </Button>
        </>
      ) : (
        <Button size="sm" variant="ghost" icon={<Link2 size={14} aria-hidden />} onClick={onShare}>
          Link
        </Button>
      )}
    </div>
  );
}

/** Above a live file: whether it's connected, who's here, and a way to invite more people. */
export function LiveBar({ rec, room, onInvite }: { rec: LiveFile; room: LiveProvider; onInvite: () => void }) {
  const toast = useToast();
  // Saved first: without its link, the file is only what has been saved into it.
  const leave = () =>
    void flushFile(rec.fileId)
      .then(() => forgetLive(rec.fileId))
      .catch((e: unknown) => toast.show({ message: e instanceof Error ? e.message : "This file couldn't be saved.", tone: "danger" }));
  if (rec.via === "link") return <LinkBar rec={rec} room={room} onShare={onInvite} onLeave={leave} />;
  const people = room.people();
  const ended = room.status === "closed" || (room.status === "gone" && rec.role === "owner");
  const tone = room.status === "live" ? "bg-ok" : ended || room.status === "denied" ? "bg-danger" : "bg-warn";
  const label =
    room.status === "live"
      ? `Live · ${room.peers} connected`
      : room.status === "connecting"
        ? "Connecting…"
        : room.status === "offline"
          ? "Offline · your changes are kept and merge when you reconnect"
          : ended
            ? "Sharing has ended. This copy is yours to keep."
            : room.status === "gone"
              ? "Not live right now. It joins again when its owner opens it; your changes are kept."
            : "Can't open this live file";
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle bg-sunken px-3 py-1.5 text-xs text-ink-2">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className={cx("size-2 rounded-full", tone)} />
        {label}
      </span>
      <span className="text-ink-3">{roleLabel[rec.role]}</span>
      {room.error && !ended && room.status !== "gone" ? <span className="text-danger">{room.error}</span> : null}
      <ul aria-label="People here" className="flex items-center gap-1">
        {people.map((u) => (
          <li key={u.id} title={u.me ? `${u.name} (you)` : u.name} className="flex rounded-full ring-2" style={{ ["--tw-ring-color" as string]: u.color }}>
            <Avatar name={u.name} url={u.picture} size={24} color={u.color} />
            <span className="sr-only">{u.me ? `${u.name} (you)` : u.name}</span>
          </li>
        ))}
      </ul>
      <span className="flex-1" />
      {ended || room.status === "gone" ? (
        <Button size="sm" variant="ghost" onClick={leave}>
          Stop showing as live
        </Button>
      ) : (
        <Button size="sm" variant="ghost" icon={<Radio size={14} aria-hidden />} onClick={onInvite}>
          {rec.role === "viewer" ? "Links" : "Invite"}
        </Button>
      )}
    </div>
  );
}
