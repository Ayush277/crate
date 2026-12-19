"use client";

import { sanitizeName, splitName, uniqueName } from "@crate/file-core";
import { useCallback } from "react";
import { extractEntry, extractPlan, listZip, type ZipListing } from "@/lib/archive/zip";
import { takenNames } from "@/lib/library/ops";
import { useLibrary } from "./library-context";

/** Adds files to the library inside a new folder, keeping the folders they came in. */
export function useImportTree() {
  const { snapshot, createFolder, importFiles } = useLibrary();
  return useCallback(
    async (files: File[], dirs: string[][], fallbackName: string, folderId: string | null) => {
      const paths = dirs.map((d) => [...d]);
      // When everything already sits in one top folder (the usual case), that folder becomes the
      // root instead of nesting twice.
      const tops = new Set(paths.map((p) => p[0] ?? ""));
      const single = tops.size === 1 && !tops.has("") ? [...tops][0]! : null;
      if (single) paths.forEach((p) => p.shift());
      const root = await createFolder(uniqueName(sanitizeName(single ?? fallbackName), takenNames(snapshot, folderId)), folderId);
      if ("error" in root) throw new Error(root.error);
      const made = new Map<string, string>();
      const folderOf = async (segs: string[]): Promise<string> => {
        let key = "";
        let parent = root.id;
        for (const seg of segs) {
          const name = sanitizeName(seg);
          key += `/${name.toLowerCase()}`;
          const existing = made.get(key);
          if (existing) {
            parent = existing;
            continue;
          }
          const f = await createFolder(name, parent);
          if ("error" in f) throw new Error(f.error);
          made.set(key, f.id);
          parent = f.id;
        }
        return parent;
      };
      const targets: string[] = [];
      for (const segs of paths) targets.push(await folderOf(segs));
      return importFiles(files, root.id, (i) => targets[i] ?? root.id);
    },
    [snapshot, createFolder, importFiles],
  );
}

/** Unpacks a whole ZIP into a new folder, with the same limits and safety checks everywhere. */
export function useUnpack() {
  const importTree = useImportTree();
  return useCallback(
    async (zip: Blob, name: string, folderId: string | null, options: { listing?: ZipListing; signal?: AbortSignal; onProgress?: (p: { done: number; total: number }) => void } = {}) => {
      const plan = extractPlan(options.listing ?? (await listZip(zip)));
      if (plan.refuse) throw new Error(`${plan.refuse} Split it into smaller ZIPs, or add the files themselves.`);
      if (!plan.files.length) throw new Error("There are no files in this ZIP that Crate can add.");
      options.onProgress?.({ done: 0, total: plan.files.length });
      const files: File[] = [];
      for (const [i, entry] of plan.files.entries()) {
        if (options.signal?.aborted) return { added: 0, skipped: plan.skipped.length };
        files.push(new File([await extractEntry(zip, entry, options.signal)], entry.segments!.at(-1)!, { lastModified: entry.modified?.getTime() ?? Date.now() }));
        options.onProgress?.({ done: i + 1, total: plan.files.length });
      }
      const results = await importTree(files, plan.files.map((e) => e.segments!.slice(0, -1)), splitName(name).base || "Archive", folderId);
      return { added: results.filter((r) => r.status === "added").length, skipped: plan.skipped.length };
    },
    [importTree],
  );
}
