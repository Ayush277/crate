"use client";

import { useToast } from "@crate/ui";
import { useEffect, useRef } from "react";
import { useShell } from "@/components/shell/shell-context";
import { sayOnce } from "@/lib/dates/kept";
import { fileHref } from "@/lib/places";
import { toolHref } from "@/lib/tools/list";
import { dateTitle, inDays, useFileDates } from "./use-file-dates";

/** Says once when a date in one of your files is tomorrow, and once on the day. */
export function DateNotices() {
  const dates = useFileDates();
  const { navigate } = useShell();
  const toast = useToast();
  const go = useRef(navigate);
  useEffect(() => {
    go.current = navigate;
  });
  useEffect(() => {
    const close = dates?.filter((d) => !d.hidden && d.left <= 1) ?? [];
    if (!close.length) return;
    // Waits a moment, so files still being read are said together and nothing greets you at the door.
    const timer = window.setTimeout(() => {
      const fresh = new Set(sayOnce(close.map((d) => `${d.key}|${d.left}`)));
      const list = close.filter((d) => fresh.has(`${d.key}|${d.left}`));
      const one = list[0];
      if (!one) return;
      const message = list.length === 1 ? `${inDays(one.left)}: ${dateTitle(one)}` : `${list.length} dates in your files are today or tomorrow.`;
      toast.show({ message, duration: 12_000, action: list.length === 1 ? { label: "Open", onClick: () => go.current(fileHref(one.file.id)) } : { label: "See them", onClick: () => go.current(toolHref("dates")) } });
      if (document.visibilityState === "hidden" && typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Crate", { body: message });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [dates, toast]);
  return null;
}
