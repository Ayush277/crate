"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useCallback } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { placeFile } from "@/lib/ai/board";
import { serializeCanvas, type CanvasDoc } from "@/lib/canvas/model";
import { startSoon } from "@/lib/canvas/open-board";
import { folderMap, folderPath } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";

/** Makes a board from files: each in its own frame, read into cards as soon as the board opens. */
export function useNewBoard() {
  const { createFile, snapshot } = useLibrary();
  const { requireAccount } = useAccount();
  const { navigate } = useShell();
  const toast = useToast();
  return useCallback(
    async (files: readonly FileRecord[]) => {
      if (!files.length || !requireAccount("create")) return;
      const fm = folderMap(snapshot.folders);
      let doc: CanvasDoc = { nodes: [], edges: [] };
      for (const f of files) doc = placeFile(doc, { id: f.id, name: f.name, path: [...folderPath(fm, f.folderId).map((x) => x.name), f.name].join("/") });
      doc = { ...doc, todo: files.map((f) => ({ id: f.id, part: 0 })) };
      const base = splitName(files[0]!.name).base;
      try {
        const made = await createFile(`${files.length > 1 ? `${base} and ${files.length - 1} more` : `${base} board`}.canvas`, files[0]!.folderId, new Blob([serializeCanvas(doc)], { type: "application/json" }));
        startSoon(made.id);
        navigate(fileHref(made.id));
      } catch (e) {
        toast.show({ message: e instanceof Error ? e.message : "Couldn't make the board.", tone: "danger" });
      }
    },
    [createFile, snapshot.folders, requireAccount, navigate, toast],
  );
}
