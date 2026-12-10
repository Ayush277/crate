"use client";

import { useCallback } from "react";
import { hrefParam, normalizePath, titleForPath } from "@/lib/places";
import { useLibrary } from "./library-context";

/** Title for any in-app href, resolving file and folder names from the library. */
export function useHrefTitle(): (href: string) => string {
  const { snapshot } = useLibrary();
  return useCallback(
    (href: string) => {
      const p = normalizePath(href);
      if (p === "/app/file/") {
        const id = hrefParam(href, "id");
        return snapshot.files.find((f) => f.id === id)?.name ?? "File";
      }
      if (p === "/app/library/") {
        const id = hrefParam(href, "folder");
        if (id) return snapshot.folders.find((f) => f.id === id)?.name ?? "Folder";
      }
      return titleForPath(href);
    },
    [snapshot],
  );
}
