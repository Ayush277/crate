"use client";

/**
 * What this copy of Crate is receiving: one phone at a time, and any number of collecting links. Kept
 * outside the pages, so opening a file that has just arrived doesn't cut off the next one.
 */
import { useSyncExternalStore } from "react";
import { z } from "zod";
import { fromB64, toB64 } from "@/lib/live/keys";
import { packKey, unpackKey } from "./code";
import { Host, makeRoom, type RoomInfo } from "./host";

const KEY = "crate.collect";
/** One link can't fill the disk. */
export const LINK_FILES = 300;

const schema = z.object({
  id: z.string(),
  title: z.string(),
  relay: z.string(),
  room: z.string(),
  priv: z.record(z.string(), z.unknown()),
  pub: z.string(),
  verify: z.record(z.string(), z.unknown()),
  ownerHash: z.string(),
  ownerToken: z.string(),
  folderId: z.string().nullable(),
  since: z.number(),
  count: z.number(),
  last: z.number().nullable(),
  /** What is being asked for, shown to the one sending. */
  asks: z.array(z.object({ text: z.string(), note: z.string(), got: z.boolean() })).optional(),
});
export type Collecting = z.infer<typeof schema>;

export interface Got {
  /** The file in the library. */
  id: string;
  name: string;
  size: number;
}

/** Puts a file in the library. Set by the app's shell, which is where the library is. */
export interface Keeper {
  fromPhone: (f: File) => Promise<Got>;
  collected: (f: File, from: string, link: Collecting) => Promise<void>;
}

interface State {
  phone: { host: Host; got: Got[] } | null;
  links: Collecting[];
  /** Running here. Another tab of Crate may have them instead. */
  live: ReadonlyMap<string, Host>;
}
const EMPTY: State = { phone: null, links: [], live: new Map() };
let state: State | null = null;
let keeper: Keeper | null = null;
const listeners = new Set<() => void>();

function read(): Collecting[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[];
    return (Array.isArray(list) ? list : []).flatMap((x) => {
      const r = schema.safeParse(x);
      return r.success ? [r.data] : [];
    });
  } catch {
    return [];
  }
}
const now = (): State => (state ??= { ...EMPTY, links: read() });
function set(patch: Partial<State>) {
  state = { ...now(), ...patch };
  listeners.forEach((l) => l());
}
function saveLinks(links: Collecting[]) {
  localStorage.setItem(KEY, JSON.stringify(links));
  set({ links });
}
/** One more file came in, and this is the folder they go to. */
export const countFile = (id: string, folderId: string | null) => saveLinks(read().map((l) => (l.id === id ? { ...l, folderId, count: l.count + 1, last: Date.now() } : l)));

const subscribe = (l: () => void) => {
  const other = (e: StorageEvent) => e.key === KEY && set({ links: read() });
  listeners.add(l);
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", other);
  };
};
export const useSendState = (): State => useSyncExternalStore(subscribe, now, () => EMPTY);
/** Redraws while files arrive. */
export const useHost = (h: Host | null) => useSyncExternalStore(h ? h.subscribe : () => () => undefined, h ? h.snapshot : () => 0, () => 0);

export function setKeeper(k: Keeper | null) {
  keeper = k;
}

// ---- Phone to computer -------------------------------------------------------------------------

export async function startPhone(relay: string): Promise<void> {
  if (now().phone) return;
  const info = await makeRoom("pair", relay);
  if (now().phone) return;
  const host: Host = new Host(info, {
    title: () => "",
    may: () => null,
    file: async (f) => {
      if (!keeper) throw new Error("not ready");
      const got = await keeper.fromPhone(f);
      const p = now().phone;
      if (p?.host === host) set({ phone: { ...p, got: [got, ...p.got] } });
    },
  });
  set({ phone: { host, got: [] } });
}
export function stopPhone(): void {
  now().phone?.host.end(true);
  set({ phone: null });
}

// ---- Collecting links --------------------------------------------------------------------------

export async function startLink(title: string, relay: string, more: Partial<Pick<Collecting, "folderId" | "asks">> = {}): Promise<Collecting> {
  const info = await makeRoom("collect", relay);
  const link: Collecting = {
    id: crypto.randomUUID(),
    title,
    relay,
    room: info.room,
    priv: { ...(await packKey(info.keys)) },
    pub: toB64(info.keys.pub),
    verify: { ...info.make.verify },
    ownerHash: info.make.ownerHash,
    ownerToken: info.ownerToken,
    folderId: null,
    since: Date.now(),
    count: 0,
    last: null,
    ...more,
  };
  saveLinks([...read(), link]);
  return link;
}
/** Changes what a link asks for, also on a page that's open at the other end. */
export function setAsks(id: string, asks: NonNullable<Collecting["asks"]>): void {
  const link = read().find((l) => l.id === id);
  if (!link || JSON.stringify(link.asks) === JSON.stringify(asks)) return;
  saveLinks(read().map((l) => (l.id === id ? { ...l, asks } : l)));
  now().live.get(id)?.tell();
}

export function endLink(id: string): void {
  const host = now().live.get(id);
  const live = new Map(now().live);
  live.delete(id);
  set({ live });
  host?.end(true);
  saveLinks(read().filter((l) => l.id !== id));
}

export const endAllLinks = () => read().forEach((l) => endLink(l.id));

async function open(link: Collecting): Promise<Host> {
  const info: RoomInfo = {
    mode: "collect",
    relay: link.relay,
    room: link.room,
    keys: { priv: await unpackKey(link.priv as JsonWebKey), pub: fromB64(link.pub) },
    make: { verify: link.verify as JsonWebKey, ownerHash: link.ownerHash },
    ownerToken: link.ownerToken,
  };
  const current = () => now().links.find((l) => l.id === link.id);
  return new Host(info, {
    title: () => current()?.title ?? link.title,
    asks: () => current()?.asks,
    may: () => {
      const l = current();
      return !l ? "This link has been stopped." : l.count >= LINK_FILES ? "This link has all the files it can take. Ask for a new one." : null;
    },
    file: async (f, from) => {
      const l = current();
      if (!l || !keeper) throw new Error("not ready");
      await keeper.collected(f, from, l);
    },
  });
}

/** Keeps every link in `links` running, in this tab. Returns how to stop. Links go on working next time. */
export function runLinks(): () => void {
  let stopped = false;
  const opening = new Set<string>();
  const sync = () => {
    if (stopped) return;
    const { links, live } = now();
    const gone = [...live].filter(([id]) => !links.some((l) => l.id === id));
    if (gone.length) {
      const next = new Map(live);
      for (const [id, h] of gone) {
        next.delete(id);
        h.end(false);
      }
      set({ live: next });
      return;
    }
    for (const l of links) {
      if (live.has(l.id) || opening.has(l.id)) continue;
      opening.add(l.id);
      void open(l)
        .then((h) => {
          if (stopped || !now().links.some((x) => x.id === l.id)) h.end(false);
          else set({ live: new Map(now().live).set(l.id, h) });
        }, () => undefined)
        .finally(() => opening.delete(l.id));
    }
  };
  const off = subscribe(sync);
  sync();
  return () => {
    stopped = true;
    off();
    for (const h of now().live.values()) h.end(false);
    set({ live: new Map() });
  };
}
