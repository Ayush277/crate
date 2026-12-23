"use client";

import { useToast } from "@crate/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { driveSyncSetUp } from "@/lib/sync/client-id";
import { connectDrive, currentToken, DriveAuthError, forgetToken, stopWaitingForDrive } from "@/lib/sync/drive";
import { useNewerApp, useOnDesktop } from "@/lib/desktop/native";
import { emptyBase, librarySignature } from "@/lib/sync/plan";
import { runSync, type SyncMemory, type SyncProgress } from "@/lib/sync/run";

export type DriveSyncState = "off" | "connecting" | "syncing" | "synced" | "reconnect" | "error";

interface SyncValue {
  /** Whether this copy of Crate has Google Drive sync set up at all. */
  driveSetUp: boolean;
  /** The Mac app, but a copy from before it could sync: it needs the newest download. */
  oldApp: boolean;
  driveOn: boolean;
  state: DriveSyncState;
  lastSyncedAt: number | null;
  progress: SyncProgress | null;
  message: string | null;
  /** From a click: asks Google for access, then syncs. */
  turnOnDrive: () => Promise<void>;
  turnOffDrive: () => void;
  /** What Google Drive held after the last sync, and whose Drive it is. */
  cloud: { files: number; account: string | null } | null;
  syncNow: () => Promise<void>;
}

const SyncContext = createContext<SyncValue | null>(null);

export function useSync(): SyncValue {
  const v = useContext(SyncContext);
  if (!v) throw new Error("useSync must be used inside SyncProvider");
  return v;
}

interface Saved {
  on: boolean;
  memory: SyncMemory;
}

const keyFor = (userId: string) => `crate.sync.drive.v1:${userId}`;

function load(userId: string): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(userId)) ?? "null") as Saved | null;
    if (raw && typeof raw.on === "boolean" && raw.memory?.base) return raw;
  } catch {
    // Unreadable: start again; the first sync rebuilds it.
  }
  return { on: false, memory: { base: emptyBase(), lastSyncedAt: null } };
}

function save(userId: string, s: Saved) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(s));
  } catch {
    // Storage full or blocked: sync still works this session.
  }
}

/**
 * Google Drive sync, per Crate account: on/off, when it runs, and what it says. It syncs when Crate
 * opens, a few seconds after the library changes, when the window comes back into focus, and every
 * minute while it's on screen. When Google's access runs out it tries to renew it quietly, then asks to Reconnect.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const lib = useLibrary();
  const toast = useToast();
  const desktop = useOnDesktop();
  const newer = useNewerApp();
  const userId = account.status === "signed-in" ? (account.user?.id ?? null) : null;
  const email = account.user?.email ?? null;
  // What this computer remembers for this account, and any change made since it was read.
  const loaded = useMemo(() => (userId ? load(userId) : null), [userId]);
  const [changed, setChanged] = useState<{ id: string; saved: Saved } | null>(null);
  const saved = changed && changed.id === userId ? changed.saved : loaded;
  const [rawState, setState] = useState<DriveSyncState>("synced");
  const state: DriveSyncState = saved?.on ? rawState : "off";
  const syncRef = useRef<(interactive: boolean) => Promise<void>>(async () => {});
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  const syncedSig = useRef<string | null>(null);
  const savedRef = useRef<Saved | null>(null);
  const warned = useRef(false);
  const live = useRef({ lib, toast, userId, email });
  useEffect(() => {
    live.current = { lib, toast, userId, email };
    savedRef.current = saved;
  });

  useEffect(() => {
    syncedSig.current = null;
    warned.current = false;
  }, [userId]);

  const persist = useCallback((next: Saved) => {
    const id = live.current.userId;
    if (!id) return;
    save(id, next);
    savedRef.current = next;
    setChanged({ id, saved: next });
  }, []);

  const sync = useCallback(
    async (interactive = false) => {
      const s = savedRef.current;
      const { lib, toast, userId, email } = live.current;
      if (!s?.on || !userId || lib.status.state !== "ready") return;
      if (running.current) {
        again.current = true;
        return;
      }
      running.current = true;
      try {
        do {
          again.current = false;
          if (!currentToken()) {
            setState("connecting");
            await connectDrive({ interactive, hint: email });
          }
          setState("syncing");
          setMessage(null);
          const { result, memory, signature } = await runSync(live.current.lib.withBackend, savedRef.current!.memory, setProgress);
          persist({ on: true, memory });
          // The library as sync left it: no need to sync again until it changes from here.
          syncedSig.current = signature;
          setProgress(null);
          setState("synced");
          if (result.failed.length) {
            const first = result.failed[0]!;
            const text = result.failed.length === 1 ? `“${first.name}” didn't sync: ${first.reason}` : `${result.failed.length} files didn't sync. First: “${first.name}”: ${first.reason}`;
            setMessage(text);
            toast.show({ message: text, tone: "danger", duration: 8000 });
          }
        } while (again.current);
      } catch (e) {
        setProgress(null);
        if (e instanceof DriveAuthError) {
          forgetToken();
          setState("reconnect");
          setMessage(e.message);
          if (!warned.current && !interactive) {
            warned.current = true;
            toast.show({ message: "Google Drive sync is paused until you reconnect.", action: { label: "Reconnect", onClick: () => void syncRef.current(true) }, duration: 10000 });
          }
        } else {
          setState("error");
          setMessage(e instanceof Error ? e.message : "Sync didn't finish.");
        }
      } finally {
        running.current = false;
      }
    },
    [persist],
  );

  useEffect(() => {
    syncRef.current = sync;
  }, [sync]);

  // When the library changes (here or in another tab), sync a few seconds later.
  const ready = lib.status.state === "ready";
  const sig = useMemo(() => (ready ? librarySignature(lib.snapshot) : null), [ready, lib.snapshot]);
  useEffect(() => {
    if (!saved?.on || !sig) return;
    if (syncedSig.current === null) {
      syncedSig.current = sig;
      // First look after loading: sync now.
      const t = setTimeout(() => void sync(false), 800);
      return () => clearTimeout(t);
    }
    if (sig === syncedSig.current) return;
    syncedSig.current = sig;
    const t = setTimeout(() => void sync(false), 6000);
    return () => clearTimeout(t);
  }, [saved?.on, sig, sync]);

  // Every minute, and on coming back to the window, for changes made on other computers.
  useEffect(() => {
    if (!saved?.on) return;
    // After Google's access runs out, only a click can bring it back: no point asking every minute.
    const look = () => {
      if (document.visibilityState === "visible" && currentToken()) void sync(false);
    };
    const every = setInterval(look, 60_000);
    const onFocus = () => {
      if (document.visibilityState !== "visible") return;
      const last = savedRef.current?.memory.lastSyncedAt ?? 0;
      if (Date.now() - last > 15_000) void sync(false);
    };
    addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(every);
      removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [saved?.on, sync]);

  const turnOnDrive = useCallback(async () => {
    const s = savedRef.current;
    if (!s) return;
    warned.current = false;
    persist({ ...s, on: true });
    savedRef.current = { ...s, on: true };
    await sync(true);
  }, [persist, sync]);

  const turnOffDrive = useCallback(() => {
    const s = savedRef.current;
    if (!s) return;
    persist({ ...s, on: false });
    stopWaitingForDrive();
    forgetToken();
    setState("synced");
    setMessage(null);
  }, [persist]);

  const syncNow = useCallback(() => sync(true), [sync]);

  const value = useMemo<SyncValue>(
    () => ({
      driveSetUp: driveSyncSetUp && (!desktop || newer === true),
      oldApp: desktop && newer === false,
      driveOn: !!saved?.on,
      state,
      lastSyncedAt: saved?.memory.lastSyncedAt ?? null,
      cloud: saved?.memory.cloud ?? null,
      progress,
      message,
      turnOnDrive,
      turnOffDrive,
      syncNow,
    }),
    [saved, desktop, newer, state, progress, message, turnOnDrive, turnOffDrive, syncNow],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}
