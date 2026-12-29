"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, NameText } from "@crate/ui";
import { FilePlus2, Loader2, Plus, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ProofPane } from "@/components/boards/board-parts";
import { ItemGlyph } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { FREE_WARNING, PROVIDERS, whereItGoes } from "@/lib/ai/providers";
import { chosenModel } from "@/lib/ai/ai";
import type { Proof } from "@/lib/canvas/model";
import { fileHref, hrefParam } from "@/lib/places";
import { useAi, chooseAi } from "@/components/ai/use-ai";

/** Files named in the page's address, as when a job is started from a file. */
export function useStartFiles(): FileRecord[] {
  const { href } = useShell();
  const { snapshot, status } = useLibrary();
  const ids = hrefParam(href, "f") ?? "";
  return useMemo(() => (status.state === "ready" ? ids.split(",").flatMap((id) => snapshot.files.find((f) => f.id === id) ?? []) : []), [ids, snapshot.files, status.state]);
}

/** Choosing the files a job works on: drop them, or pick them. */
export function DropFiles({ title, note, accept, many = false, icon, action = "Choose files", compact = false, onFiles }: { title: string; note: string; accept: (f: FileRecord) => boolean; many?: boolean; icon?: ReactNode; action?: string; /** One low line, where it isn't the main thing on the page. */ compact?: boolean; onFiles: (files: FileRecord[]) => void }) {
  const { importFiles } = useLibrary();
  const [picking, setPicking] = useState(false);
  const [over, setOver] = useState(false);
  const [state, setState] = useState<"adding" | "wrong" | null>(null);
  return (
    <>
      <div
        data-own-drop
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          const files = [...e.dataTransfer.files];
          if (!files.length) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          setState("adding");
          void importFiles(files, null).then((done) => {
            const got = done.flatMap((r) => (r.status === "added" ? [r.record] : [])).filter(accept);
            setState(got.length ? null : "wrong");
            if (got.length) onFiles(many ? got : got.slice(0, 1));
          });
        }}
        className={cx("flex items-center gap-3 rounded-xl border border-dashed transition-colors", compact ? "flex-wrap px-4 py-3" : "flex-col px-6 py-12 text-center", over ? "border-accent bg-accent/8" : "border-line-strong bg-surface")}
      >
        <span className={cx("grid shrink-0 place-items-center bg-accent/10 text-accent", compact ? "size-9 rounded-lg" : "size-12 rounded-xl")}>{icon ?? <FilePlus2 size={22} aria-hidden />}</span>
        <div className={compact ? "min-w-[180px] flex-1" : undefined}>
          <p className={cx("tracking-[-0.01em] text-ink", compact ? "text-sm font-medium" : "text-md font-semibold")}>{title}</p>
          <p className={cx("text-ink-2", compact ? "text-xs" : "mx-auto mt-1 max-w-[52ch] text-sm")}>{note}</p>
        </div>
        <Button variant={compact ? "secondary" : "primary"} size={compact ? "sm" : "md"} disabled={state === "adding"} icon={state === "adding" ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Plus size={14} aria-hidden />} onClick={() => setPicking(true)}>
          {state === "adding" ? "Adding…" : action}
        </Button>
        {state === "wrong" ? (
          <p role="alert" className="text-xs text-warn">
            That kind of file can&apos;t be used here.
          </p>
        ) : null}
      </div>
      {picking ? <PickFiles title={title} many={many} accept={accept} action="Use" onPick={onFiles} onClose={() => setPicking(false)} /> : null}
    </>
  );
}

export function FileChip({ file, onRemove }: { file: Pick<FileRecord, "id" | "name"> & Partial<FileRecord>; onRemove?: () => void }) {
  const { snapshot } = useLibrary();
  const rec = snapshot.files.find((f) => f.id === file.id);
  return (
    <span className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-md border border-line-subtle bg-surface pl-1.5 pr-1.5 text-sm text-ink">
      {rec ? <ItemGlyph item={{ type: "file", file: rec }} /> : null}
      <NameText name={file.name} className="max-w-[260px]" />
      {onRemove ? (
        <IconButton label={`Remove ${file.name}`} size="xs" onClick={onRemove}>
          <X size={12} aria-hidden />
        </IconButton>
      ) : null}
    </span>
  );
}

/** A place in a file, open beside the job's own list. On a phone it comes up from the bottom. */
export function useProof() {
  const [proof, setProof] = useState<Proof | null>(null);
  const { snapshot } = useLibrary();
  const { navigate } = useShell();
  const close = useCallback(() => setProof(null), []);
  const pane = proof ? (
    <div className="crate-job-proof relative z-20 w-[min(500px,46%)] shrink-0 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-[var(--z-dialog)] max-md:w-full">
      <ProofPane
        key={proof.id}
        proof={proof}
        file={snapshot.files.find((f) => f.id === proof.id) ?? null}
        className="sticky top-3 h-[min(calc(100dvh-140px),860px)] w-full overflow-hidden rounded-xl border shadow-1 max-md:static max-md:h-[62dvh] max-md:rounded-b-none max-md:shadow-2"
        onOpen={() => navigate(fileHref(proof.id))}
        onClose={close}
      />
    </div>
  ) : null;
  return { proof, show: setProof, close, pane };
}

/** Where the words go, said once under a job's button, or a way to choose an AI. */
export function AiNote({ without }: { /** What the job still does with no AI. */ without?: string }) {
  const { prefs } = useShell();
  const { ready } = useAi();
  const id = prefs.aiProvider === "none" ? null : prefs.aiProvider;
  if (!ready || !id)
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
        {without}
        <button type="button" onClick={() => void chooseAi()} className="inline-flex items-center gap-1 rounded-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
          <Sparkles size={12} aria-hidden /> Connect a free AI
        </button>
      </p>
    );
  return (
    <p className="max-w-[70ch] text-xs text-ink-3">
      {whereItGoes(id)} {chosenModel(prefs, id) && id === "openrouter" ? "" : (FREE_WARNING[id] ?? "")} {id === "ollama" ? null : <span className="whitespace-nowrap">Using {PROVIDERS[id].name}.</span>}
    </p>
  );
}

/** Runs a job over a list of files one after another, with a stop. */
export function useStopper() {
  const ctrl = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => ctrl.current?.abort(), []);
  const run = useCallback(async (job: (signal: AbortSignal) => Promise<void>) => {
    ctrl.current?.abort();
    const mine = new AbortController();
    ctrl.current = mine;
    setBusy(true);
    try {
      await job(mine.signal);
    } finally {
      if (ctrl.current === mine) {
        ctrl.current = null;
        setBusy(false);
      }
    }
  }, []);
  const stop = useCallback(() => ctrl.current?.abort(), []);
  return { busy, run, stop };
}

export function Progress({ done, of, label }: { done: number; of: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={done} className="h-1.5 w-full overflow-hidden rounded-full bg-sunken">
      <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${of ? Math.max(3, (done / of) * 100) : 0}%` }} />
    </div>
  );
}
