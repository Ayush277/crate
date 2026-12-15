"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "./client";

/**
 * Real usage numbers for the website, from Crate's account service:
 * - people: how many accounts exist (profiles are public, so only the count is read, no rows);
 * - online: how many browser tabs have the website or the app open right now, through Supabase
 *   Realtime presence. Each tab joins with a random id and nothing else, and leaves when it closes.
 * Both are null until known, and stay null on copies of Crate without accounts.
 */

const ROOM = "crate-online";
let channel: RealtimeChannel | null = null;
let users = 0;
let online: number | null = null;
const listeners = new Set<(n: number | null) => void>();

function publish() {
  listeners.forEach((l) => l(online));
}

function join() {
  users += 1;
  const sb = supabase();
  if (!sb || channel) return;
  const me = crypto.randomUUID();
  channel = sb.channel(ROOM, { config: { presence: { key: me } } });
  channel
    .on("presence", { event: "sync" }, () => {
      online = channel ? Object.keys(channel.presenceState()).length : null;
      publish();
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") void channel?.track({});
    });
}

function leave() {
  users -= 1;
  if (users > 0 || !channel) return;
  const sb = supabase();
  const c = channel;
  channel = null;
  online = null;
  void sb?.removeChannel(c);
  publish();
}

/** Counts this tab as online while mounted; returns how many are online, including this one. */
export function useOnlineNow(): number | null {
  const [n, setN] = useState<number | null>(online);
  useEffect(() => {
    listeners.add(setN);
    join();
    return () => {
      listeners.delete(setN);
      leave();
    };
  }, []);
  return n;
}

/** How many people have a Crate account, read once per page. */
export function usePeopleCount(): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    const sb = supabase();
    if (!sb) return;
    let live = true;
    void sb
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .then(({ count, error }) => {
        if (live && !error && typeof count === "number") setN(count);
      });
    return () => {
      live = false;
    };
  }, []);
  return n;
}
