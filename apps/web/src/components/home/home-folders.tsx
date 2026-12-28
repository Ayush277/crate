"use client";

import { cx, IconButton, Menu, MenuContent, MenuTrigger, NameText } from "@crate/ui";
import { FolderPlus, MoreHorizontal } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { ItemGlyph } from "@/components/library/file-list";
import { ActionMenuItems, useItemActions } from "@/components/library/item-actions";
import { useLibraryUI } from "@/components/library/library-ui";
import { dropFolder } from "@/components/library/use-item-drag";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { homeFolders, type HomeFolder } from "@/lib/library/home";
import type { Snapshot } from "@/lib/library/store";
import { folderHref } from "@/lib/places";

/** This many fill one line beside New folder, so the files below stay near the top. */
const FEW = 4;

const box = "flex h-full w-full items-center gap-2.5 rounded-lg p-2.5 text-left text-sm font-medium text-ink outline-none";
const cols = "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5";
export const sectionTitle = "text-md font-semibold tracking-[-0.01em] text-ink";
export const textLink = "rounded-xs text-xs font-medium text-ink-3 outline-none hover:text-ink focus-visible:shadow-focus";

/** Your folders on Home: click to open, drop files on them, right-click for everything else. */
export function HomeFolders({ snapshot, loading }: { snapshot: Snapshot; loading: boolean }) {
  const t = useT();
  const ui = useLibraryUI();
  const { prefs } = useShell();
  const [all, setAll] = useState(false);
  const folders = useMemo(() => homeFolders(snapshot, prefs.pinned), [snapshot, prefs.pinned]);
  const shown = all ? folders : folders.slice(0, FEW);
  return (
    <section aria-labelledby="folders-heading" className="mt-8">
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
        <h3 id="folders-heading" className={sectionTitle}>
          {t("Folders")}
        </h3>
        {folders.length > FEW ? (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={textLink}>
            {all ? t("Show fewer") : t("Show all {n}", { n: folders.length })}
          </button>
        ) : null}
      </div>
      {loading ? (
        <div aria-hidden className={cx("crate-skeleton", cols)}>
          {Array.from({ length: FEW + 1 }, (_, i) => (
            <span key={i} className="h-14 rounded-lg" style={{ "--i": i } as CSSProperties} />
          ))}
        </div>
      ) : (
        <ul className={cols}>
          {shown.map((f) => (
            <FolderTile key={f.folder.id} {...f} />
          ))}
          <li>
            <button type="button" onClick={() => ui.openNewFolder(null)} className={cx(box, "min-h-14 border border-dashed border-line-strong text-ink-2 transition-colors hover:border-accent hover:text-ink focus-visible:shadow-focus")}>
              <span aria-hidden className="grid w-6 shrink-0 place-items-center">
                <FolderPlus size={18} />
              </span>
              <span className="min-w-0 truncate">{t("New folder")}</span>
            </button>
          </li>
        </ul>
      )}
    </section>
  );
}

function FolderTile({ folder, files }: HomeFolder) {
  const t = useT();
  const { navigate } = useShell();
  const actionsFor = useItemActions("home");
  const [open, setOpen] = useState(false);
  const item = { type: "folder", folder } as const;
  return (
    <li
      {...dropFolder(folder.id)}
      className="group relative rounded-lg"
      onContextMenu={(e) => {
        e.preventDefault();
        setOpen(true);
      }}
    >
      <button type="button" data-ui="card" onClick={() => navigate(folderHref(folder.id))} className={cx(box, "crate-tile min-h-14 bg-surface shadow-1 [@media(hover:none)]:pr-10")}>
        <ItemGlyph item={item} />
        <span className="min-w-0">
          <NameText name={folder.name} />
          <span className="block truncate text-xs font-normal text-ink-3">{files === 0 ? t("Empty") : files === 1 ? t("1 file") : t("{n} files", { n: files })}</span>
        </span>
      </button>
      <span className="absolute right-1.5 top-1/2 -translate-y-1/2">
        <Menu open={open} onOpenChange={setOpen}>
          <MenuTrigger asChild>
            <IconButton size="sm" label={`Actions for ${folder.name}`} className="bg-surface shadow-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100">
              <MoreHorizontal size={16} aria-hidden />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end" label={`Actions for ${folder.name}`}>
            <ActionMenuItems actions={open ? actionsFor([item]) : []} />
          </MenuContent>
        </Menu>
      </span>
    </li>
  );
}
