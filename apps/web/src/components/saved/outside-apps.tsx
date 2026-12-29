"use client";

import { Button, cx, Dialog, inputClass, Segmented, useToast } from "@crate/ui";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDataFile } from "@/components/library/use-data-file";
import { describeError } from "@/lib/library/import";
import { APPS, bringFrom, outsideKey, outsideSchema, setOutsideKey, withApp, type AppId } from "@/lib/saved/outside";

export const useOutside = () => useDataFile("outside", "Highlights from other apps.json", outsideSchema);
type Kept = ReturnType<typeof useOutside>;
const DAY = 86_400_000;

/** Brings new marks in by itself, once a day, from the apps this device has a key for. */
export function useFreshOutside({ value, change }: Pick<Kept, "value" | "change">) {
  const asked = useRef(false);
  useEffect(() => {
    if (!value || asked.current) return;
    asked.current = true;
    const stop = new AbortController();
    for (const app of ["readwise", "zotero"] as const) {
      const key = outsideKey(app);
      // If it can't be reached, what's here already stays, and the dialog says why when it's asked by hand.
      if (key && value.brought[app] && Date.now() - value.brought[app] > DAY) void bringFrom(app, key, stop.signal).then((s) => change((f) => withApp(f, app, s, Date.now())), () => undefined);
    }
  }, [value, change]);
}

export function OutsideDialog({ kept: { value, change }, onClose }: { kept: Kept; onClose: () => void }) {
  const toast = useToast();
  const [app, setApp] = useState<AppId>("readwise");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const has = outsideKey(app) !== "";
  const at = value?.brought[app] ?? 0;
  const go = async () => {
    const use = key.trim() || outsideKey(app);
    if (!use) return;
    stop.current = new AbortController();
    setBusy(0);
    setProblem(null);
    try {
      const got = await bringFrom(app, use, stop.current.signal, setBusy);
      await change((f) => withApp(f, app, got, Date.now()));
      setOutsideKey(app, use);
      const lines = got.reduce((n, s) => n + s.lines.length, 0);
      const papers = got.filter((s) => s.paper).length;
      toast.show({ message: `${lines.toLocaleString()} ${lines === 1 ? "highlight" : "highlights"}${papers ? ` and ${papers.toLocaleString()} ${papers === 1 ? "paper" : "papers"}` : ""} from ${APPS[app].name}.` });
      onClose();
    } catch (e) {
      if (!stop.current?.signal.aborted) setProblem(describeError(e));
      setBusy(null);
    }
  };
  const leave = () => {
    setOutsideKey(app, "");
    void change((f) => withApp(f, app, [], 0)).then(onClose, (e: unknown) => setProblem(describeError(e)));
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Highlights from other apps"
      width={440}
      footer={
        <>
          {has ? (
            <Button variant="ghost" disabled={busy !== null} onClick={leave}>
              Remove from Crate
            </Button>
          ) : null}
          <Button type="submit" form="outside-key" variant="primary" disabled={busy !== null || (!has && !key.trim())} icon={busy !== null ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : has ? <RefreshCw size={14} aria-hidden /> : undefined}>
            {busy !== null ? (busy ? `${busy.toLocaleString()} so far…` : "Connecting…") : has && !key.trim() ? "Get new ones" : "Bring them in"}
          </Button>
        </>
      }
    >
      <form
        id="outside-key"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <Segmented
          label="App"
          value={app}
          onValueChange={(v) => {
            stop.current?.abort();
            setApp(v);
            setKey("");
            setProblem(null);
            setBusy(null);
          }}
          options={[
            { value: "readwise", label: "Readwise" },
            { value: "zotero", label: "Zotero" },
          ]}
        />
        <p className="text-sm text-ink-2">{APPS[app].what}</p>
        {has ? (
          <p className="text-sm text-ink">
            Connected on this device{at ? `. Last brought in ${new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long" })}` : ""}. New ones come by themselves once a day, when you open Highlights.
          </p>
        ) : (
          <div className="grid gap-2">
            <a href={APPS[app].keyPage} target="_blank" rel="noreferrer noopener" className="inline-flex w-fit items-center gap-1.5 rounded-xs text-sm font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
              Get your {APPS[app].name} key <ExternalLink size={13} aria-hidden />
            </a>
            <p className="text-sm text-ink-2">{APPS[app].where}</p>
            <input type="password" autoComplete="off" spellCheck={false} aria-label={`${APPS[app].name} key`} placeholder="Paste it here" value={key} onChange={(e) => setKey(e.target.value)} className={cx(inputClass)} />
            <p className="text-xs text-ink-2">The key stays on this device and goes only to {APPS[app].name}. Crate only reads: nothing there is changed.</p>
          </div>
        )}
        {problem ? (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
