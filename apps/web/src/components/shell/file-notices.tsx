"use client";

import type { FileRecord } from "@crate/file-core";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { sampleFileIds } from "@/lib/account/guest";
import { useT } from "@/lib/i18n";
import { fileNews, isSpokenFor, marksOf, say, someNames, type Marks } from "@/lib/notices";
import { fileHref, folderHref, hrefParam } from "@/lib/places";
import { SAMPLE_FOLDER } from "@/lib/sample";

/** Changes this close together are said together. */
const WAIT_MS = 2500;
/** More than this at once is one line, not one for each. */
const EACH = 3;

const EditNews = dynamic(() => import("./edit-news"), { ssr: false });
/** Most people share nothing for changes, and then none of that code is loaded. */
export function EditNewsGate() {
  const [any, setAny] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        setAny((localStorage.getItem("crate.live") ?? "").includes('"via":"link"'));
      } catch {
        /* storage blocked */
      }
    }, 3000); // after the page itself has settled
    return () => window.clearTimeout(t);
  }, []);
  return any ? <EditNews /> : null;
}

/** Tells the bell when files come in or change, from anywhere: added, saved, sent, or synced. */
export function FileNotices() {
  const { snapshot, status } = useLibrary();
  const t = useT();
  const marks = useRef<Marks | null>(null);
  const waiting = useRef({ added: new Set<string>(), changed: new Set<string>(), timer: 0 });
  const live = useRef({ snapshot, t });
  useEffect(() => {
    live.current = { snapshot, t };
  });

  useEffect(() => {
    if (status.state !== "ready") return;
    const before = marks.current;
    marks.current = marksOf(snapshot.files);
    // The library as it was on opening Crate isn't news.
    if (!before) return;
    const { added, changed } = fileNews(before, snapshot.files);
    if (!added.length && !changed.length) return;
    const w = waiting.current;
    added.forEach((f) => w.added.add(f.id));
    changed.forEach((f) => w.changed.add(f.id));

    const tell = () => {
      const { snapshot, t } = live.current;
      const samples = new Set(sampleFileIds());
      const sampled = new Set(snapshot.folders.filter((f) => f.name.startsWith(SAMPLE_FOLDER)).map((f) => f.id));
      const told = (ids: Set<string>) => snapshot.files.filter((f) => ids.has(f.id) && f.trashedAt === null && !samples.has(f.id) && !(f.folderId && sampled.has(f.folderId)) && !isSpokenFor(f.id));
      const came = told(w.added);
      const saved = told(w.changed).filter((f) => !w.added.has(f.id));
      w.added.clear();
      w.changed.clear();
      const names = (list: FileRecord[]) => someNames(list.map((f) => f.name), (n) => t("{n} more", { n }), t("and"));
      const folder = (id: string | null) => snapshot.folders.find((f) => f.id === id)?.name ?? t("Files");
      if (came.length === 1) say({ id: `file:${came[0]!.id}`, tone: "good", about: "files", title: t("“{name}” was added", { name: came[0]!.name }), note: t("In {folder}", { folder: folder(came[0]!.folderId) }), href: fileHref(came[0]!.id), quiet: true });
      else if (came.length) {
        const place = came.every((f) => f.folderId === came[0]!.folderId) ? came[0]!.folderId : null;
        say({ id: `files:${came[0]!.id}`, tone: "good", about: "files", title: t("{n} files were added", { n: came.length }), note: names(came), href: folderHref(place), quiet: true });
      }
      if (saved.length > EACH) say({ id: `files:${saved[0]!.id}`, tone: "good", about: "files", title: t("{n} files were updated", { n: saved.length }), note: names(saved), href: "/app/recent/", quiet: true });
      // The file on screen is the one being worked on: that isn't news.
      else for (const f of saved) say({ id: `file:${f.id}`, tone: "good", about: "files", title: t("“{name}” was updated", { name: f.name }), note: t("In {folder}", { folder: folder(f.folderId) }), href: fileHref(f.id), quiet: true }, undefined, hrefParam(window.location.pathname + window.location.search, "id") === f.id);
    };
    window.clearTimeout(w.timer);
    w.timer = window.setTimeout(tell, WAIT_MS);
  }, [snapshot, status.state]);

  useEffect(() => {
    const w = waiting.current;
    return () => window.clearTimeout(w.timer);
  }, []);
  return null;
}
