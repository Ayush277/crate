"use client";

import { splitName, uniqueName, type FileRecord } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { useLibrary } from "./library-context";

/** Plain text files that can get a rich-text notebook copy. */
export const notebookable = (f: FileRecord) => f.formatId === "txt";

/**
 * Makes a Crate document ("notebook") from a plain text file, next to it, and opens it. The
 * text file is left as it is: plain text can't hold formatting, pictures or drawings.
 */
export function useNotebookCopy() {
  const lib = useLibrary();
  const toast = useToast();
  const router = useRouter();
  return useCallback(
    async (file: FileRecord) => {
      try {
        const blob = await lib.getBytes(file);
        if (!blob) throw new Error("The file's contents are missing.");
        const [{ textToDoc }, { serializeDoc }] = await Promise.all([import("@/lib/docs/notebook"), import("@/lib/docs/schema")]);
        const name = uniqueName(`${splitName(file.name).base}.cratedoc`, takenNames(lib.snapshot, file.folderId));
        const created = await lib.createFile(name, file.folderId, serializeDoc(textToDoc(await blob.text())));
        toast.show({ message: `Made “${name}”, a notebook copy with formatting, pictures and drawings. “${file.name}” is unchanged.` });
        router.push(fileHref(created.id));
      } catch (e) {
        toast.show({ message: `Couldn't make a notebook copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
      }
    },
    [lib, toast, router],
  );
}
