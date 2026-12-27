"use client";

import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@crate/ui";
import { CheckCheck, ChevronDown, FileText, Folder, Layers, MoreHorizontal, SquareDashed, SquareSplitHorizontal, X } from "lucide-react";
import { useEffect, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { itemId, itemName, type Item } from "@/lib/library/ops";
import { describePicked, oneKind, pick, pickedNames, type Pick } from "@/lib/library/select";
import { useT } from "@/lib/i18n";
import { ItemGlyph } from "./file-list";
import { ActionMenuItems, useItemActions, type ListContext } from "./item-actions";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";

/** The usual things to do with one item, and with several. Anything else is under More. */
const FOR_ONE = ["open", "quickLook", "rename", "move", "star", "trash", "restore", "deleteForever"];
const FOR_MANY = ["move", "star", "tags", "zip", "mergePdfs", "trash", "restore", "deleteForever"];
/** The bar's own words where the menu's are long. */
const SHORT: Record<string, string> = { trash: "Trash", open: "Open", move: "Move" };

const SETTLE_MS = 500;
const rowOf = (id: string) => document.querySelector<HTMLElement>(`[role="row"][data-item-id="${CSS.escape(id)}"]`);

/**
 * What's selected, along the bottom of the page: its whole name, what it is and where, what can be
 * done with it, and ways to select more or less. It floats, so clicking a file never moves the list.
 * Used by the Library, folders, Recent, Starred, Archived, Trash and Home.
 */
export function SelectionBar({ items, all, context, onSelect }: { items: Item[]; /** Everything on the page. */ all: Item[]; context: ListContext; onSelect: (ids: Set<string>) => void }) {
  const t = useT();
  const { snapshot } = useLibrary();
  const ui = useLibraryUI();
  const actionsFor = useItemActions(context);
  const [settled, setSettled] = useState(false);
  const shown = items.length > 0;
  const last = shown ? itemId(items.at(-1)!) : null;

  // It may arrive on top of the file being double-clicked: until then clicks go through to the file.
  useEffect(() => {
    if (!shown) return;
    document.documentElement.dataset.picked = "";
    const timer = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => {
      delete document.documentElement.dataset.picked;
      window.clearTimeout(timer);
      setSettled(false);
    };
  }, [shown]);

  // Then the list moves up if the selected row is behind it.
  useEffect(() => {
    // Not while a box is being drawn: the page would move under it.
    if (!last || !settled || document.documentElement.dataset.lasso !== undefined) return;
    const row = rowOf(last)?.getBoundingClientRect();
    const bar = document.querySelector(".crate-pick")?.getBoundingClientRect();
    if (!row || !bar || row.bottom <= bar.top || row.top > bar.bottom) return;
    let el = rowOf(last)?.parentElement ?? null;
    while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    el?.scrollBy({ top: row.bottom - bar.top + 12, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [last, settled]);

  const stage = shown ? document.getElementById("stage") : null;
  if (!shown || !stage) return null;

  const one = items.length === 1 ? items[0]! : null;
  const ids = new Set(items.map(itemId));
  const choose = (how: Pick) => onSelect(pick(how, all, ids));
  const everything = items.length === all.length;
  const files = all.some((i) => i.type === "file");
  const folders = all.some((i) => i.type === "folder");
  const kind = oneKind(items);

  const actions = actionsFor(items, (i) => ui.openQuickLook({ items: one ? all : items, start: itemId(i), canOpen: context !== "trash", onMove: (id) => one && onSelect(new Set([id])), onClosed: (id) => rowOf(id)?.focus() }));
  const main = (one ? FOR_ONE : FOR_MANY).flatMap((id) => actions.find((a) => a.id === id) ?? []);
  const rest = actions.filter((a) => !main.includes(a));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    choose("none");
    if (last) rowOf(last)?.focus();
  };

  return createPortal(
    <div className="crate-pick pointer-events-none absolute inset-x-0 bottom-[var(--phone-bar,0px)] z-[var(--z-dropdown)] flex justify-center p-2 md:p-3">
      <div role="toolbar" aria-label={t("Selection")} onKeyDown={onKeyDown} className={cx("crate-float w-full max-w-[880px] rounded-xl p-2.5 shadow-3", settled && "pointer-events-auto")}>
        <div className="flex items-start gap-3 pl-1">
          {one ? (
            <span className="grid h-9 w-7 shrink-0 place-items-center">
              <ItemGlyph item={one} />
            </span>
          ) : (
            <span aria-hidden className="grid h-9 min-w-9 shrink-0 place-items-center rounded-md bg-accent px-2 text-md font-semibold tabular-nums text-accent-ink">
              {items.length}
            </span>
          )}
          <div className="min-w-0 flex-1 select-text">
            {one ? (
              <p data-testid="picked-name" className="text-md font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                {itemName(one)}
              </p>
            ) : (
              <p aria-live="polite" className="text-md font-semibold leading-snug text-ink">
                {t("{n} selected", { n: items.length })}
                <span className="ml-2 text-xs font-normal text-ink-2">{describePicked(items, snapshot)}</span>
              </p>
            )}
            <p className={cx("text-xs text-ink-2 [overflow-wrap:anywhere]", !one && "line-clamp-2")}>{one ? describePicked(items, snapshot) : pickedNames(items)}</p>
          </div>
          <IconButton label={t("Deselect all")} size="sm" onClick={() => choose("none")}>
            <X size={15} aria-hidden />
          </IconButton>
        </div>

        <div className="mt-2 flex items-center justify-between gap-x-3 gap-y-1 border-t border-line-subtle pt-2 max-md:flex-col-reverse max-md:items-stretch">
          <div className="flex items-center gap-0.5 max-md:overflow-x-auto max-md:[scrollbar-width:none]">
            {main.map((a) => (
              <Button key={a.id} size="sm" variant="ghost" icon={a.icon} aria-label={a.label.replace("…", "")} className={cx(a.danger && "text-danger hover:text-danger")} onClick={a.run}>
                {t(SHORT[a.id] ?? a.label.replace("…", ""))}
              </Button>
            ))}
            {rest.length ? (
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" icon={<MoreHorizontal size={14} aria-hidden />}>
                    {t("More")}
                  </Button>
                </MenuTrigger>
                <MenuContent label={t("More actions")}>
                  <ActionMenuItems actions={rest} flat={!one} />
                </MenuContent>
              </Menu>
            ) : null}
          </div>
          {all.length > 1 ? (
            <div role="group" aria-label={t("Select")} className="flex shrink-0 items-center gap-0.5">
              <Button size="sm" variant="ghost" disabled={everything} icon={<CheckCheck size={14} aria-hidden />} onClick={() => choose("all")}>
                {t("Select all")}
              </Button>
              <Button size="sm" variant="ghost" icon={<SquareDashed size={14} aria-hidden />} onClick={() => choose("none")}>
                {t("Deselect all")}
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <IconButton label={t("More ways to select")} size="sm">
                    <ChevronDown size={14} aria-hidden />
                  </IconButton>
                </MenuTrigger>
                <MenuContent label={t("More ways to select")} align="end">
                  <MenuItem icon={<SquareSplitHorizontal size={14} aria-hidden />} disabled={everything} onSelect={() => choose("invert")}>
                    {t("The ones not selected")}
                  </MenuItem>
                  {files && folders ? (
                    <>
                      <MenuSeparator />
                      <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => choose("files")}>
                        {t("Only files")}
                      </MenuItem>
                      <MenuItem icon={<Folder size={14} aria-hidden />} onSelect={() => choose("folders")}>
                        {t("Only folders")}
                      </MenuItem>
                    </>
                  ) : null}
                  {kind && kind !== "Folders" ? (
                    <>
                      <MenuSeparator />
                      <MenuItem icon={<Layers size={14} aria-hidden />} onSelect={() => choose("kind")}>
                        {t("All of this kind")}
                      </MenuItem>
                    </>
                  ) : null}
                </MenuContent>
              </Menu>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    stage,
  );
}
