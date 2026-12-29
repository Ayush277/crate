"use client";

import { copyName, type FileRecord } from "@crate/file-core";
import { Button, cx, useToast } from "@crate/ui";
import { AlertTriangle, Check, CircleDashed, History, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { onFlush } from "@/lib/editing/bus";
import { Autosave, saveStateLabel, type SaveState } from "@/lib/editing/autosave";
import { SaveSpot } from "./save-spot";
import type { Draft } from "@/lib/library/store";
import { tabId, tabOpen } from "@/lib/library/tab-presence";

export interface Session<T> {
  state: SaveState;
  change: (value: T) => void;
  retry: () => void;
  /** A draft left by a tab that closed before saving, until restored or discarded. */
  recovery: Draft | null | undefined;
  resolveRecovery: (restore: boolean) => Promise<T | null>;
  /** After a conflict: keep this version as a new file and open it. */
  saveAsCopy: () => Promise<void>;
  /** Drops unsaved changes (and their draft) without saving them. */
  discard: () => Promise<void>;
}

/**
 * Connects an editor to storage: drafts on every change, autosave to the file, a warning before
 * leaving with unsaved changes, recovery of drafts from closed tabs, and conflict handling.
 */
export function useEditorSession<T>({ file, kind, serialize }: { file: FileRecord; kind: Draft["kind"]; serialize: (value: T) => Blob | Promise<Blob> }): Session<T> {
  const { saveContent, drafts, createFile, snapshot } = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<SaveState>({ state: "saved", at: null });
  const [recovery, setRecovery] = useState<Draft | null | undefined>(undefined);
  const base = useRef(file.modifiedAt);
  const latest = useRef<T | null>(null);
  const serializeRef = useRef(serialize);
  const auto = useRef<Autosave<T> | null>(null);
  const fileRef = useRef(file);
  const snapRef = useRef(snapshot);

  useEffect(() => {
    serializeRef.current = serialize;
    fileRef.current = file;
    snapRef.current = snapshot;
  });

  useEffect(() => {
    const a = new Autosave<T>({
      save: async (v) => {
        const next = await saveContent(fileRef.current, await serializeRef.current(v), base.current);
        base.current = next.modifiedAt;
      },
      draft: (v) =>
        v === null ? drafts.remove(file.id) : drafts.put({ fileId: file.id, kind, data: v, baseModifiedAt: base.current, updatedAt: Date.now(), tabId: tabId() }),
      onState: setState,
    });
    auto.current = a;
    const off = onFlush(file.id, async () => {
      await a.flush();
      if (a.pending) throw new Error("Your last changes to this file couldn't be saved. Fix that first.");
    });
    const warn = (e: BeforeUnloadEvent) => {
      if (a.pending) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      off();
      window.removeEventListener("beforeunload", warn);
      // Leaving the page (or another file) saves what's pending; the draft covers a failure.
      void a.flush().finally(() => a.dispose());
    };
  }, [file.id, kind, saveContent, drafts]);

  useEffect(() => {
    let cancelled = false;
    drafts
      .get(file.id)
      // A draft another open tab is still writing isn't lost work: that tab saves it or reports the conflict.
      .then(async (d) => (d && (await tabOpen(d.tabId)) ? null : d))
      .then(
        (d) => !cancelled && setRecovery(d),
        () => !cancelled && setRecovery(null),
      );
    return () => {
      cancelled = true;
    };
  }, [file.id, drafts]);

  const change = useCallback((v: T) => {
    latest.current = v;
    auto.current?.change(v);
  }, []);

  const retry = useCallback(() => void auto.current?.retry(), []);

  const resolveRecovery = useCallback(
    async (restore: boolean): Promise<T | null> => {
      const d = recovery;
      setRecovery(null);
      if (!d) return null;
      if (!restore) {
        await drafts.remove(file.id).catch(() => {});
        return null;
      }
      // Restoring is a deliberate choice to replace what's in the file now.
      base.current = fileRef.current.modifiedAt;
      const v = d.data as T;
      change(v);
      return v;
    },
    [recovery, drafts, file.id, change],
  );

  const saveAsCopy = useCallback(async () => {
    if (latest.current === null) return;
    const f = fileRef.current;
    try {
      const copy = await createFile(copyName(f.name, takenNames(snapRef.current, f.folderId)), f.folderId, await serializeRef.current(latest.current));
      auto.current?.dispose();
      await drafts.remove(f.id).catch(() => {});
      toast.show({ message: `Saved your version as “${copy.name}”.` });
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't save a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  }, [createFile, drafts, router, toast]);

  const discard = useCallback(async () => {
    auto.current?.dispose();
    await drafts.remove(file.id).catch(() => {});
  }, [drafts, file.id]);

  return { state, change, retry, recovery, resolveRecovery, saveAsCopy, discard };
}

/** Always-visible save state, beside the file's name; failed saves offer Retry. */
export function SaveStatus({ session, sep = false }: { session: Pick<Session<unknown>, "state" | "retry">; sep?: boolean }) {
  const s = session.state;
  const icon =
    s.state === "saved" ? <Check size={13} aria-hidden /> : s.state === "saving" ? <Loader2 size={13} aria-hidden className="animate-spin motion-reduce:animate-none" /> : s.state === "dirty" ? <CircleDashed size={13} aria-hidden /> : <AlertTriangle size={13} aria-hidden />;
  return (
    <SaveSpot widest="Unsaved changes" sep={sep}>
      <span role="status" data-testid="save-status" className={cx("inline-flex items-center gap-1 whitespace-nowrap text-xs", s.state === "failed" ? "font-medium text-danger" : s.state === "saved" ? "text-ink-2" : "text-ink")}>
        {icon}
        {saveStateLabel(s)}
      </span>
      {s.state === "failed" && !s.conflict ? (
        <button type="button" onClick={session.retry} className="ml-1.5 rounded-xs text-xs font-medium text-accent underline underline-offset-2 outline-none focus-visible:shadow-focus">
          Retry
        </button>
      ) : null}
    </SaveSpot>
  );
}

/** Explains a conflict and offers both ways out; nothing is lost either way. */
export function ConflictNotice({ session, onReload }: { session: Pick<Session<unknown>, "state" | "saveAsCopy" | "discard">; onReload: () => void }) {
  if (session.state.state !== "failed" || !session.state.conflict) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-danger/30 bg-danger/10 px-3 py-2 text-xs text-ink">
      <AlertTriangle size={14} aria-hidden className="shrink-0 text-danger" />
      <span className="flex-1">This file was saved in another tab or window after you opened it, so your changes weren&apos;t saved over it.</span>
      <Button size="xs" variant="primary" onClick={() => void session.saveAsCopy()}>
        Save my version as a copy
      </Button>
      <Button size="xs" onClick={() => void session.discard().then(onReload)}>
        Discard mine, load theirs
      </Button>
    </div>
  );
}

/** Shown instead of the editor when a closed tab left unsaved changes, so nothing overwrites them first. */
export function RecoveryPrompt({ draft, file, onChoose }: { draft: Draft; file: FileRecord; onChoose: (restore: boolean) => void }) {
  const when = new Date(draft.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div role="alertdialog" aria-labelledby="recover-title" aria-describedby="recover-body" className="mx-auto flex max-w-[460px] flex-col gap-3 p-8">
      <div className="grid size-10 place-items-center rounded-md bg-sunken text-accent">
        <History size={18} aria-hidden />
      </div>
      <h3 id="recover-title" className="text-md font-semibold">
        Recover unsaved changes?
      </h3>
      <p id="recover-body" className="text-sm text-ink-2">
        Changes to “{file.name}” from {when} weren&apos;t saved before the tab closed.
        {draft.baseModifiedAt !== file.modifiedAt ? " The file has been saved since then; restoring replaces that version." : ""}
      </p>
      <div className="flex gap-2">
        <Button variant="primary" autoFocus onClick={() => onChoose(true)}>
          Restore changes
        </Button>
        <Button onClick={() => onChoose(false)}>Discard them</Button>
      </div>
    </div>
  );
}
