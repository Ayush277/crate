"use client";

import { getFormat } from "@crate/file-core";
import { FileTypeIcon } from "@crate/ui";
import { FileText, Folder, UserRound } from "lucide-react";
import { CustomOr } from "@/components/library/custom-icon";
import { useLibrary } from "@/components/library/library-context";
import { glyphExt } from "@/lib/library/glyph";
import { hrefParam, normalizePath, placeForPath } from "@/lib/places";
import { placeIcons } from "./use-commands";

/** What a tab shows, as a picture: the kind of file, a folder, or the page's own icon. */
export function TabIcon({ href, active }: { href: string; active: boolean }) {
  const { snapshot } = useLibrary();
  const place = placeForPath(href);
  const isFile = normalizePath(href) === "/app/file/";
  const folder = hrefParam(href, "folder");
  const Icon = isFile ? FileText : place === "library" && folder !== null ? Folder : place ? placeIcons[place] : href.startsWith("/app/account/") ? UserRound : FileText;
  const file = isFile ? (snapshot.files.find((f) => f.id === hrefParam(href, "id")) ?? null) : null;
  return (
    <CustomOr id={file?.id ?? folder} size={15}>
      {file ? <FileTypeIcon ext={glyphExt(file.name, file.formatId)} family={getFormat(file.formatId).family} size={15} /> : <Icon size={14} aria-hidden className={active ? "text-accent" : "text-ink-3"} />}
    </CustomOr>
  );
}
