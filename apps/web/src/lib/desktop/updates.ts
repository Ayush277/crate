import { useSyncExternalStore } from "react";
import { call, onDesktop } from "./native";

/**
 * Updates for the Mac app. Each time Crate's website changes, the same build is published for the app,
 * which downloads, checks and installs it (apps/desktop/src-tauri/src/updates.rs). The page only says "look" and
 * "install"; it can't choose where an update comes from.
 */
export interface Update {
  version: string;
  /** What changed, in the words of the latest change. */
  title: string;
  size: number;
  /** It needs a newer Mac app, which this one can't install by itself. */
  needsApp: boolean;
}

export interface UpdateState {
  update: Update | null;
  /** The pop-up is showing. */
  open: boolean;
  step: "idle" | "installing" | "restarting";
  error: string | null;
}

const NONE: UpdateState = { update: null, open: false, step: "idle", error: null };
let state = NONE;
const listeners = new Set<() => void>();
const set = (patch: Partial<UpdateState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export function useUpdate(): UpdateState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => NONE,
  );
}

export const showUpdate = (open: boolean) => set({ open, error: null });

/** Pop up once per update and window; the title bar's Update button stays until it's installed. */
let shown: string | null = null;

/** Looks for an update. Returns whether there is one. */
export async function checkForUpdate(popUp: boolean): Promise<boolean> {
  if (!onDesktop() || state.step !== "idle") return !!state.update;
  const update = await call<Update | null>("update_check");
  const open = !!update && (popUp || state.open) && (shown !== update.version || state.open);
  if (open) shown = update.version;
  set({ update, open });
  return !!update;
}

/** Whether an editor still has changes it hasn't saved: they say so when asked if the page may close. */
const unsaved = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

export async function installUpdate(reload: () => void = () => window.location.reload()): Promise<void> {
  if (state.step !== "idle") return;
  set({ step: "installing", error: null });
  try {
    await call("update_install");
    set({ step: "restarting" });
    // Editors save within a second or two of typing; give them time before the page reloads.
    for (let i = 0; i < 40 && unsaved(); i++) await new Promise((r) => setTimeout(r, 250));
    if (unsaved()) {
      set({ step: "idle", update: null, open: false });
      throw new Error("The update is ready, but a file still has unsaved changes. Save it, then quit and open Crate again.");
    }
    reload();
  } catch (e) {
    set({ step: "idle", error: e instanceof Error ? e.message : "The update didn't install." });
    throw e;
  }
}

/** Tells the app this build started properly, so it's kept. */
export const confirmUpdate = () => call<void>("update_confirm");

/** For tests. */
export const resetUpdates = () => {
  shown = null;
  state = NONE;
};
