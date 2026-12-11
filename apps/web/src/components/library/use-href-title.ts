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
        const name = snapshot.files.find((f) => f.id === id)?.name ?? "File";
        const extra = (hrefParam(href, "with") ?? "").split(",").filter(Boolean).length;
        return extra ? `${name} +${extra}` : name;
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
