"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { useSyncExternalStore } from "react";
import { onDesktop } from "@/lib/desktop/native";

/**
 * Vercel Web Analytics for the website: counts page visits without cookies. Only the path is sent,
 * never the query or hash, so a file's id (or anything else in the address) doesn't leave the
 * browser. Nothing about files, their names or their contents is involved. Off in the Mac app.
 */
function pathOnly(event: BeforeSendEvent): BeforeSendEvent | null {
  try {
    const url = new URL(event.url);
    return { ...event, url: url.origin + url.pathname };
  } catch {
    return null;
  }
}

const noop = () => () => undefined;

export function SiteAnalytics() {
  const web = useSyncExternalStore(noop, () => !onDesktop(), () => false);
  return web ? <Analytics beforeSend={pathOnly} /> : null;
}
