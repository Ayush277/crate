"use client";

import { useToast } from "@crate/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { letGuest, SAMPLE_KEY, sampleFileIds } from "@/lib/account/guest";
import { describeError } from "@/lib/library/import";
import { folderMap, fileLive } from "@/lib/library/ops";
import { fileHref, hrefParam, folderHref, normalizePath } from "@/lib/places";
import { EXAMPLE_FOLDER } from "@/lib/example-board";
import { exampleFiles, SAMPLE_FOLDER, sampleFiles } from "@/lib/sample";

interface SampleValue {
  /** The sample files that are still in the library. */
  ids: ReadonlySet<string>;
  /** Files of the person's own, not counting samples or Trash. */
  own: number;
  busy: boolean;
  open: () => Promise<void>;
  /** The example board: papers and a video that explain each other. */
  openBoard: () => Promise<void>;
  remove: () => Promise<void>;
}
const Ctx = createContext<SampleValue | null>(null);
export function useSample(): SampleValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSample must be used inside <SampleProvider>");
  return v;
}

interface Made {
  folder: string | null;
  files: string[];
  /** The example board's own folder, and the board in it. */
  example?: { folder: string; board: string };
}
const text = (v: unknown): string | null => (typeof v === "string" ? v : null);
function saved(): Made {
  try {
    const v = JSON.parse(localStorage.getItem(SAMPLE_KEY) ?? "null") as { folder?: unknown; example?: { folder?: unknown; board?: unknown } } | null;
    const [folder, board] = [text(v?.example?.folder), text(v?.example?.board)];
    return { folder: text(v?.folder), files: sampleFileIds(), ...(folder && board ? { example: { folder, board } } : {}) };
  } catch {
    return { folder: null, files: [] };
  }
}

export function SampleProvider({ children }: { children: ReactNode }) {
  const lib = useLibrary();
  const toast = useToast();
  const { navigate, href } = useShell();
  const [made, setMade] = useState<Made>({ folder: null, files: [] });
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  useEffect(() => setMade(saved()), []); // eslint-disable-line react-hooks/set-state-in-effect

  const { snapshot, status, createFolder, createFile, deleteForever } = lib;
  const ids = useMemo(() => new Set(snapshot.files.filter((f) => made.files.includes(f.id) && f.trashedAt === null).map((f) => f.id)), [snapshot.files, made.files]);
  const own = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files.filter((f) => fileLive(fm, f) && !ids.has(f.id)).length;
  }, [snapshot, ids]);

  /** Makes the files in a folder of their own, remembers which they are, and opens what they're for. */
  const make = useCallback(
    async (name: string, fill: (put: (name: string, data: Blob) => Promise<string>, folder: string) => Promise<{ made: Partial<Made>; go: string }>) => {
      if (working.current) return;
      working.current = true;
      setBusy(true);
      try {
        const files: string[] = [];
        const { made, go } = await letGuest(async () => {
          let root = await createFolder(name, null);
          for (let n = 2; "error" in root && n < 20; n++) root = await createFolder(`${name} (${n})`, null);
          if ("error" in root) throw new Error(root.error);
          const { id } = root;
          const put = async (file: string, data: Blob) => {
            const made = await createFile(file, id, data);
            files.push(made.id);
            return made.id;
          };
          return fill(put, id);
        });
        const had = saved();
        const next = { ...had, ...made, files: [...had.files, ...files] };
        try {
          localStorage.setItem(SAMPLE_KEY, JSON.stringify(next));
        } catch {
          /* storage blocked: they count as ordinary files */
        }
        setMade(next);
        navigate(go);
      } catch (e) {
        toast.show({ message: `The sample couldn't be made. ${describeError(e)}`, tone: "danger" });
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [createFolder, createFile, navigate, toast],
  );

  const open = useCallback(async () => {
    const there = saved();
    const folder = snapshot.folders.find((f) => f.id === there.folder && f.trashedAt === null);
    if (folder) return navigate(folderHref(folder.id));
    await make(SAMPLE_FOLDER, async (put, id) => {
      for (const f of await sampleFiles()) await put(f.name, f.data);
      return { made: { folder: id }, go: folderHref(id) };
    });
  }, [snapshot.folders, navigate, make]);

  const openBoard = useCallback(async () => {
    const there = saved().example;
    if (there && snapshot.files.some((f) => f.id === there.board && f.trashedAt === null)) return navigate(fileHref(there.board));
    await make(EXAMPLE_FOLDER, async (put, folder) => {
      const [{ exampleBoard }, files] = await Promise.all([import("@/lib/ai/example"), exampleFiles()]);
      const on = [];
      for (const f of files) on.push({ paper: f.paper, name: f.name, path: `${EXAMPLE_FOLDER}/${f.name}`, id: await put(f.name, f.data) });
      const board = await put("Flat 4B.canvas", new Blob([exampleBoard(on)], { type: "application/json" }));
      return { made: { example: { folder, board } }, go: fileHref(board) };
    });
  }, [snapshot.files, navigate, make]);

  const remove = useCallback(async () => {
    const there = saved();
    // Anything of the person's own that ended up in a sample folder stays, and so does the folder then.
    const folders = [there.folder, there.example?.folder].flatMap((id) => {
      const folder = snapshot.folders.find((f) => f.id === id);
      const mine = snapshot.files.some((f) => f.folderId === id && !there.files.includes(f.id)) || snapshot.folders.some((f) => f.parentId === id);
      return folder && !mine ? [folder] : [];
    });
    const files = snapshot.files.filter((f) => there.files.includes(f.id) && !folders.some((x) => x.id === f.folderId));
    const items = [...folders.map((folder) => ({ type: "folder" as const, folder })), ...files.map((file) => ({ type: "file" as const, file }))];
    if (items.length) await deleteForever(items);
    try {
      localStorage.removeItem(SAMPLE_KEY);
    } catch {
      /* nothing saved */
    }
    setMade({ folder: null, files: [] });
  }, [snapshot, deleteForever]);

  // "Try sample files" on the website leads here with ?sample, "Open this board in Crate" with ?example.
  const home = normalizePath(href) === "/app/";
  const asked = !home ? null : hrefParam(href, "example") !== null ? "board" : hrefParam(href, "sample") !== null ? "files" : null;
  const started = useRef(false);
  useEffect(() => {
    if (!asked || status.state !== "ready" || started.current) return;
    started.current = true;
    queueMicrotask(() => void (asked === "board" ? openBoard() : open()));
  }, [asked, status.state, open, openBoard]);

  const value = useMemo(() => ({ ids, own, busy, open, openBoard, remove }), [ids, own, busy, open, openBoard, remove]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
