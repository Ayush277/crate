"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useShell } from "@/components/shell/shell-context";
import { acquire, inviteOf, release, type LiveFile } from "@/lib/live/rooms";
import type { LiveProvider } from "@/lib/live/provider";

const noop = () => () => {};
const zero = () => 0;

/** The live connection for a file while the component is on screen, or null if the file isn't live. */
export function useRoom(rec: LiveFile | undefined): LiveProvider | null {
  const { prefs } = useShell();
  const [p, setP] = useState<LiveProvider | null>(null);
  const room = rec?.room;
  useEffect(() => {
    if (!rec) return;
    const provider = acquire(inviteOf(rec));
    setP(provider); // eslint-disable-line react-hooks/set-state-in-effect
    return () => {
      setP(null);
      release(rec.room);
    };
    // A record is replaced, not changed, so the room id is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);
  useEffect(() => {
    p?.setUser(displayName(prefs.liveName), prefs.liveColor);
  }, [p, prefs.liveName, prefs.liveColor]);
  // Re-render when its status, people or errors change.
  useSyncExternalStore(p ? p.subscribe : noop, p ? p.snapshot : zero, zero);
  return p;
}

export const displayName = (name: string) => name.trim() || "Guest";
