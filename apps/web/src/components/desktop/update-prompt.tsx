"use client";

import { Button, Dialog, useToast } from "@crate/ui";
import { ArrowDownToLine } from "lucide-react";
import { useEffect, useEffectEvent } from "react";
import { CrateScene } from "@/components/crate-scene";
import { useLibrary } from "@/components/library/library-context";
import { listenDesktop, useOnDesktop } from "@/lib/desktop/native";
import { checkForUpdate, confirmUpdate, installUpdate, showUpdate, useUpdate } from "@/lib/desktop/updates";

const EVERY = 30 * 60_000;
const ON_FOCUS_AFTER = 10 * 60_000;

/** Looks for updates when the Mac app opens, every half hour and on coming back to it, and pops one up. */
export function UpdatePrompt() {
  const desktop = useOnDesktop();
  const lib = useLibrary();
  const toast = useToast();
  const { update, open, step, error } = useUpdate();
  const ready = lib.status.state === "ready";

  // The library opened and the page is up: this build works, so the app keeps it.
  useEffect(() => {
    if (desktop && ready) void confirmUpdate().catch(() => undefined);
  }, [desktop, ready]);

  useEffect(() => {
    if (!desktop) return;
    let last = 0;
    const look = () => {
      last = Date.now();
      // Never on top of another window; the title bar's Update button still appears.
      void checkForUpdate(!document.querySelector("[role=dialog]")).catch(() => undefined); // Offline: it looks again later.
    };
    const first = setTimeout(look, 4000); // after the opening splash
    const every = setInterval(look, EVERY);
    const focus = () => {
      if (last && Date.now() - last > ON_FOCUS_AFTER) look();
    };
    window.addEventListener("focus", focus);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      window.removeEventListener("focus", focus);
    };
  }, [desktop]);

  const onMenu = useEffectEvent(async () => {
    try {
      if (await checkForUpdate(true)) showUpdate(true);
      else toast.show({ message: "Crate is up to date." });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't check for updates.", tone: "danger" });
    }
  });
  useEffect(() => listenDesktop({ menu: (id) => void (id === "checkUpdates" && onMenu()) }), []);

  if (!update || !open) return null;
  const busy = step !== "idle";
  const install = () =>
    void installUpdate().catch((e: unknown) => toast.show({ message: e instanceof Error ? e.message : "The update didn't install.", tone: "danger", duration: 8000 }));
  return (
    <Dialog
      open
      solid
      onOpenChange={(o) => !o && !busy && showUpdate(false)}
      width={420}
      title={step === "restarting" ? "Opening the new version" : busy ? "Installing the update" : "A new version of Crate is ready"}
      description={update.needsApp ? "This one needs a newer Mac app, so Crate can't install it by itself." : "It takes a moment. Your files and tabs stay as they are."}
      footer={
        update.needsApp ? (
          <Button variant="primary" onClick={() => showUpdate(false)}>
            OK
          </Button>
        ) : (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => showUpdate(false)}>
              Later
            </Button>
            <Button variant="primary" disabled={busy} icon={<ArrowDownToLine size={14} aria-hidden />} onClick={install}>
              {busy ? "Updating…" : "Update now"}
            </Button>
          </>
        )
      }
    >
      <div className="mb-4 flex justify-center">
        <CrateScene key={step} size={92} />
      </div>
      {update.title ? (
        <p className="text-center text-sm text-ink-2">
          <span className="font-medium text-ink">What&apos;s new:</span> {update.title}
        </p>
      ) : null}
      {update.needsApp ? null : <p className="mt-1 text-center text-xs text-ink-3">{Math.max(1, Math.round(update.size / 1e6))} MB download</p>}
      {error ? (
        <p role="alert" className="mt-3 text-center text-sm text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/** In the title bar for as long as an update is waiting. */
export function UpdateButton() {
  const { update, open } = useUpdate();
  if (!update || open) return null;
  return (
    <Button size="sm" variant="primary" icon={<ArrowDownToLine size={14} aria-hidden />} onClick={() => showUpdate(true)}>
      Update
    </Button>
  );
}
