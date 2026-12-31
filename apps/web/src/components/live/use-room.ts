"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useShell } from "@/components/shell/shell-context";
import { useAccount } from "@/components/account/account-context";
import { acquire, inviteOf, keepFor, release, type LiveFile } from "@/lib/live/rooms";
import type { LiveProvider } from "@/lib/live/provider";

const noop = () => () => {};
const zero = () => 0;

/** The live connection for a file while the component is on screen, or null if the file isn't live. */
export function useRoom(rec: LiveFile | undefined): LiveProvider | null {
  const { prefs } = useShell();
  const { profile } = useAccount();
  const [p, setP] = useState<LiveProvider | null>(null);
  const room = rec?.room;
  useEffect(() => {
    if (!rec) return;
    const provider = acquire(inviteOf(rec), { keep: keepFor(rec) });
    setP(provider); // eslint-disable-line react-hooks/set-state-in-effect
    return () => {
      setP(null);
      release(rec.room);
    };
    // A record is replaced, not changed, so the room id is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);
  useEffect(() => {
    // A name typed for live editing wins; otherwise the profile's name. The picture is the profile's.
    p?.setUser(displayName(prefs.liveName || profile?.display_name || ""), prefs.liveColor, profile?.avatar_url ?? null);
  }, [p, prefs.liveName, prefs.liveColor, profile?.display_name, profile?.avatar_url]);
  // Re-render when its status, people or errors change.
  useSyncExternalStore(p ? p.subscribe : noop, p ? p.snapshot : zero, zero);
  return p;
}

export const displayName = (name: string) => name.trim() || "Guest";
