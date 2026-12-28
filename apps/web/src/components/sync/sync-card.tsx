"use client";

import { Button, IconChip, Segmented } from "@crate/ui";
import { Check, Cloud, HardDrive, Loader2, RefreshCw, Server } from "lucide-react";
import { useEffect, useState } from "react";
import { useOnDesktop } from "@/lib/desktop/native";
import { openDriveSignInAgain } from "@/lib/sync/drive";
import { useSync } from "./sync-context";

function ago(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString();
}

/** Profile → Sync: Google Drive (free, on straight away) and Crate Server (paid plans). Both can be on. */
export function SyncCard() {
  const sync = useSync();
  const desktop = useOnDesktop();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const status = (() => {
    if (!sync.driveSetUp) return sync.oldApp ? "Your copy of the Mac app is older than sync. Download the newest Crate for Mac to turn it on." : desktop ? "Checking…" : "Not set up on this copy of Crate yet.";
    if (!sync.driveOn) return "Off";
    if (sync.state === "connecting") return desktop ? "Finish in your browser, then come back to Crate." : "Connecting to Google Drive…";
    if (sync.state === "syncing") return sync.progress && sync.progress.total ? `Syncing ${sync.progress.done} of ${sync.progress.total}. Keep Crate open…` : "Syncing…";
    if (sync.state === "reconnect") return "Not syncing. Press Reconnect to carry on.";
    if (sync.state === "error") return sync.message ?? "Sync didn't finish.";
    return sync.lastSyncedAt ? `Synced ${ago(sync.lastSyncedAt, now)}` : "On";
  })();
  const busy = sync.state === "connecting" || sync.state === "syncing";

  return (
    <section className="rounded-xl bg-surface p-5 shadow-1" aria-labelledby="sync-title">
      <h2 id="sync-title" className="mb-2 flex items-center gap-2.5 text-md font-semibold tracking-[-0.01em]">
        <IconChip tone="accent" size="md">
          <RefreshCw size={15} />
        </IconChip>
        Sync
      </h2>
      <p className="mb-4 text-sm text-ink-3">Keep your library the same on every computer and phone you sign in on. Use one, or both.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className={`flex flex-col rounded-lg bg-surface p-4 shadow-0 ${sync.driveOn ? "ring-1 ring-accent/50" : ""}`}>
          <div className="flex items-start gap-3">
            <IconChip size="lg" tone="accent">
              <HardDrive size={18} />
            </IconChip>
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                Google Drive
                <span className="rounded-full bg-ok/12 px-2 py-0.5 text-2xs font-medium text-ok">Free</span>
              </h3>
              <p className="mt-0.5 text-sm text-ink-3">Saved in a “Crate” folder in your own Google Drive. Crate can only see that folder.</p>
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-2" role="status">
            {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : sync.driveOn && sync.state === "synced" ? <Check size={13} className="text-ok" aria-hidden /> : null}
            {status}
          </p>
          {sync.driveOn && sync.cloud ? (
            <p className="mt-1 text-sm text-ink-3">
              {sync.cloud.files === 0 ? "No files in this Google Drive yet. Turn sync on where your files are, and keep Crate open there until it says Synced." : `${sync.cloud.files} ${sync.cloud.files === 1 ? "file" : "files"} in Google Drive.`}
              {sync.cloud.account ? <span className="block break-words">Google account: {sync.cloud.account}. Use the same one on every device.</span> : null}
            </p>
          ) : null}
          {sync.driveOn && sync.lasting ? (
            <p className="mt-1 text-sm text-ink-3">Stays connected. You won&apos;t be asked to reconnect while you keep using it.</p>
          ) : sync.driveSetUp ? (
            <p className="mt-1 text-sm text-ink-3">{desktop ? "In the Mac app, Google may ask you to reconnect about once an hour." : "Google may ask you to reconnect now and then."}</p>
          ) : null}
          {sync.driveOn ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span className="min-w-0 text-sm">
                <span className="block font-medium text-ink">Auto sync</span>
                <span className="block text-ink-3">{sync.auto ? "After every change, and every minute while Crate is open." : "Only when you press Sync now."}</span>
              </span>
              <Segmented<"on" | "off">
                label="Auto sync"
                value={sync.auto ? "on" : "off"}
                onValueChange={(v) => sync.setAuto(v === "on")}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
              />
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {!sync.driveOn ? (
              <Button variant="primary" disabled={!sync.driveSetUp} onClick={() => void sync.turnOnDrive()}>
                Turn on
              </Button>
            ) : (
              <>
                {desktop && sync.state === "connecting" ? (
                  <Button variant="secondary" onClick={openDriveSignInAgain}>
                    Open the browser again
                  </Button>
                ) : (
                  <Button variant={sync.state === "reconnect" ? "primary" : "secondary"} disabled={busy} onClick={() => void sync.syncNow()}>
                    {sync.state === "reconnect" ? "Reconnect" : "Sync now"}
                  </Button>
                )}
                <Button variant="ghost" onClick={sync.turnOffDrive}>
                  Turn off
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-lg bg-surface p-4 shadow-0">
          <div className="flex items-start gap-3">
            <IconChip size="lg">
              <Server size={18} />
            </IconChip>
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                Crate Server
                <span className="rounded-full bg-warn/12 px-2 py-0.5 text-2xs font-medium text-warn">Coming soon</span>
              </h3>
              <p className="mt-0.5 text-sm text-ink-3">Encrypted so only you can read your files, with 30 days of version history. No Google account needed.</p>
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-2">
            <Cloud size={13} aria-hidden /> From ₹149 a month
          </p>
          <div className="mt-3">
            <a href="/pricing/" className="inline-flex h-8 items-center rounded-md border border-line-subtle px-3 text-sm font-medium hover:bg-hover">
              See plans
            </a>
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-ink-3">Sync copies your files, folders, stars, trash and archive. Drafts, version history and PDF notes stay on each device.</p>
    </section>
  );
}
