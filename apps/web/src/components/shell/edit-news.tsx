"use client";

import { useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useT } from "@/lib/i18n";
import { readEditLink, seenEdits, setCameIn } from "@/lib/live/edit-socket";
import { arrived } from "@/lib/live/files";
import { acquire, inviteOf, linkEnded, release, useLiveFiles } from "@/lib/live/rooms";
import { say } from "@/lib/notices";
import { fileHref, hrefParam } from "@/lib/places";

const LOOK_MS = 5 * 60_000;
/**
 * Tells the bell when somebody has changed a file shared with an Edit link, while it wasn't open here,
 * and brings the changes in: what's kept for a link is deleted once it ends. Loaded only when there is one.
 */
export default function EditNews() {
  const { snapshot, status } = useLibrary();
  const t = useT();
  const links = useLiveFiles();
  const now = useRef({ snapshot, t, links });
  useEffect(() => {
    now.current = { snapshot, t, links };
  });
  const any = status.state === "ready" && links.some((l) => l.via === "link");
  useEffect(() => {
    if (!any) return;
    let last = 0;
    const look = async () => {
      if (document.visibilityState === "hidden" || !navigator.onLine || Date.now() - last < LOOK_MS) return;
      last = Date.now();
      for (const l of now.current.links.filter((l) => l.via === "link").slice(-20)) {
        const { snapshot, t } = now.current;
        const file = snapshot.files.find((f) => f.id === l.fileId && f.trashedAt === null);
        // The one on screen follows the changes by itself.
        if (!file || linkEnded(l, Date.now()) || hrefParam(window.location.pathname + window.location.search, "id") === file.id) continue;
        const got = await readEditLink(l.room, -1).catch(() => null);
        if (!got || got.n <= seenEdits(l.room)) continue;
        say({ id: `edit:${l.room}`, tone: "good", about: "files", title: t("“{name}” was changed", { name: file.name }), note: t("Someone with its link changed it. Open it to see."), href: fileHref(file.id) }, [file.id]);
        const p = acquire(inviteOf(l));
        await arrived(p).then(() => setCameIn(l.room, true), () => undefined);
        release(l.room);
      }
    };
    void look();
    const timer = window.setInterval(() => void look(), LOOK_MS);
    const focus = () => void look();
    window.addEventListener("focus", focus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [any]);
  return null;
}
