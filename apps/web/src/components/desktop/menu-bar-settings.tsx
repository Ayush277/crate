"use client";

import { Button, cx, useToast } from "@crate/ui";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { desk, deskNote, setDeskNote, keyNames, keysPressed, useHasDesk, type DeskStatus } from "@/lib/desktop/desk";
import { useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";
import { extractable } from "@/lib/search/extract";
import { readDeskNote } from "./desk-note";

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

function Line({ id, label, hint, children }: { /** The name in English, which Settings search looks for. */ id: string; label: string; hint: ReactNode; children: ReactNode }) {
  return (
    <div data-setting={id} className="flex items-center justify-between gap-6 border-b border-line-subtle py-4 first:pt-0 last:border-0">
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        <div className="mt-0.5 max-w-[52ch] text-xs text-ink-2">{hint}</div>
      </div>
      <div className="flex shrink-0 items-center gap-3">{children}</div>
    </div>
  );
}

/** Shows a combination of keys. Pressed, it waits for new ones. */
function Keys({ keys, label, disabled, onChange }: { keys: string; label: string; disabled: boolean; onChange: (keys: string) => void }) {
  const t = useT();
  const [waiting, setWaiting] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={waiting ? t("Press the new keys") : `${label}: ${keyNames(keys).join(" ")}`}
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
      className={cx("h-8 min-w-[92px] rounded-md bg-surface px-3 text-sm shadow-1 outline-none transition-colors hover:bg-hover focus-visible:shadow-focus disabled:opacity-50", waiting && "text-accent shadow-focus")}
    >
      {waiting ? t("Press keys…") : keyNames(keys).join(" ")}
    </button>
  );
}

const isText = (f: Parameters<typeof extractable>[0]) => extractable(f) === "text";

/** Settings → Menu bar, in the Mac app. */
export function MenuBarSettings() {
  const t = useT();
  const toast = useToast();
  const desktop = useOnDesktop();
  const has = useHasDesk();
  const [now, setNow] = useState<DeskStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const { getBytes } = useLibrary();
  const [note, setNote] = useState(deskNote);
  const [picking, setPicking] = useState(false);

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
  const settings = (page: "services" | "screen" | "paste") => void desk.system(page).catch((e: unknown) => toast.show({ message: e instanceof Error ? e.message : t("Couldn't open System Settings."), tone: "danger" }));
  const quits = !now.menuBar && !now.search && !now.shelf && !now.copies && !now.widgets;

  return (
    <>
      <Line id="Show Crate in the menu bar" label={t("Show Crate in the menu bar")} hint={t("Search, recent files, today's tasks, and New, Note and Snip, from the top of the screen.")}>
        <Switch on={now.menuBar} label={t("Show Crate in the menu bar")} busy={busy} onChange={(menuBar) => void change({ menuBar })} />
      </Line>
      <Line
        id="Search from anywhere"
        label={t("Search from anywhere")}
        hint={now.search && now.keysProblem ? <span className="text-danger">{t(now.keysProblem)}</span> : t("Press these keys in any app, type a file's name, and it opens. Click the keys to change them.")}
      >
        <Keys keys={now.keys} label={t("Change the keys for search")} disabled={busy || !now.search} onChange={(keys) => void change({ keys })} />
        <Switch on={now.search} label={t("Search from anywhere")} busy={busy} onChange={(search) => void change({ search })} />
      </Line>
      <Line id="Drop shelf" label={t("Drop shelf")} hint={t("While you drag a file, a small shelf shows at the edge of the screen. Drop the file there to keep a copy in Crate.")}>
        <Switch on={now.shelf} label={t("Drop shelf")} busy={busy} onChange={(shelf) => void change({ shelf })} />
      </Line>
      {now.copies === undefined ? null : (
        <>
          <Line
            id="Copy history"
            label={t("Copy history")}
            hint={
              now.copies && now.copyKeysProblem ? (
                <span className="text-danger">{t(now.copyKeysProblem)}</span>
              ) : (
                t("Press these keys to see the text and pictures you copied today, and use one again. They're only kept in memory, for a day at most, and are gone when Crate quits. Passwords copied from password managers aren't kept.")
              )
            }
          >
            <Keys keys={now.copyKeys ?? ""} label={t("Change the keys for copy history")} disabled={busy || !now.copies} onChange={(copyKeys) => void change({ copyKeys })} />
            <Switch on={now.copies} label={t("Copy history")} busy={busy} onChange={(copies) => void change({ copies })} />
          </Line>
          {now.copies && !now.canCopy ? (
            <Line id="Allow copy history" label={t("Allow copy history")} hint={t("macOS keeps what you copy from other apps until you allow it: Paste from Other Apps, then Crate, then Always Allow.")}>
              <Button size="sm" onClick={() => settings("paste")}>
                {t("Privacy settings")}
              </Button>
            </Line>
          ) : null}
          <Line id="Widgets on the desktop" label={t("Widgets on the desktop")} hint={t("A glass panel on the desktop, under your windows. Drag it by its top to move it.")}>
            <Switch on={!!now.widgets} label={t("Widgets on the desktop")} busy={busy} onChange={(widgets) => void change({ widgets })} />
          </Line>
          {now.widgets ? (
            <div className="border-b border-line-subtle pb-4 pl-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-4 text-sm text-ink">
                <span className="flex items-center gap-2.5">
                  <Switch on={!!now.widgetToday} label={t("Today's tasks")} busy={busy} onChange={(widgetToday) => void change({ widgetToday })} /> {t("Today's tasks")}
                </span>
                <span className="flex items-center gap-2.5">
                  <Switch on={!!now.widgetRecent} label={t("Recent files")} busy={busy} onChange={(widgetRecent) => void change({ widgetRecent })} /> {t("Recent files")}
                </span>
                <span className="flex items-center gap-2.5">
                  <Switch on={!!now.widgetNote} label={t("A note")} busy={busy} onChange={(widgetNote) => void change({ widgetNote })} /> {t("A note")}
                </span>
              </div>
              {now.widgetNote ? (
                <div className="mt-3 flex items-center gap-3 text-xs text-ink-2">
                  <Button size="sm" onClick={() => setPicking(true)}>
                    {note ? t("Change the note") : t("Choose a note")}
                  </Button>
                  <span className="min-w-0 truncate">{note?.name}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      <Line id="Open when the Mac starts" label={t("Open when the Mac starts")} hint={t("Crate waits in the menu bar, without opening its window.")}>
        <Switch on={now.atLogin} label={t("Open when the Mac starts")} busy={busy} onChange={(atLogin) => void change({ atLogin })} />
      </Line>
      <Line id="Right-click in Finder" label={t("Right-click in Finder")} hint={t("Add to Crate, Join PDFs and Turn into PDF are in Finder's right-click menu, under Services. macOS turns them on and off: Keyboard Shortcuts, then Services.")}>
        <Button size="sm" onClick={() => settings("services")}>
          {t("Keyboard settings")}
        </Button>
      </Line>
      {now.canSnip ? null : (
        <Line id="Snip" label={t("Snip")} hint={t("macOS asks once before Crate can take a picture of the screen. If you said no, turn on Crate there, then open it again.")}>
          <Button size="sm" onClick={() => settings("screen")}>
            {t("Screen settings")}
          </Button>
        </Line>
      )}
      <p className="mt-4 max-w-[60ch] text-xs text-ink-2">
        {quits ? t("With all of these switched off, Crate quits when you close its window.") : t("Crate keeps running when you close its window, so these work. To stop it, choose Quit Crate.")}
      </p>
      {picking ? (
        <PickFiles
          title={t("Choose a note")}
          accept={isText}
          onClose={() => setPicking(false)}
          onPick={(files) => {
            const f = files[0];
            if (!f) return;
            void readDeskNote(f, getBytes).then(
              (n) => {
                setDeskNote(n);
                setNote(n);
                return desk.widgetsChanged();
              },
              () => toast.show({ message: t("That file couldn't be read."), tone: "danger" }),
            );
          }}
        />
      ) : null}
    </>
  );
}
