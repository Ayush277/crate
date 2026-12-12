"use client";

import { Button, cx } from "@crate/ui";
import { Radio } from "lucide-react";
import type { LiveProvider } from "@/lib/live/provider";
import { forgetLive, roleLabel, type LiveFile } from "@/lib/live/rooms";

/** Above a live file: whether it's connected, who's here, and a way to invite more people. */
export function LiveBar({ rec, room, onInvite }: { rec: LiveFile; room: LiveProvider; onInvite: () => void }) {
  const people = room.people();
  const ended = room.status === "closed" || room.status === "gone";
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
            : "Can't open this live file";
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle bg-sunken px-3 py-1.5 text-xs text-ink-2">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className={cx("size-2 rounded-full", tone)} />
        {label}
      </span>
      <span className="text-ink-3">{roleLabel[rec.role]}</span>
      {room.error && !ended ? <span className="text-danger">{room.error}</span> : null}
      <ul aria-label="People here" className="flex items-center gap-1">
        {people.map((u) => (
          <li key={u.id} title={u.me ? `${u.name} (you)` : u.name} className="flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-surface" style={{ background: u.color }}>
            <span aria-hidden>{initials(u.name)}</span>
            <span className="sr-only">{u.me ? `${u.name} (you)` : u.name}</span>
          </li>
        ))}
      </ul>
      <span className="flex-1" />
      {ended ? (
        <Button size="sm" variant="ghost" onClick={() => void forgetLive(rec.fileId)}>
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

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase())
    .join("") || "?";
