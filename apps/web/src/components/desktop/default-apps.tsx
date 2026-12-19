"use client";

import { Button, cx, Dialog, FileTypeIcon, useToast } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CrateScene } from "@/components/crate-scene";
import { useShell } from "@/components/shell/shell-context";
import { defaultApps, listenDesktop, setDefaultApps, useOnDesktop, type DefaultKind } from "@/lib/desktop/native";

const ASKED_KEY = "crate.defaultApp.asked";

/** The ids match KINDS in apps/desktop/src-tauri/src/defaults.rs. `main` ones are in the one-click set. */
const KINDS: Record<string, { label: string; ext: string; family: FileFamily; main: boolean }> = {
  sheet: { label: "Excel", ext: "xlsx", family: "sheet", main: true },
  word: { label: "Word", ext: "docx", family: "doc", main: true },
  slides: { label: "PowerPoint", ext: "pptx", family: "slide", main: true },
  pdf: { label: "PDF", ext: "pdf", family: "pdf", main: true },
  csv: { label: "CSV", ext: "csv", family: "sheet", main: true },
  markdown: { label: "Markdown", ext: "md", family: "doc", main: true },
  text: { label: "Text", ext: "txt", family: "code", main: false },
  json: { label: "JSON", ext: "json", family: "code", main: false },
};

const isMain = (k: DefaultKind) => !!KINDS[k.id]?.main;

function useDefaultApps(active: boolean) {
  const toast = useToast();
  const [kinds, setKinds] = useState<DefaultKind[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      defaultApps().then(
        (k) => {
          setKinds(k);
          setProblem(null);
          return k;
        },
        (e: unknown) => {
          setProblem(e instanceof Error ? e.message : "Couldn't ask macOS which apps open your files.");
          return null;
        },
      ),
    [],
  );

  // The person can also change this in Finder, so look again whenever Crate comes back to the front.
  useEffect(() => {
    if (!active) return;
    void refresh();
    const again = () => void refresh();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [active, refresh]);

  const change = async (ids: string[], on: boolean, what: string): Promise<boolean> => {
    setBusy(what);
    try {
      const next = await setDefaultApps(ids, on);
      setKinds(next);
      const left = next.filter((k) => ids.includes(k.id) && k.crateOpens !== on);
      if (left.length) toast.show({ message: `macOS didn't change ${left.map((k) => KINDS[k.id]?.label ?? k.id).join(", ")}.`, tone: "danger" });
      return !left.length;
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "macOS didn't change the default app.", tone: "danger", duration: 8000 });
      void refresh();
      return false;
    } finally {
      setBusy(null);
    }
  };

  return { kinds, problem, busy, refresh, change };
}

/** Each kind of file, the app that opens it now, and a switch to make that Crate or give it back. */
function KindList({ kinds, busy, change }: { kinds: DefaultKind[]; busy: string | null; change: (ids: string[], on: boolean, what: string) => Promise<boolean> }) {
  return (
    <ul className="divide-y divide-line-subtle rounded-md border border-line-subtle">
      {kinds.map((k) => {
        const meta = KINDS[k.id];
        if (!meta) return null;
        return (
          <li key={k.id} className="flex items-center gap-3 px-3 py-2">
            <FileTypeIcon ext={meta.ext} family={meta.family} size={20} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">
                {meta.label} <span className="font-normal text-ink-3">{k.extensions.map((e) => `.${e}`).join(" ")}</span>
              </span>
              <span className="block truncate text-xs text-ink-3">{k.crateOpens ? "Opens in Crate" : k.current ? `Opens in ${k.current}` : "No app opens these yet"}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={k.crateOpens}
              aria-label={`Open ${meta.label} files in Crate`}
              disabled={busy !== null}
              onClick={() => void change([k.id], !k.crateOpens, k.id)}
              className={cx("relative h-[22px] w-[38px] shrink-0 rounded-full outline-none transition-colors focus-visible:shadow-focus disabled:opacity-60", k.crateOpens ? "bg-accent" : "bg-line-strong")}
            >
              <span aria-hidden className={cx("absolute left-[3px] top-[3px] size-4 rounded-full bg-white shadow-1 transition-transform motion-reduce:transition-none", k.crateOpens && "translate-x-4")} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Settings → Formats in the Mac app. */
export function DefaultAppsSetting() {
  const desktop = useOnDesktop();
  const d = useDefaultApps(desktop);
  if (!desktop) return null;
  const main = d.kinds?.filter(isMain) ?? [];
  const all = main.length > 0 && main.every((k) => k.crateOpens);
  return (
    <section aria-labelledby="default-apps" className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="default-apps" className="text-sm font-semibold">
            Open files with Crate
          </h3>
          <p className="mt-0.5 max-w-[56ch] text-sm text-ink-2">Double-clicking these files in Finder opens them in Crate. Switch one off to give it back to another app. macOS may ask you to confirm each change.</p>
        </div>
        {d.kinds && !all ? (
          <Button variant="primary" disabled={d.busy !== null} onClick={() => void d.change(main.map((k) => k.id), true, "all")}>
            {d.busy === "all" ? "Changing…" : "Use Crate for all documents"}
          </Button>
        ) : null}
      </div>
      {d.problem ? <p className="text-sm text-ink-2">{d.problem}</p> : d.kinds ? <KindList {...d} kinds={d.kinds} /> : <p className="text-sm text-ink-3">Checking…</p>}
    </section>
  );
}

/**
 * Asks once, on the Mac app's first visit to Home, to make Crate the app that opens the person's files.
 * The menu's "Open Files with Crate…" opens it again at any time.
 */
export function DefaultAppPrompt() {
  const desktop = useOnDesktop();
  const { path } = useShell();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const d = useDefaultApps(open);
  const checked = useRef(false);

  useEffect(
    () =>
      listenDesktop({
        menu: (id) => {
          if (id !== "defaultApp") return;
          setDone(false);
          setOpen(true);
        },
      }),
    [],
  );

  useEffect(() => {
    if (!desktop || path !== "/app/" || checked.current) return;
    checked.current = true;
    try {
      if (localStorage.getItem(ASKED_KEY)) return;
    } catch {
      return;
    }
    void defaultApps().then(
      (kinds) => {
        if (kinds.some((k) => isMain(k) && !k.crateOpens)) setOpen(true);
      },
      () => undefined, // Not running from an installed app: nothing to offer.
    );
  }, [desktop, path]);

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      // Storage blocked: it asks again next time.
    }
  };

  if (!open) return null;
  const main = d.kinds?.filter(isMain) ?? [];
  const all = done || (main.length > 0 && main.every((k) => k.crateOpens));
  return (
    <Dialog
      open
      solid
      onOpenChange={(o) => !o && close()}
      width={480}
      title={all ? "Crate opens your files" : "Open your files with Crate"}
      description={all ? "Double-click a file in Finder and it opens here." : "Double-click a file in Finder and it opens here. macOS may ask you to confirm each kind of file."}
      footer={
        all ? (
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Not now
            </Button>
            <Button variant="primary" disabled={!main.length || d.busy !== null} onClick={() => void d.change(main.map((k) => k.id), true, "all").then(setDone)}>
              {d.busy === "all" ? "Changing…" : "Make Crate the default"}
            </Button>
          </>
        )
      }
    >
      <div className="mb-4 flex justify-center">
        <CrateScene size={92} />
      </div>
      {d.problem ? <p className="text-ink-2">{d.problem}</p> : null}
      {d.kinds ? (
        <div className="max-h-[38vh] overflow-y-auto">
          <KindList {...d} kinds={d.kinds} />
        </div>
      ) : null}
      <p className="mt-3 flex items-start gap-2 text-xs text-ink-3">
        <Check size={13} aria-hidden className="mt-0.5 shrink-0" />
        Change it later in Settings → Formats. Crate works on its own copy; your original changes only when you choose Save to original.
      </p>
    </Dialog>
  );
}
