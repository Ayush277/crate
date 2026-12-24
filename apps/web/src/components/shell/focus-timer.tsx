"use client";

import { cx, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, useToast } from "@crate/ui";
import { Check, Pause, Play, Timer, X } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { changeFocus, clock, endFocus, howLong, useFocusNow } from "@/lib/focus";
import { hrefParam } from "@/lib/places";
import { useShell } from "./shell-context";

export const FOCUS_TIMES: readonly { minutes: number | null; label: string }[] = [
  { minutes: 15, label: "15 min" },
  { minutes: 25, label: "25 min" },
  { minutes: 45, label: "45 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: null, label: "No limit" },
];

/** The time worked, in a small pill at the foot of the screen while a file is in focus. */
export function FocusTimer() {
  const { path, href, focus, setFocus } = useShell();
  const now = useFocusNow();
  const toast = useToast();
  const entered = useRef(false);
  const told = useRef(false);
  const here = !!now && path.startsWith("/app/file/") && hrefParam(href, "id") === now.fileId;
  const fileId = now?.fileId;

  const finish = useCallback(() => {
    entered.current = false;
    told.current = false;
    const done = endFocus();
    if (done && done.seconds >= 60) toast.show({ message: `${howLong(done.seconds)} on “${done.name}”.` });
  }, [toast]);

  // Focus belongs to one file: leaving it, or leaving focus, stops the clock.
  useEffect(() => {
    if (!fileId) return;
    if (here && focus) entered.current = true;
    else if (here && !entered.current) setFocus(true);
    else if (entered.current) finish();
  }, [fileId, here, focus, setFocus, finish]);

  const over = !!now && now.goal !== null && now.seconds >= now.goal;
  useEffect(() => {
    if (!over || told.current || !now) return;
    told.current = true;
    if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Time's up", { body: `${howLong(now.seconds)} on ${now.name}.` });
  }, [over, now]);

  if (!now || !here || !focus) return null;
  const left = now.goal === null ? null : now.goal - now.seconds;
  const extend = (minutes: number) => {
    told.current = false;
    changeFocus({ goal: now.seconds + minutes * 60, paused: false });
  };
  return (
    <div role="group" aria-label="Focus timer" className="crate-float fixed bottom-[calc(max(12px,env(safe-area-inset-bottom))+var(--phone-bar,0px))] left-1/2 z-[var(--z-sticky)] flex h-10 -translate-x-1/2 items-center gap-1 rounded-full pl-4 pr-1.5 text-sm shadow-2 print:hidden">
      {over ? (
        <>
          <Check size={15} aria-hidden className="text-ok" />
          <span role="status" className="px-1.5 font-medium text-ink">
            {howLong(now.goal!)} done
          </span>
          <button type="button" onClick={() => extend(10)} className="h-7 rounded-full px-3 text-xs font-medium text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
            10 more
          </button>
          <button type="button" onClick={() => setFocus(false)} className="h-7 rounded-full bg-accent px-3 text-xs font-medium text-accent-ink outline-none focus-visible:shadow-focus">
            Finish
          </button>
        </>
      ) : (
        <>
          <span role="timer" className={cx("min-w-[5ch] font-medium tabular-nums", now.paused ? "text-ink-3" : "text-ink")}>
            {clock(left === null ? now.seconds : Math.ceil(left))}
          </span>
          <IconButton size="sm" label={now.paused ? "Carry on" : "Pause"} onClick={() => changeFocus({ paused: !now.paused })}>
            {now.paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
          </IconButton>
          <Menu>
            <MenuTrigger asChild>
              <IconButton size="sm" label="Set a time">
                <Timer size={14} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="center">
              {FOCUS_TIMES.map((t) => (
                <MenuItem key={t.label} onSelect={() => (t.minutes === null ? changeFocus({ goal: null }) : extend(t.minutes))}>
                  {t.label}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <IconButton size="sm" label="Finish" onClick={() => setFocus(false)}>
            <X size={14} aria-hidden />
          </IconButton>
        </>
      )}
    </div>
  );
}
