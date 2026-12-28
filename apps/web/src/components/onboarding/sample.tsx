"use client";

import { useToast } from "@crate/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { letGuest, SAMPLE_KEY, sampleFileIds } from "@/lib/account/guest";
import { describeError } from "@/lib/library/import";
import { folderMap, fileLive } from "@/lib/library/ops";
import { hrefParam, folderHref, normalizePath } from "@/lib/places";
import { SAMPLE_FOLDER, sampleFiles } from "@/lib/sample";

interface SampleValue {
  /** The sample files that are still in the library. */
  ids: ReadonlySet<string>;
  /** Files of the person's own, not counting samples or Trash. */
  own: number;
  busy: boolean;
  open: () => Promise<void>;
  remove: () => Promise<void>;
}
const Ctx = createContext<SampleValue | null>(null);
export function useSample(): SampleValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSample must be used inside <SampleProvider>");
  return v;
}

function saved(): { folder: string | null; files: string[] } {
  try {
    const v = JSON.parse(localStorage.getItem(SAMPLE_KEY) ?? "null") as { folder?: unknown } | null;
    return { folder: typeof v?.folder === "string" ? v.folder : null, files: sampleFileIds() };
  } catch {
    return { folder: null, files: [] };
  }
}

export function SampleProvider({ children }: { children: ReactNode }) {
  const lib = useLibrary();
  const toast = useToast();
  const { navigate, href } = useShell();
  const [made, setMade] = useState<{ folder: string | null; files: string[] }>({ folder: null, files: [] });
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  useEffect(() => setMade(saved()), []); // eslint-disable-line react-hooks/set-state-in-effect

  const { snapshot, status, createFolder, createFile, deleteForever } = lib;
  const ids = useMemo(() => new Set(snapshot.files.filter((f) => made.files.includes(f.id) && f.trashedAt === null).map((f) => f.id)), [snapshot.files, made.files]);
  const own = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files.filter((f) => fileLive(fm, f) && !ids.has(f.id)).length;
  }, [snapshot, ids]);

  const open = useCallback(async () => {
    const there = saved();
    const folder = snapshot.folders.find((f) => f.id === there.folder && f.trashedAt === null);
    if (folder) return navigate(folderHref(folder.id));
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const files = await sampleFiles();
      const next = await letGuest(async () => {
        let root = await createFolder(SAMPLE_FOLDER, null);
        for (let n = 2; "error" in root && n < 20; n++) root = await createFolder(`${SAMPLE_FOLDER} (${n})`, null);
        if ("error" in root) throw new Error(root.error);
        const made = { folder: root.id, files: [] as string[] };
        for (const f of files) made.files.push((await createFile(f.name, root.id, f.data)).id);
        return made;
      });
      try {
        localStorage.setItem(SAMPLE_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked: they count as ordinary files */
      }
      setMade(next);
      navigate(folderHref(next.folder));
    } catch (e) {
      toast.show({ message: `The sample couldn't be made. ${describeError(e)}`, tone: "danger" });
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, [snapshot.folders, createFolder, createFile, navigate, toast]);

  const remove = useCallback(async () => {
    const there = saved();
    const folder = snapshot.folders.find((f) => f.id === there.folder);
    // Anything of the person's own that ended up in the sample folder stays, and so does the folder then.
    const mine = snapshot.files.some((f) => f.folderId === there.folder && !there.files.includes(f.id)) || snapshot.folders.some((f) => f.parentId === there.folder);
    const files = snapshot.files.filter((f) => there.files.includes(f.id)).map((file) => ({ type: "file" as const, file }));
    if (folder && !mine) await deleteForever([{ type: "folder", folder }, ...files.filter((i) => i.file.folderId !== folder.id)]);
    else if (files.length) await deleteForever(files);
    try {
      localStorage.removeItem(SAMPLE_KEY);
    } catch {
      /* nothing saved */
    }
    setMade({ folder: null, files: [] });
  }, [snapshot, deleteForever]);

  // "Try the sample workspace" on the website leads here with ?sample.
  const asked = normalizePath(href) === "/app/" && hrefParam(href, "sample") !== null;
  const started = useRef(false);
  useEffect(() => {
    if (!asked || status.state !== "ready" || started.current) return;
    started.current = true;
    void open();
  }, [asked, status.state, open]);

  const value = useMemo(() => ({ ids, own, busy, open, remove }), [ids, own, busy, open, remove]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
