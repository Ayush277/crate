"use client";

import { CustomIconView, useCustomIcon } from "./custom-icon";
import { formatBytes, getFormat } from "@crate/file-core";
import { cx, FileTypeIcon, FormatGlyph, Menu, MenuContent, MenuTrigger, NameText } from "@crate/ui";
import { AlertTriangle, ArrowDown, ArrowUp, Check, Folder as FolderIcon, Minus, MoreHorizontal, Star } from "lucide-react";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { folderMap, folderPath, itemId, itemName, type Item, type SortKey, type SortSpec } from "@/lib/library/ops";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";
import { canPreview, FilePreview } from "./file-preview";
import { useShell } from "@/components/shell/shell-context";
import { colourHex } from "@/lib/pins";
import { markPage } from "@/lib/places";
import { glyphExt } from "@/lib/library/glyph";
import type { TextHit } from "@/lib/search/text";
import { dropFolder, useItemDrag } from "./use-item-drag";
import { picksUp, useLasso } from "./use-lasso";
import { ActionMenuItems, useItemActions, useOpenItem, type Action, type ListContext } from "./item-actions";

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dayFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function formatDate(t: number, now = Date.now()): string {
  return now - t < 24 * 3600 * 1000 ? dateFmt.format(t) : dayFmt.format(t);
}

export function kindOf(i: Item): string {
  return i.type === "folder" ? "Folder" : getFormat(i.file.formatId).kind;
}

export function ItemGlyph({ item, large }: { item: Item; large?: boolean }) {
  const custom = useCustomIcon(item.type === "folder" ? item.folder.id : item.file.id);
  if (custom) {
    const label = item.type === "folder" ? null : glyphExt(item.file.name, item.file.formatId);
    return large ? (
      <span className="inline-flex shrink-0 flex-col items-center gap-1">
        <CustomIconView icon={custom} size={30} />
        {label ? <span className="font-mono text-2xs uppercase leading-none text-ink-2">{label}</span> : null}
      </span>
    ) : (
      <span className="inline-grid w-6 shrink-0 place-items-center">
        <CustomIconView icon={custom} size={20} />
      </span>
    );
  }
  if (item.type === "folder") return <FolderGlyph id={item.folder.id} large={large} />;
  const f = getFormat(item.file.formatId);
  // In rows the kind has its own column (and the name its extension), so the icon stands alone.
  if (!large)
    return (
      <span className="inline-grid w-6 shrink-0 place-items-center">
        <FileTypeIcon ext={glyphExt(item.file.name, f.id)} family={f.family} size={20} />
      </span>
    );
  return <FormatGlyph family={f.family} ext={glyphExt(item.file.name, f.id)} size="lg" className="shrink-0" />;
}

/** A card's picture: the file's preview where Crate can draw one, otherwise its glyph. */
function CardPicture({ item, size, children }: { item: Item; size: "sm" | "md"; children: ReactNode }) {
  if (item.type === "folder" || !canPreview(item.file)) return <div className="grid h-full w-full place-items-center">{children}</div>;
  return <FilePreview file={item.file} size={size} fallback={children} />;
}

/** List and Compact are rows with columns; Grid and Gallery are cards (Gallery's are larger, with more detail). */
export type LibraryView = "list" | "compact" | "grid" | "gallery";
const isRows = (v: LibraryView) => v === "list" || v === "compact";

interface Props {
  items: Item[];
  context: ListContext;
  view: LibraryView;
  label: string;
  selected: ReadonlySet<string>;
  onSelect: (ids: Set<string>) => void;
  sort?: SortSpec | undefined;
  onSort?: ((key: SortKey) => void) | undefined;
  /** Search results: where the words were found inside each file. */
  hits?: ReadonlyMap<string, TextHit> | undefined;
  /** Home: a click opens (ticks and modifier keys still select), and a star is one click away. */
  quick?: boolean;
  /** More to say about a file, by id. */
  notes?: ReadonlyMap<string, FileNote> | undefined;
  /** Another name for the date column. */
  dateLabel?: string | undefined;
}

export interface FileNote {
  /** Shown on large cards in place of the date. */
  text: string;
  /** How far through the file someone read, 0 to 1. */
  read: number | null;
  /** Added lately and not opened yet. */
  isNew: boolean;
}

const dateColumn: Record<ListContext, { label: string; key: SortKey | null }> = {
  library: { label: "Modified", key: "modified" },
  search: { label: "Modified", key: "modified" },
  starred: { label: "Modified", key: null },
  home: { label: "Added", key: null },
  recent: { label: "Opened", key: null },
  trash: { label: "Deleted", key: null },
  archive: { label: "Archived", key: null },
};

function dateValue(i: Item, context: ListContext): number {
  if (i.type === "folder") return context === "trash" ? (i.folder.trashedAt ?? i.folder.createdAt) : context === "archive" ? (i.folder.archivedAt ?? i.folder.createdAt) : i.folder.createdAt;
  if (context === "archive") return i.file.archivedAt ?? i.file.modifiedAt;
  // On Home, a file added and not opened yet is recent too.
  if (context === "recent") return Math.max(i.file.openedAt ?? 0, i.file.createdAt);
  if (context === "trash") return i.file.trashedAt ?? i.file.modifiedAt;
  if (context === "home") return i.file.createdAt;
  return i.file.modifiedAt;
}

/**
 * Files and folders as an ARIA grid: one tab stop, arrow keys move, Shift extends, Space has a quick
 * look, Shift+Space ticks or unticks, ⌘/Ctrl+A selects all, Enter opens, F2 renames, Delete moves to Trash, Shift+F10 opens actions.
 * Dragging from an empty spot draws a box that selects what it touches (use-lasso.ts).
 */
export function FileList({ items, context, view, label, selected, onSelect, sort, onSort, hits, quick = false, notes, dateLabel }: Props) {
  const { snapshot, setStarred } = useLibrary();
  const { openQuickLook } = useLibraryUI();
  const actionsFor = useItemActions(context);
  const openItem = useOpenItem();
  const drag = useItemDrag();
  const open = (i: Item) => {
    // A result found inside a PDF opens at the page it was found on.
    const page = hits?.get(itemId(i))?.page;
    if (page) markPage(itemId(i), page);
    openItem(i);
  };
  const [focus, setFocus] = useState(0);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const grid = useRef<HTMLDivElement>(null);
  useLasso(grid, {
    selected,
    onSelect,
    onDone: (ids) => {
      if (!ids.length) return;
      // The keyboard carries on from the box: Delete, Space and Shift+arrows work on what it chose.
      const first = items.findIndex((x) => itemId(x) === ids[0]);
      setFocus(first);
      setAnchor(first);
      rowRefs.current[first]?.focus({ preventScroll: true });
    },
  });
  const showLocation = context === "search" || context === "recent" || context === "starred" || context === "home";
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);

  const focusIndex = Math.min(focus, Math.max(0, items.length - 1));

  const selectedItems = items.filter((i) => selected.has(itemId(i)));

  const moveFocus = (to: number, extend: boolean) => {
    const n = items.length;
    if (!n) return;
    const idx = Math.max(0, Math.min(n - 1, to));
    setFocus(idx);
    rowRefs.current[idx]?.focus();
    if (extend) {
      const a = anchor ?? focusIndex;
      const [lo, hi] = a < idx ? [a, idx] : [idx, a];
      onSelect(new Set(items.slice(lo, hi + 1).map(itemId)));
      setAnchor(a);
    } else {
      onSelect(new Set([itemId(items[idx]!)]));
      setAnchor(idx);
    }
  };

  /** Goes through the ticked files when there are a few, and otherwise the whole list. */
  const quickLook = (item: Item) => {
    const few = selected.size > 1 && selected.has(itemId(item));
    openQuickLook({
      items: few ? selectedItems : items,
      start: itemId(item),
      canOpen: context !== "trash",
      onMove: (id) => {
        setFocus(items.findIndex((x) => itemId(x) === id));
        if (!few) onSelect(new Set([id]));
      },
      onClosed: (id) => document.querySelector<HTMLElement>(`[role="row"][data-item-id="${CSS.escape(id)}"]`)?.focus(),
    });
  };

  const columns = () => {
    if (isRows(view)) return 1;
    const tops = rowRefs.current.slice(0, items.length).map((r) => r?.offsetTop ?? 0);
    const first = tops[0];
    const n = tops.filter((t) => t === first).length;
    return Math.max(1, n);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const item = items[i]!;
    const mod = e.metaKey || e.ctrlKey;
    const cols = columns();
    const nav: Record<string, number> = isRows(view)
      ? { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }
      : { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: items.length - 1 };
    const to = nav[e.key];
    if (to !== undefined && !mod) {
      e.preventDefault();
      moveFocus(to, e.shiftKey);
      return;
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      onSelect(new Set(items.map(itemId)));
      return;
    }
    const targets = selected.has(itemId(item)) ? selectedItems : [item];
    const run = (id: string) => actionsFor(targets, quickLook).find((a) => a.id === id)?.run();
    switch (e.key) {
      case " ":
        e.preventDefault();
        if (e.repeat) break;
        if (e.shiftKey) toggle(i);
        else {
          if (!selected.has(itemId(item))) {
            onSelect(new Set([itemId(item)]));
            setAnchor(i);
          }
          quickLook(item);
        }
        break;
      case "Enter":
        e.preventDefault();
        if (context === "trash") run("restore");
        else open(item);
        break;
      case "F2":
        e.preventDefault();
        if (targets.length === 1) run("rename");
        break;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        run(context === "trash" ? "deleteForever" : "trash");
        break;
      case "Escape":
        if (selected.size) {
          e.preventDefault();
          onSelect(new Set());
        }
        break;
      case "ContextMenu":
        e.preventDefault();
        openMenu(i);
        break;
      case "F10":
        if (e.shiftKey) {
          e.preventDefault();
          openMenu(i);
        }
        break;
    }
  };

  const openMenu = (i: number) => {
    const id = itemId(items[i]!);
    if (!selected.has(id)) onSelect(new Set([id]));
    setFocus(i);
    setMenuFor(id);
  };

  /** The tick box on a row or card: adds or removes it without touching the rest of the selection. */
  const toggle = (i: number) => {
    const id = itemId(items[i]!);
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelect(next);
    setFocus(i);
    setAnchor(i);
  };

  const onClick = (e: MouseEvent, i: number) => {
    const id = itemId(items[i]!);
    setFocus(i);
    if (e.shiftKey) {
      const a = anchor ?? i;
      const [lo, hi] = a < i ? [a, i] : [i, a];
      onSelect(new Set(items.slice(lo, hi + 1).map(itemId)));
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onSelect(next);
    } else if (quick) {
      open(items[i]!);
      return;
    } else {
      onSelect(new Set([id]));
    }
    setAnchor(i);
  };

  const star = (item: Item) => item.type === "file" && void setStarred([item.file], !item.file.starred);

  /** Dragging a selected row takes the whole selection along; any other row goes alone. */
  const startDrag = (e: PointerEvent<HTMLDivElement>, i: number) => {
    if (context === "trash" || context === "archive" || !picksUp(e.target)) return;
    const id = itemId(items[i]!);
    const alone = !selected.has(id);
    drag(e, alone ? [items[i]!] : selectedItems, () => {
      if (alone) onSelect(new Set([id]));
      setFocus(i);
      setAnchor(i);
    });
  };

  const locationOf = (item: Item) => folderPath(fm, item.type === "file" ? item.file.folderId : item.folder.parentId).map((f) => f.name).join(" / ") || "Library";
  const menuIndex = menuFor === null ? -1 : items.findIndex((x) => itemId(x) === menuFor);
  const menuItem = menuIndex >= 0 ? items[menuIndex]! : null;
  const menuActions = menuItem ? actionsFor(selected.has(itemId(menuItem)) ? selectedItems : [menuItem], quickLook) : null;

  // Rows call back through this ref so their props stay stable (see Row).
  const api = useRef<RowApi | null>(null);
  // Runs after every render on purpose: the handlers close over this render's state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    api.current = { onKeyDown, onClick, open, openMenu, setFocus, setMenuFor, onSelect, toggle, startDrag, star };
  });
  const registerRow = useCallback((i: number, el: HTMLDivElement | null) => {
    rowRefs.current[i] = el;
  }, []);
  const focusRow = useCallback((i: number) => rowRefs.current[i]?.focus(), []);

  const date = dateColumn[context];
  const everything = items.length > 0 && selectedItems.length === items.length;
  const tickAll = (
    <button
      type="button"
      role="checkbox"
      aria-checked={everything ? true : selectedItems.length ? "mixed" : false}
      aria-label="Select all"
      onClick={() => onSelect(everything ? new Set() : new Set(items.map(itemId)))}
      className={cx(
        "-ml-1 mr-2.5 grid size-[18px] shrink-0 place-items-center rounded-xs border-[1.5px] outline-none transition-colors focus-visible:shadow-focus",
        selectedItems.length ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-transparent hover:border-ink-2",
      )}
    >
      {everything || !selectedItems.length ? <Check size={12} strokeWidth={3} aria-hidden /> : <Minus size={12} strokeWidth={3} aria-hidden />}
    </button>
  );
  const header = (key: SortKey | null, text: string, className?: string, before?: ReactNode) => {
    const active = sort && key && sort.key === key;
    return (
      <div
        role="columnheader"
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
        className={cx("flex items-center", className)}
      >
        {before}
        {key && onSort ? (
          <button type="button" onClick={() => onSort(key)} className="-mx-1 inline-flex items-center gap-1 rounded-xs px-1 hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
            {text}
            {active ? sort.dir === "asc" ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden /> : null}
          </button>
        ) : (
          text
        )}
      </div>
    );
  };

  const listCols = cx(
    "grid items-center gap-3 px-3",
    "grid-cols-[minmax(0,1fr)_32px] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_80px_164px_32px]",
    showLocation && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_80px_164px_32px]",
  );

  return (
    <div
      ref={grid}
      role="grid"
      data-ui={isRows(view) ? "rows" : "cards"}
      aria-label={label}
      aria-multiselectable="true"
      aria-rowcount={items.length + (isRows(view) ? 1 : 0)}
      className={cx(isRows(view) ? "-mx-3 max-md:-mx-2" : "")}
    >
      {isRows(view) ? (
        <div role="rowgroup">
          <div role="row" className={cx(listCols, "mb-1 h-8 text-xs text-ink-3 shadow-[inset_0_-1px_0_var(--border-subtle)]")}>
            {header(onSort ? "name" : null, "Name", undefined, tickAll)}
            {header(onSort ? "kind" : null, "Kind", "max-md:hidden")}
            {showLocation ? header(null, "Location", "max-lg:hidden") : null}
            {header(onSort ? "size" : null, "Size", "max-md:hidden justify-end")}
            {header(onSort ? date.key : null, dateLabel ?? date.label, "max-md:hidden")}
            <div role="columnheader">
              <span className="sr-only">Actions</span>
            </div>
          </div>
        </div>
      ) : null}
      <div role="rowgroup" className={cx(view === "grid" && "grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2", view === "gallery" && "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3", quick && view === "gallery" && "max-md:grid-cols-2")}>
        {items.map((item, i) => {
          const id = itemId(item);
          return (
            <Row
              key={id}
              item={item}
              index={i}
              view={view}
              context={context}
              listCols={listCols}
              hit={hits?.get(id)}
              quick={quick}
              note={notes?.get(id)}
              location={showLocation ? locationOf(item) : null}
              isSel={selected.has(id)}
              ticking={selected.size > 0}
              isFocus={i === focusIndex}
              menuActions={menuFor === id ? menuActions : null}
              registerRow={registerRow}
              focusRow={focusRow}
              api={api}
            />
          );
        })}
      </div>
    </div>
  );
}

/** The first two tags beside a file's name; the rest are in its details. */
function TagChips({ tags }: { tags: string[] }) {
  return (
    <span className="flex shrink-0 gap-1 max-sm:hidden" title={`Tags: ${tags.join(", ")}`}>
      {tags.slice(0, 2).map((t) => (
        <span key={t} className="max-w-[88px] truncate rounded-full bg-sunken px-1.5 py-px text-2xs text-ink-2">
          {t}
        </span>
      ))}
      {tags.length > 2 ? <span className="py-px text-2xs text-ink-3">+{tags.length - 2}</span> : null}
    </span>
  );
}

interface RowApi {
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>, i: number) => void;
  onClick: (e: MouseEvent, i: number) => void;
  open: (item: Item) => void;
  openMenu: (i: number) => void;
  setFocus: (i: number) => void;
  setMenuFor: (id: string | null) => void;
  onSelect: (ids: Set<string>) => void;
  toggle: (i: number) => void;
  startDrag: (e: PointerEvent<HTMLDivElement>, i: number) => void;
  star: (item: Item) => void;
}

interface RowProps {
  item: Item;
  index: number;
  view: LibraryView;
  context: ListContext;
  listCols: string;
  location: string | null;
  hit?: TextHit | undefined;
  quick: boolean;
  note?: FileNote | undefined;
  isSel: boolean;
  isFocus: boolean;
  /** Something is selected, so every tick box shows (otherwise only on hover). */
  ticking: boolean;
  /** The open row's menu actions; null for every other row. */
  menuActions: Action[] | null;
  registerRow: (i: number, el: HTMLDivElement | null) => void;
  focusRow: (i: number) => void;
  api: RefObject<RowApi | null>;
}

/**
 * One file or folder. Memoised with only primitive or stable props, so selecting, focusing or opening
 * a menu re-renders the rows that changed rather than the whole library (5,000 rows took about a second).
 */
const Row = memo(function Row({ item, index: i, view, context, listCols, location, hit, quick, note, isSel, isFocus, ticking, menuActions, registerRow, focusRow, api }: RowProps) {
  const id = itemId(item);
  // Handlers always reach the list's latest state through api, which it refreshes after every render.
  const call = () => api.current!;
      const warn = item.type === "file" ? item.file.detectionWarning : undefined;
      const starred = item.type === "file" && item.file.starred;
      // Buttons that lie on a card's picture carry their own ground, so they show on a white page too.
      const overPicture = quick && !isRows(view) && "bg-surface/90 shadow-0";
      const menu = (
        <Menu open={menuActions !== null} onOpenChange={(o) => call().setMenuFor(o ? id : null)}>
          <MenuTrigger asChild>
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Actions for ${itemName(item)}`}
              onClick={(e) => {
                e.stopPropagation();
                if (!isSel) call().onSelect(new Set([id]));
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className={cx(
                "grid size-7 place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none",
                "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 max-md:opacity-100 [@media(hover:none)]:opacity-100",
                isSel && "opacity-100",
                overPicture,
              )}
            >
              <MoreHorizontal size={16} aria-hidden />
            </button>
          </MenuTrigger>
          {menuActions ? (
            <MenuContent
              align="end"
              label={`Actions for ${itemName(item)}`}
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                focusRow(i);
              }}
            >
              <ActionMenuItems actions={menuActions} />
            </MenuContent>
          ) : null}
        </Menu>
      );
      const tick = (
        <button
          type="button"
          role="checkbox"
          tabIndex={-1}
          aria-checked={isSel}
          aria-label={`Select ${itemName(item)}`}
          onClick={(e) => {
            e.stopPropagation();
            call().toggle(i);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          className={cx(
            "grid size-[18px] shrink-0 place-items-center rounded-xs border-[1.5px] transition-[opacity,background-color] duration-150",
            isSel ? "border-accent bg-accent text-accent-ink opacity-100" : "border-ink-3 bg-surface/90 text-transparent hover:border-ink-2",
            !isSel && !ticking && "opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
          )}
        >
          <Check size={12} strokeWidth={3} aria-hidden />
        </button>
      );
      // On Home the star is a button. Elsewhere it only marks a starred file.
      const star = !quick ? (
        starred ? <Star size={12} aria-label="Starred" className={cx("shrink-0 fill-current text-warn", !isRows(view) && "mt-[3px]")} /> : null
      ) : item.type === "file" ? (
        <button
          type="button"
          tabIndex={-1}
          aria-pressed={starred}
          aria-label={`${starred ? "Remove star from" : "Star"} ${itemName(item)}`}
          title={starred ? "Remove star" : "Star"}
          onClick={(e) => {
            e.stopPropagation();
            call().star(item);
          }}
          className={cx(
            "grid size-7 shrink-0 place-items-center rounded-sm outline-none transition-opacity hover:text-warn focus-visible:shadow-focus",
            starred ? "text-warn" : "text-ink-3 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100 [@media(hover:none)]:opacity-100",
            overPicture,
          )}
        >
          <Star size={14} aria-hidden className={cx(starred && "fill-current")} />
        </button>
      ) : null;
      const fresh = note?.isNew ? <span className="shrink-0 rounded-full bg-accent/12 px-1.5 py-px text-2xs font-medium text-accent">New</span> : null;
      const common = {
        ref: (el: HTMLDivElement | null) => registerRow(i, el),
        role: "row",
        "aria-selected": isSel,
        "aria-rowindex": i + (isRows(view) ? 2 : 1),
        tabIndex: isFocus ? 0 : -1,
        "data-item-id": id,
        ...(item.type === "folder" && context !== "trash" && context !== "archive" ? dropFolder(id) : {}),
        onPointerDown: (e: PointerEvent<HTMLDivElement>) => call().startDrag(e, i),
        onDragStart: (e: MouseEvent) => e.preventDefault(),
        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.target !== e.currentTarget) return;
          call().onKeyDown(e, i);
        },
        onClick: (e: MouseEvent) => call().onClick(e, i),
        onDoubleClick: () => (context === "trash" || quick ? undefined : call().open(item)),
        onContextMenu: (e: MouseEvent) => {
          e.preventDefault();
          call().openMenu(i);
        },
        onFocus: () => call().setFocus(i),
      } as const;

      if (view === "gallery") {
        return (
          <div
            key={id}
            {...common}
            data-ui="card"
            className={cx(
              "group relative flex flex-col overflow-hidden rounded-lg outline-none focus-visible:shadow-focus",
              quick ? "crate-tile cursor-pointer" : "cursor-default transition-shadow duration-200",
              isSel ? "bg-selected shadow-[0_0_0_1.5px_var(--accent)]" : "bg-surface shadow-0 hover:shadow-2",
            )}
          >
            <div role="gridcell" className="flex min-w-0 flex-col">
              <div className="relative h-32 bg-sunken">
                <CardPicture item={item} size="md">
                  <span className="scale-125 transition-transform duration-300 ease-out">
                    <ItemGlyph item={item} large />
                  </span>
                </CardPicture>
                {note?.read != null ? (
                  <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-ink/10">
                    <span className="block h-full rounded-r-full bg-accent" style={{ width: `${Math.max(3, note.read * 100)}%` }} />
                  </span>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-col gap-1 p-3">
                <span className="flex min-w-0 items-start gap-1">
                  <span data-full-name={itemName(item)} className="line-clamp-3 text-sm font-medium [overflow-wrap:anywhere]">
                    {itemName(item)}
                  </span>
                  {quick ? null : star}
                  {warn ? (
                    <span title={warn} className="mt-[3px] shrink-0 text-warn">
                      <AlertTriangle size={12} aria-label={warn} />
                    </span>
                  ) : null}
                </span>
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2">
                  {fresh}
                  <span className="truncate">
                    {kindOf(item)}
                    {item.type === "file" ? ` · ${formatBytes(item.file.size)}` : ""}
                  </span>
                </span>
                <span className="truncate text-xs text-ink-3">
                  {note ? (
                    note.text
                  ) : (
                    <>
                      {location ? `${location} · ` : ""}
                      {context === "trash" ? "Deleted " : ""}
                      {formatDate(dateValue(item, context))}
                    </>
                  )}
                </span>
                {hit ? <HitLine hit={hit} className="line-clamp-2 text-xs" /> : null}
              </div>
            </div>
            <div role="gridcell" className="absolute left-2 top-2">
              {tick}
            </div>
            <div role="gridcell" className="absolute right-1.5 top-1.5 flex gap-1">
              {menu}
              {quick ? star : null}
            </div>
          </div>
        );
      }

      if (view === "grid") {
        return (
          <div
            key={id}
            {...common}
            data-ui="card"
            className={cx(
              "group relative flex flex-col gap-2 rounded-lg p-2.5 outline-none focus-visible:shadow-focus",
              quick ? "crate-tile cursor-pointer" : "cursor-default transition-shadow duration-200",
              isSel ? "bg-selected shadow-[0_0_0_1.5px_var(--accent)]" : "bg-surface shadow-0 hover:shadow-2",
            )}
          >
            <div role="gridcell" className="flex min-w-0 flex-col gap-3">
              <div className="h-20 overflow-hidden rounded-sm bg-sunken">
                <CardPicture item={item} size="sm">
                  <span className="transition-transform duration-300 ease-out">
                    <ItemGlyph item={item} large />
                  </span>
                </CardPicture>
              </div>
              <span className="flex min-w-0 items-start gap-1">
                <span data-full-name={itemName(item)} className="line-clamp-3 text-sm font-medium [overflow-wrap:anywhere]">
                  {itemName(item)}
                </span>
                {quick ? null : star}
                {warn ? (
                  <span title={warn} className="mt-[3px] shrink-0 text-warn">
                    <AlertTriangle size={12} aria-label={warn} />
                  </span>
                ) : null}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2">
                {fresh}
                <span className="truncate">
                  {kindOf(item)}
                  {item.type === "file" ? ` · ${formatBytes(item.file.size)}` : ""}
                </span>
              </span>
              {context === "trash" ? <span className="-mt-2 truncate text-xs text-ink-3">Deleted {formatDate(dateValue(item, context))}</span> : null}
              {hit ? <HitLine hit={hit} className="line-clamp-2 text-xs" /> : null}
            </div>
            <div role="gridcell" className="absolute left-2 top-2">
              {tick}
            </div>
            <div role="gridcell" className="absolute right-1.5 top-1.5 flex gap-1">
              {menu}
              {quick ? star : null}
            </div>
          </div>
        );
      }

      return (
        <div
          key={id}
          {...common}
          className={cx(
            listCols,
            "group rounded-sm outline-none",
            quick ? "cursor-pointer" : "cursor-default",
            view === "compact" ? "min-h-7 text-xs" : "min-h-[var(--row-h)] text-sm max-md:min-h-[52px]",
            hit && "py-1.5",
            "focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]",
            isSel ? "bg-selected" : "hover:bg-hover",
          )}
        >
          <div role="gridcell" className="-ml-1 flex min-w-0 items-center gap-2.5">
            {tick}
            <span data-grab="" className="contents">
              <ItemGlyph item={item} />
            </span>
            <span data-grab="" className="min-w-0">
              <NameText name={itemName(item)} />
              {/* Phones have no room for the columns, so the same facts sit under the name. */}
              {view === "compact" ? null : (
                <span className="block truncate text-xs text-ink-3 md:hidden">
                  {context === "trash" ? "Deleted " : ""}
                  {formatDate(dateValue(item, context))}
                  {item.type === "file" ? ` · ${formatBytes(item.file.size)}` : ""}
                </span>
              )}
            </span>
            {item.type === "file" && item.file.tags?.length ? <TagChips tags={item.file.tags} /> : null}
            {fresh}
            {star}
            {warn ? (
              <span title={warn} className="shrink-0 text-warn">
                <AlertTriangle size={13} aria-label={warn} />
              </span>
            ) : null}
          </div>
          <div role="gridcell" className="truncate text-ink-2 max-md:hidden">
            {kindOf(item)}
          </div>
          {location !== null ? (
            <div role="gridcell" className="truncate text-ink-2 max-lg:hidden" title={location}>
              {location}
            </div>
          ) : null}
          <div role="gridcell" className="text-right tabular-nums text-ink-2 max-md:hidden">
            {item.type === "file" ? formatBytes(item.file.size) : "—"}
          </div>
          <div role="gridcell" className="truncate text-ink-2 max-md:hidden">
            {formatDate(dateValue(item, context))}
          </div>
          <div role="gridcell" className="flex justify-end">
            {menu}
          </div>
          {hit ? (
            <div role="gridcell" className="col-span-full -mt-2 min-w-0 pl-[25px]">
              <HitLine hit={hit} className="truncate text-xs" />
            </div>
          ) : null}
        </div>
      );
});

/** The words around a match inside a file, with the match marked, the page, and how often it appears. */
function HitLine({ hit, className }: { hit: TextHit; className?: string }) {
  return (
    <p className={cx("text-ink-2", className)}>
      {hit.page ? <span className="text-ink-3">Page {hit.page}: </span> : null}
      {/* On a phone only the last few words before the match fit; more would push the match off the line. */}
      <span className="md:hidden">{hit.snippet.before.length > 18 ? `…${hit.snippet.before.slice(-16).replace(/^\S*\s/, "")}` : hit.snippet.before}</span>
      <span className="max-md:hidden">{hit.snippet.before}</span>
      <mark className="rounded-[2px] bg-accent/20 px-0.5 font-medium text-ink">{hit.snippet.match}</mark>
      {hit.snippet.after}
      {hit.count > 1 ? <span className="text-ink-3"> · {hit.count} times</span> : null}
    </p>
  );
}

/** A folder icon in the folder's chosen colour (Library → right-click → Folder colour). */
export function FolderGlyph({ id, large, size }: { id: string; large?: boolean | undefined; size?: number }) {
  const { prefs } = useShell();
  const hex = colourHex(prefs.folderColours[id]);
  const icon = <FolderIcon size={size ?? (large ? 28 : 19)} aria-hidden className={cx("shrink-0 transition-colors", !hex && "text-ink-3")} style={hex ? { color: hex, fill: hex, fillOpacity: 0.28 } : undefined} />;
  return large || size ? icon : <span className="inline-grid w-6 shrink-0 place-items-center">{icon}</span>;
}
