"use client";

import { detectFormat, SNIFF_BYTES, splitName, type FileRecord } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { NEW_FILE_KINDS, useLibraryUI, type NewFileKind } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { desk, deskNote, hasDesk, onAsk, setDeskNote, type Ask, type Said } from "@/lib/desktop/desk";
import { commandError, readSelection, type NativeSelection } from "@/lib/desktop/native";
import { fileHref, folderHref, places } from "@/lib/places";
import { PLANNER_CHANGED } from "@/lib/planner/store";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const PDF = "application/pdf";

/** A quick note's name: its first line, without what a file name can't have. */
export function noteName(text: string): string {
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  const name = first.replace(/^[\s#>*-]+/, "").replace(/[/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
  return `${name || "Note"}.txt`;
}

/** What a file is, from its first bytes, in the shape the converter reads. */
async function described(file: File): Promise<Pick<FileRecord, "name" | "formatId">> {
  return { name: file.name, formatId: detectFormat(file.name, new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer())).format.id };
}

/**
 * Carries out what was asked for outside this window in the Mac app: files dropped on the shelf, a Snip,
 * a quick note, Finder's right-click menu, something opened from the menu bar. This page is the only one
 * that changes the library, so it stays loaded, hidden, after its window is closed.
 */
export function DeskAsks() {
  const lib = useLibrary();
  const ui = useLibraryUI();
  const { navigate, prefs } = useShell();
  const toast = useToast();
  const live = useRef({ lib, ui, navigate, toast });
  const waiting = useRef<Ask[]>([]);
  const running = useRef(false);

  useEffect(() => {
    live.current = { lib, ui, navigate, toast };
  });

  const drain = useCallback(async () => {
    if (running.current || live.current.lib.status.state !== "ready") return;
    running.current = true;
    try {
      for (let ask = waiting.current.shift(); ask; ask = waiting.current.shift()) await carryOut(ask, live.current);
    } finally {
      running.current = false;
    }
  }, []);

  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    void hasDesk().then((has) => {
      if (!has || gone) return;
      const collect = () =>
        void desk.takeAsks().then((asks) => {
          waiting.current.push(...asks);
          void drain();
        }, () => undefined);
      off = onAsk(collect);
      collect();
    });
    return () => {
      gone = true;
      off?.();
    };
  }, [drain]);

  const ready = lib.status.state === "ready";
  useEffect(() => {
    if (ready) void drain();
  }, [ready, drain]);

  // The widgets on the desktop show the same files, tasks, note and look as here.
  const files = lib.snapshot.files;
  const read = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    let gone = false;
    const tell = async () => {
      if (!(await hasDesk()) || gone) return;
      const now = await desk.status();
      if (!now.widgets || gone) return;
      const note = deskNote();
      if (note && now.widgetNote) {
        const file = files.find((f) => f.id === note.id && f.trashedAt === null);
        const state = file ? `${file.id} ${file.modifiedAt} ${file.name}` : "gone";
        if (!file) setDeskNote(null);
        else if (read.current !== state) {
          const { readDeskNote } = await import("./desk-note");
          setDeskNote(await readDeskNote(file, live.current.lib.getBytes));
        }
        read.current = state;
      }
      if (!gone) await desk.widgetsChanged();
    };
    let id = 0;
    const soon = () => {
      window.clearTimeout(id);
      id = window.setTimeout(() => void tell().catch(() => undefined), 800);
    };
    soon();
    window.addEventListener(PLANNER_CHANGED, soon);
    return () => {
      gone = true;
      window.clearTimeout(id);
      window.removeEventListener(PLANNER_CHANGED, soon);
    };
  }, [ready, files, prefs]);

  return null;
}

type Tools = { lib: ReturnType<typeof useLibrary>; ui: ReturnType<typeof useLibraryUI>; navigate: (href: string) => void; toast: ReturnType<typeof useToast> };

async function carryOut(ask: Ask, { lib, ui, navigate, toast }: Tools): Promise<void> {
  /** Said beside what the person is doing, or here when they're looking at Crate. */
  const say = (said: Said, onShelf = false) => {
    if (document.hasFocus() && !onShelf) toast.show({ message: said.text, ...(said.ok ? {} : { tone: "danger" as const, duration: 8000 }) });
    else void desk.tell(said).catch(() => undefined);
  };
  try {
    switch (ask.kind) {
      case "open":
        return navigate(fileHref(ask.id));
      case "folder":
        return navigate(folderHref(ask.id));
      case "new":
        if (ask.what in NEW_FILE_KINDS) ui.createNew(ask.what as NewFileKind, null);
        return;
      case "go":
        if (ask.place === "menubar") navigate("/app/settings/mac/");
        else navigate(places.find((p) => p.id === ask.place)?.href ?? "/app/");
        return;
      case "planner":
        window.dispatchEvent(new Event(PLANNER_CHANGED));
        return;
      case "note": {
        const made = await lib.createFile(noteName(ask.text), null, new Blob([ask.text], { type: "text/plain" }));
        return say({ ok: true, text: `Saved “${made.name}”.` }, true);
      }
      case "add":
        return say(await add(ask.files, lib), ask.from === "shelf");
      case "join":
        return await join(ask.files, lib, navigate, toast);
      case "pdf":
        return await toPdf(ask.files, lib, navigate, toast);
    }
  } catch (e) {
    const text = commandError(e).message;
    if (ask.kind === "join" || ask.kind === "pdf") toast.show({ message: text, tone: "danger", duration: 8000 });
    else say({ ok: false, text }, ask.kind === "note" || (ask.kind === "add" && ask.from === "shelf"));
  }
}

async function add(sel: NativeSelection, lib: Tools["lib"]): Promise<Said> {
  const results = sel.files.length ? await lib.importFiles(await readSelection(sel), null) : [];
  const added = results.filter((r) => r.status === "added");
  const failed = results.filter((r) => r.status !== "added");
  const left = failed.length + sel.skipped.length;
  if (!added.length) {
    const why = failed[0]?.reason ?? (sel.skipped.length ? "Folders can't be added this way. Drop them on Crate's own window." : "There was nothing to add.");
    return { ok: false, text: why };
  }
  const what = added.length === 1 ? `Added “${added[0]!.record.name}” to Crate.` : `Added ${count(added.length, "file")} to Crate.`;
  return { ok: left === 0, text: left ? `${what} ${count(left, "item")} couldn't be added.` : what };
}

async function join(sel: NativeSelection, lib: Tools["lib"], navigate: Tools["navigate"], toast: Tools["toast"]) {
  const files = await readSelection(sel);
  if (files.length < 2) return void toast.show({ message: "Choose at least two PDFs in Finder to join them.", tone: "danger", duration: 8000 });
  const { merge } = await import("@/lib/pdf/tools");
  const bytes = await merge(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
  const made = await lib.createFile("Joined.pdf", null, new Blob([bytes as BlobPart], { type: PDF }));
  navigate(fileHref(made.id));
  toast.show({ message: `Joined ${files.length} PDFs into “${made.name}”. The originals are unchanged.` });
}

/** Several pictures make one PDF, a page each, as Finder's own menu does. Everything else makes one of its own. */
async function toPdf(sel: NativeSelection, lib: Tools["lib"], navigate: Tools["navigate"], toast: Tools["toast"]) {
  const { convert, imagesToPdf, IMAGES } = await import("@/lib/convert/convert");
  const files = await Promise.all((await readSelection(sel)).map(async (file) => ({ file, is: await described(file) })));
  const made: FileRecord[] = [];
  const problems: string[] = [];
  const pdfName = (name: string) => `${splitName(name).base}.pdf`;
  if (files.length > 1 && files.every((f) => IMAGES.has(f.is.formatId))) {
    const blob = await imagesToPdf(files.map((f) => ({ formatId: f.is.formatId, blob: f.file })));
    made.push(await lib.createFile(pdfName(files[0]!.file.name), null, blob));
  } else {
    for (const { file, is } of files) {
      try {
        const { outputs } = await convert(is, file, "pdf");
        for (const o of outputs) made.push(await lib.createFile(o.name, null, o.blob));
      } catch (e) {
        problems.push(`“${file.name}”: ${commandError(e).message}`);
      }
    }
  }
  const last = made.at(-1);
  if (last) {
    navigate(fileHref(last.id));
    toast.show({ message: `${made.length === 1 ? `Made “${last.name}”` : `Made ${made.length} PDFs`}. ${files.length === 1 ? "The original is" : "The originals are"} unchanged.` });
  }
  for (const message of problems) toast.show({ message, tone: "danger", duration: 8000 });
}
