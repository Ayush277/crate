"use client";

import { useToast } from "@crate/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { say, someNames, spokenFor } from "@/lib/notices";
import { fileHref } from "@/lib/places";
import { driveSyncSetUp } from "@/lib/sync/client-id";
import { connectDrive, currentToken, DriveAuthError, forgetDrive, forgetToken, setDriveOwner, staysConnected, stopWaitingForDrive } from "@/lib/sync/drive";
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
  /** Syncs by itself. Off: only when someone presses Sync now. */
  auto: boolean;
  setAuto: (on: boolean) => void;
  /** Google's access renews itself here, so there's no reconnecting. */
  lasting: boolean;
}

const SyncContext = createContext<SyncValue | null>(null);

export function useSync(): SyncValue {
  const v = useContext(SyncContext);
  if (!v) throw new Error("useSync must be used inside SyncProvider");
  return v;
}

interface Saved {
  on: boolean;
  /** Missing in what older versions saved: on. */
  auto?: boolean;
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
 * minute while it's on screen, unless Auto sync is off. When Google's access runs out it's renewed quietly
 * where it can be, and only then asks to Reconnect.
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

  // Before the effects that sync: whose Drive this is.
  const status = account.status;
  useEffect(() => {
    setDriveOwner(userId);
    // Signed out on a computer someone else may use: the hour of access left goes too.
    if (status === "signed-out") forgetToken();
    syncedSig.current = null;
    warned.current = false;
  }, [userId, status]);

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
            // The Google account sync uses, which needn't be the one that signs in to Crate.
            await connectDrive({ interactive, hint: s.memory.cloud?.account ?? email });
          }
          setState("syncing");
          setMessage(null);
          const { result, memory, signature } = await runSync(live.current.lib.withBackend, savedRef.current!.memory, setProgress, (id) => spokenFor([id]));
          persist({ ...savedRef.current!, on: true, memory });
          // The library as sync left it: no need to sync again until it changes from here.
          syncedSig.current = signature;
          setProgress(null);
          setState("synced");
          const { got } = result;
          if (got.length === 1) say({ id: `file:${got[0]!.id}`, tone: "good", about: "sync", title: `“${got[0]!.name}” came in by sync`, href: fileHref(got[0]!.id) }, [got[0]!.id]);
          else if (got.length) say({ id: `synced:${got[0]!.id}`, tone: "good", about: "sync", title: `${got.length} files came in by sync`, note: someNames(got.map((g) => g.name), (n) => `${n} more`, "and"), href: "/app/recent/" }, got.map((g) => g.id));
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

  const auto = !!saved?.on && saved.auto !== false;
  // When the library changes (here or in another tab), sync a few seconds later.
  const ready = lib.status.state === "ready";
  const sig = useMemo(() => (ready ? librarySignature(lib.snapshot) : null), [ready, lib.snapshot]);
  useEffect(() => {
    if (!auto || !sig) return;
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
  }, [auto, sig, sync]);

  // Every minute, and on coming back to the window, for changes made on other computers.
  useEffect(() => {
    if (!auto) return;
    // Without lasting access, only a click brings it back once it runs out: no point asking every minute.
    const look = () => {
      if (document.visibilityState === "visible" && (currentToken() || staysConnected())) void sync(false);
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
  }, [auto, sync]);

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
    forgetDrive();
    setState("synced");
    setMessage(null);
  }, [persist]);

  // Pressed with the access gone but renewable: there's nothing to ask Google's window for.
  const syncNow = useCallback(() => sync(!staysConnected()), [sync]);
  const setAuto = useCallback(
    (on: boolean) => {
      const s = savedRef.current;
      if (!s) return;
      persist({ ...s, auto: on });
      if (on) syncedSig.current = null;
    },
    [persist],
  );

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
      auto,
      setAuto,
      // Read again whenever a sync starts or ends, which is when it can change.
      lasting: state !== "off" && staysConnected(),
    }),
    [saved, auto, setAuto, desktop, newer, state, progress, message, turnOnDrive, turnOffDrive, syncNow],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}
