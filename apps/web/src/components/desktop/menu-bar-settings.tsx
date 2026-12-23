"use client";

import { Button, cx, useToast } from "@crate/ui";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { desk, keyNames, keysPressed, useHasDesk, type DeskStatus } from "@/lib/desktop/desk";
import { useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";

function Switch({ on, label, busy, onChange }: { on: boolean; label: string; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={() => onChange(!on)}
      className={cx("relative h-[22px] w-[38px] shrink-0 rounded-full outline-none transition-colors focus-visible:shadow-focus", on ? "bg-accent" : "bg-line-strong")}
    >
      <span aria-hidden className={cx("absolute left-[3px] top-[3px] size-4 rounded-full bg-white shadow-1 transition-transform motion-reduce:transition-none", on && "translate-x-4")} />
    </button>
  );
}

function Line({ label, hint, children }: { label: string; hint: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line-subtle py-4 first:pt-0 last:border-0">
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        <div className="mt-0.5 max-w-[52ch] text-xs text-ink-2">{hint}</div>
      </div>
      <div className="flex shrink-0 items-center gap-3">{children}</div>
    </div>
  );
}

/** Shows the keys for search. Pressed, it waits for new ones. */
function Keys({ keys, disabled, onChange }: { keys: string; disabled: boolean; onChange: (keys: string) => void }) {
  const t = useT();
  const [waiting, setWaiting] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={waiting ? t("Press the new keys") : `${t("Change the keys for search")}: ${keyNames(keys).join(" ")}`}
      onClick={() => setWaiting(true)}
      onBlur={() => setWaiting(false)}
      onKeyDown={(e) => {
        if (!waiting) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") return setWaiting(false);
        const next = keysPressed(e.nativeEvent);
        if (!next) return;
        setWaiting(false);
        if (next !== keys) onChange(next);
      }}
      className={cx("h-8 min-w-[92px] rounded-[10px] bg-surface px-3 text-sm shadow-1 outline-none transition-colors hover:bg-hover focus-visible:shadow-focus disabled:opacity-50", waiting && "text-accent shadow-focus")}
    >
      {waiting ? t("Press keys…") : keyNames(keys).join(" ")}
    </button>
  );
}

/** Settings → Menu bar, in the Mac app. */
export function MenuBarSettings() {
  const t = useT();
  const toast = useToast();
  const desktop = useOnDesktop();
  const has = useHasDesk();
  const [now, setNow] = useState<DeskStatus | null>(null);
  const [busy, setBusy] = useState(false);

  // Opening at login and the permission for Snip can also be changed in System Settings.
  useEffect(() => {
    if (!has) return;
    const look = () => void desk.status().then(setNow, () => undefined);
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [has]);

  if (has === false)
    return (
      <p className="max-w-[56ch] text-sm text-ink-2">
        {desktop ? t("This needs a newer Crate app than the one on this Mac.") : t("This is for the Crate app on a Mac.")}{" "}
        <Link href="/download/" className="text-accent hover:underline">
          {t("Get the Mac app")}
        </Link>
      </p>
    );
  if (!now) return <p className="text-sm text-ink-3">{t("Checking…")}</p>;

  const change = async (patch: Partial<DeskStatus>) => {
    const before = now;
    setNow({ ...now, ...patch });
    setBusy(true);
    try {
      setNow(await desk.set({ ...now, ...patch }));
    } catch (e) {
      setNow(before);
      toast.show({ message: e instanceof Error ? e.message : t("macOS didn't change that."), tone: "danger", duration: 8000 });
    } finally {
      setBusy(false);
    }
  };
  const settings = (page: "services" | "screen") => void desk.system(page).catch((e: unknown) => toast.show({ message: e instanceof Error ? e.message : t("Couldn't open System Settings."), tone: "danger" }));
  const quits = !now.menuBar && !now.search && !now.shelf;

  return (
    <>
      <Line label={t("Show Crate in the menu bar")} hint={t("Search, recent files, today's tasks, and New, Note and Snip, from the top of the screen.")}>
        <Switch on={now.menuBar} label={t("Show Crate in the menu bar")} busy={busy} onChange={(menuBar) => void change({ menuBar })} />
      </Line>
      <Line
        label={t("Search from anywhere")}
        hint={now.search && now.keysProblem ? <span className="text-danger">{t(now.keysProblem)}</span> : t("Press these keys in any app, type a file's name, and it opens. Click the keys to change them.")}
      >
        <Keys keys={now.keys} disabled={busy || !now.search} onChange={(keys) => void change({ keys })} />
        <Switch on={now.search} label={t("Search from anywhere")} busy={busy} onChange={(search) => void change({ search })} />
      </Line>
      <Line label={t("Drop shelf")} hint={t("While you drag a file, a small shelf shows at the edge of the screen. Drop the file there to keep a copy in Crate.")}>
        <Switch on={now.shelf} label={t("Drop shelf")} busy={busy} onChange={(shelf) => void change({ shelf })} />
      </Line>
      <Line label={t("Open when the Mac starts")} hint={t("Crate waits in the menu bar, without opening its window.")}>
        <Switch on={now.atLogin} label={t("Open when the Mac starts")} busy={busy} onChange={(atLogin) => void change({ atLogin })} />
      </Line>
      <Line label={t("Right-click in Finder")} hint={t("Add to Crate, Join PDFs and Turn into PDF are in Finder's right-click menu, under Services. macOS turns them on and off: Keyboard Shortcuts, then Services.")}>
        <Button size="sm" onClick={() => settings("services")}>
          {t("Keyboard settings")}
        </Button>
      </Line>
      {now.canSnip ? null : (
        <Line label={t("Snip")} hint={t("macOS asks once before Crate can take a picture of the screen. If you said no, turn on Crate there, then open it again.")}>
          <Button size="sm" onClick={() => settings("screen")}>
            {t("Screen settings")}
          </Button>
        </Line>
      )}
      <p className="mt-4 max-w-[60ch] text-xs text-ink-2">
        {quits ? t("With all three switched off, Crate quits when you close its window.") : t("Crate keeps running when you close its window, so these work. To stop it, choose Quit Crate.")}
      </p>
    </>
  );
}
