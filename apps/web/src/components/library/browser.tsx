"use client";

import { Lock, Tag, Waypoints } from "lucide-react";
import { allTags, hasTag } from "@/lib/library/tags";
import { CalendarCheck, NotebookPen } from "lucide-react";
import { openMeetingNotes } from "@/components/meetings/meeting-notes";
import { familyLabels } from "@crate/file-core";
import type { FileFamily } from "@crate/design-system";
import {
  Button,
  cx,
  EmptyArt,
  EmptyState,
  IconButton,
  inputClass,
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuSeparator,
  MenuSub,
  MenuTrigger,
  Tooltip,
} from "@crate/ui";
import { ArrowDownUp, Braces, ChevronDown, ChevronRight, FilePlus2, FileText, FileType, Filter, FolderPlus, GalleryVerticalEnd, LayoutGrid, List, MoreHorizontal, Presentation, Rows4, Search, Sheet, SlidersHorizontal, Upload, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BackupBanner } from "@/components/backup/backup-context";
import { useTextIndex } from "@/components/search/text-index";
import { updateChecklist } from "@/lib/onboarding";
import type { TextHit } from "@/lib/search/text";
import { fileActive, filterByFamily, folderMap, itemId, sortItems, type Item, type SortKey } from "@/lib/library/ops";
import { folderHref, hrefParam, LIBRARY_VIEWS, places } from "@/lib/places";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "@/components/shell/shell-context";
import { FileList, type LibraryView } from "./file-list";
import { ListSkeleton } from "./list-skeleton";
import { dropFolder } from "./use-item-drag";
import { Inspector } from "./inspector";
import { ActionMenuItems, useItemActions, type ListContext } from "./item-actions";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";
import { placeWords, useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";

export interface Crumb {
  label: string;
  href: string;
}

interface BrowserProps {
  title: string;
  crumbs?: Crumb[];
  description?: ReactNode;
  items: Item[];
  context: ListContext;
  /** Whether the user can sort and filter (Library and search). */
  sortable?: boolean;
  /** Library-only: search across everything. */
  searchable?: boolean;
  /** Called with search results to show instead of `items` when a query is typed. */
  searchFn?: (q: string) => { items: Item[]; hits: ReadonlyMap<string, TextHit> };
  empty: ReactNode;
  headerActions?: ReactNode;
}

/**
 * What can be done with several selected items at once (Delete, Star, Move…), shown once two or
 * more are selected. Shared by the Library, Recent, Starred, Trash and Home.
 */
export function SelectionBar({ items, context, onClear, min = 2 }: { items: Item[]; context: ListContext; onClear: () => void; min?: number }) {
  const t = useT();
  const actionsFor = useItemActions(context);
  if (items.length < min) return null;
  const all = actionsFor(items).filter((a) => !["open", "openTab", "quickLook", "rename", "duplicate", "reveal", "pin", "folderColour"].includes(a.id));
  const main = all.length <= 6 ? all : all.filter((a) => EVERYDAY.includes(a.id));
  const rest = all.filter((a) => !main.includes(a));
  return (
    <div role="toolbar" aria-label={t("Selection")} className="sticky top-0 z-10 mb-3 crate-float flex flex-wrap items-center gap-1 rounded-md px-2 py-1 shadow-2">
      <span className="mr-2 text-sm font-medium" aria-live="polite">
        {items.length} selected
      </span>
      {main.map((a) => (
        <Button key={a.id} size="sm" variant="ghost" icon={a.icon} className={cx(a.danger && "text-danger hover:text-danger")} onClick={a.run}>
          {a.label.replace("…", "")}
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
            <ActionMenuItems actions={rest} flat />
          </MenuContent>
        </Menu>
      ) : null}
      <IconButton label={t("Clear selection")} size="sm" className="ml-auto" onClick={onClear}>
        <X size={14} aria-hidden />
      </IconButton>
    </div>
  );
}

/** What people do with several files at once; anything else is under More. */
const EVERYDAY = ["move", "star", "tags", "zip", "mergePdfs", "trash"];

/** Shared page frame for Library, Recent, Starred and Trash: toolbar, list or grid, details panel. */
export function Browser({ title, crumbs, description, items, context, sortable, searchable, searchFn, empty, headerActions }: BrowserProps) {
  const t = useT();
  const { status, snapshot } = useLibrary();
  const { prefs, setPrefs } = useShell();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [families, setFamilies] = useState<Set<FileFamily>>(new Set());
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => allTags(snapshot), [snapshot]);

  const searching = searchable && query.trim() !== "";
  const listContext: ListContext = searching ? "search" : context;
  const sort = { key: prefs.sortKey, dir: prefs.sortDir } as const;
  const found = useMemo(() => (searching && searchFn ? searchFn(query) : null), [searching, searchFn, query]);
  const shown = useMemo(() => {
    // Results keep their own order: names first, then the best matches inside files.
    const tagged = (list: Item[]) => (tag === null ? list : list.filter((i) => i.type === "file" && hasTag(i.file, tag)));
    if (found) return tagged(filterByFamily(found.items, families));
    // A tag looks through every folder: the files that share it are rarely in the same place.
    const fm = folderMap(snapshot.folders);
    const from = tag !== null && context === "library" ? snapshot.files.filter((f) => fileActive(fm, f)).map((file) => ({ type: "file" as const, file })) : items;
    return sortable ? sortItems(filterByFamily(tagged(from), families), sort) : tagged(items);
  }, [items, found, sortable, families, tag, snapshot, context, sort.key, sort.dir]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = found?.hits;
  const inside = hits ? shown.filter((i) => hits.has(itemId(i))).length : 0;
  useEffect(() => {
    if (inside) updateChecklist({ searched: true });
  }, [inside]);
  const { status: reading } = useTextIndex();
  const filters = families.size + (tag === null ? 0 : 1);
  const unread = prefs.readText ? Math.max(0, reading.total - reading.ready - reading.failed) : 0;

  // Selection only ever refers to items on screen.
  const visibleSelected = useMemo(() => new Set(shown.map(itemId).filter((id) => selected.has(id))), [shown, selected]);
  const selectedItems = shown.filter((i) => visibleSelected.has(itemId(i)));

  const onSort = (key: SortKey) => setPrefs(prefs.sortKey === key ? { sortDir: prefs.sortDir === "asc" ? "desc" : "asc" } : { sortKey: key, sortDir: key === "name" || key === "kind" ? "asc" : "desc" });

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-6 md:px-10 md:py-9">
          {crumbs && crumbs.length ? (
            <nav aria-label={t("Folder path")} className="mb-1">
              <ol className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
                {crumbs.map((c) => (
                  <li key={c.href} className="flex items-center gap-1">
                    <Link href={c.href} {...dropFolder(hrefParam(c.href, "folder"))} className="rounded-xs px-1 py-0.5 hover:text-ink hover:underline focus-visible:shadow-focus focus-visible:outline-none">
                      {c.label}
                    </Link>
                    <ChevronRight size={12} aria-hidden />
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 className="truncate text-xl font-semibold tracking-[-0.022em] text-ink">{title}</h2>
              {description ? <p className="max-w-[78ch] text-sm text-ink-3">{description}</p> : null}
            </div>
            {headerActions ? <div className="flex flex-wrap gap-2">{headerActions}</div> : null}
          </div>

          <BackupBanner className="mb-4" />

          {/* One line of controls: which files, search, then how they're filtered and shown. */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {!crumbs?.length && LIBRARY_VIEWS.some((v) => v.id === context) ? <LibraryViews current={context} /> : null}
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 max-md:basis-full">
              {searchable ? (
                <div className="relative w-full max-w-[280px] max-md:max-w-none">
                  <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
                  <input
                    type="search"
                    aria-label={t("Search all files")}
                    placeholder={t("Search names and contents")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && query) {
                        e.preventDefault();
                        setQuery("");
                      }
                    }}
                    className={cx(inputClass, "pl-8")}
                  />
                </div>
              ) : null}
              {sortable ? (
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="ghost" className={cx(filters > 0 && "!bg-accent/12 !text-accent")} icon={<SlidersHorizontal size={14} aria-hidden />} aria-label={filters ? t("Filter and sort, {n} on", { n: filters }) : t("Filter and sort")}>
                      <span className="max-md:sr-only">{t("Filter")}</span>
                      {filters ? <span className="tabular-nums">{filters}</span> : null}
                    </Button>
                  </MenuTrigger>
                  <MenuContent label={t("Filter and sort")} align="end">
                    <MenuSub label={t("Sort by")} icon={<ArrowDownUp size={14} aria-hidden />} hint={t(SORTS.find((x) => x.value === prefs.sortKey)!.label)}>
                      <MenuRadioGroup<SortKey> value={prefs.sortKey} onValueChange={(k) => setPrefs({ sortKey: k })} options={SORTS.map((x) => ({ value: x.value, label: t(x.label) }))} />
                      <MenuSeparator />
                      <MenuRadioGroup<"asc" | "desc">
                        value={prefs.sortDir}
                        onValueChange={(d) => setPrefs({ sortDir: d })}
                        options={[
                          { value: "asc", label: t("Ascending") },
                          { value: "desc", label: t("Descending") },
                        ]}
                      />
                    </MenuSub>
                    <MenuSub label={t("Type")} icon={<Filter size={14} aria-hidden />} hint={families.size ? String(families.size) : undefined}>
                      {familyLabels.map(([f, label]) => (
                        <MenuCheckboxItem
                          key={f}
                          checked={families.has(f)}
                          onCheckedChange={(on) =>
                            setFamilies((s) => {
                              const n = new Set(s);
                              if (on) n.add(f);
                              else n.delete(f);
                              return n;
                            })
                          }
                        >
                          {label}
                        </MenuCheckboxItem>
                      ))}
                    </MenuSub>
                    {tags.length || tag !== null ? (
                      <MenuSub label={t("Tag")} icon={<Tag size={14} aria-hidden />} hint={tag ?? undefined}>
                        <MenuLabel>{t("Files with this tag, in every folder")}</MenuLabel>
                        {tags.map((x) => (
                          <MenuCheckboxItem key={x.tag} checked={tag?.toLowerCase() === x.tag.toLowerCase()} onCheckedChange={(on) => setTag(on ? x.tag : null)}>
                            {`${x.tag} (${x.count})`}
                          </MenuCheckboxItem>
                        ))}
                      </MenuSub>
                    ) : null}
                    {filters ? (
                      <>
                        <MenuSeparator />
                        <MenuItem
                          icon={<X size={14} aria-hidden />}
                          onSelect={() => {
                            setFamilies(new Set());
                            setTag(null);
                          }}
                        >
                          {t("Show all files")}
                        </MenuItem>
                      </>
                    ) : null}
                  </MenuContent>
                </Menu>
              ) : null}
              <ViewSwitch details />
            </div>
          </div>

          {found && shown.length ? (
            <p role="status" className="mb-2 text-sm text-ink-2">
              <span className="font-medium text-ink">
                {shown.length} {shown.length === 1 ? "result" : "results"}
              </span>{" "}
              for “{query.trim()}”{inside ? `, ${inside === shown.length ? (inside === 1 ? "found" : "all") : inside} inside files` : ""}
              {unread ? `. Still reading ${unread} ${unread === 1 ? "file" : "files"}, so more may appear` : ""}.
            </p>
          ) : null}

          <SelectionBar items={selectedItems} context={listContext} onClear={() => setSelected(new Set())} />

          {status.state === "loading" ? (
            <ListSkeleton view={prefs.libraryView} />
          ) : status.state === "error" ? (
            <EmptyState title={t("Crate couldn't open its storage")} icon={<X size={18} aria-hidden />}>
              {status.message} Private browsing or blocked site data can prevent Crate from saving files.
            </EmptyState>
          ) : shown.length === 0 ? (
            searching ? (
              <EmptyState title={`Nothing found for “${query.trim()}”`} icon={<Search size={18} aria-hidden />} actions={<Button variant="primary" onClick={() => setQuery("")}>{t("Clear search")}</Button>}>
                {prefs.readText
                  ? `Crate looked at every file and folder name, and at the words inside your PDFs, Word, Excel and PowerPoint files, notes and scans.${unread ? ` It is still reading ${unread} ${unread === 1 ? "file" : "files"}; results appear as it finishes.` : ""}`
                  : "Crate looked at file and folder names only. Turn on reading inside files in Settings, under Search & AI, to find words in PDFs, Word and Excel files too."}
              </EmptyState>
            ) : tag !== null ? (
              <EmptyState title={`Nothing tagged “${tag}” here`} icon={<Tag size={18} aria-hidden />} actions={<Button variant="primary" onClick={() => setTag(null)}>{t("Show all files")}</Button>}>
                Add tags from a file&apos;s menu.
              </EmptyState>
            ) : families.size && items.length ? (
              <EmptyState title={t("Nothing of that type here")} icon={<Filter size={18} aria-hidden />} actions={<Button variant="primary" onClick={() => setFamilies(new Set())}>{t("Clear filter")}</Button>}>
                Try another type or clear the filter.
              </EmptyState>
            ) : (
              empty
            )
          ) : (
            <FileList
              items={shown}
              hits={hits}
              context={listContext}
              view={prefs.libraryView}
              label={searching ? "Search results" : title}
              selected={visibleSelected}
              onSelect={setSelected}
              sort={sortable && !found ? sort : undefined}
              onSort={sortable && !found ? onSort : undefined}
            />
          )}
        </div>
      </div>
      {prefs.inspector ? (
        <div className="w-[300px] shrink-0 overflow-auto border-l border-line-subtle bg-surface max-lg:hidden" data-testid="inspector">
          <Inspector items={selectedItems} context={context === "trash" ? "trash" : "other"} />
        </div>
      ) : null}
    </div>
  );
}

const SORTS = [
  { value: "name", label: "Name" },
  { value: "modified", label: "Date modified" },
  { value: "size", label: "Size" },
  { value: "kind", label: "Kind" },
] as const satisfies readonly { value: SortKey; label: string }[];

const VIEWS = [
  { value: "list", label: "List", Icon: List },
  { value: "compact", label: "Compact list", Icon: Rows4 },
  { value: "grid", label: "Grid", Icon: LayoutGrid },
  { value: "gallery", label: "Gallery", Icon: GalleryVerticalEnd },
] as const;

/** How files are shown, in one menu: saved, and used by the Library, folders and Home. */
export function ViewSwitch({ details = false }: { /** Also offers the details panel, on pages that have one. */ details?: boolean }) {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  const now = VIEWS.find((v) => v.value === prefs.libraryView) ?? VIEWS[0];
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" icon={<now.Icon size={14} aria-hidden />} aria-label={t("View: {name}", { name: t(now.label) })}>
          <span className="max-md:sr-only">{t("View")}</span>
        </Button>
      </MenuTrigger>
      <MenuContent label={t("View")} align="end">
        <MenuRadioGroup<LibraryView> value={prefs.libraryView} onValueChange={(libraryView) => setPrefs({ libraryView })} options={VIEWS.map((v) => ({ value: v.value, label: t(v.label) }))} />
        <MenuSeparator />
        <MenuCheckboxItem checked={prefs.blurPreviews} onCheckedChange={(blurPreviews) => setPrefs({ blurPreviews })}>
          {t("Blur previews")}
        </MenuCheckboxItem>
        {details ? (
          <div className="max-lg:hidden">
            <MenuCheckboxItem checked={prefs.inspector} onCheckedChange={(inspector) => setPrefs({ inspector })}>
              {t("Details panel")}
            </MenuCheckboxItem>
          </div>
        ) : null}
      </MenuContent>
    </Menu>
  );
}

/** Everything, Recent, Starred and Archived: the Library's own views, side by side. */
function LibraryViews({ current }: { current: string }) {
  const t = useT();
  const { navigate } = useShell();
  return (
    <nav aria-label={t("Library views")} className="flex shrink-0 rounded-md bg-sunken p-0.5 max-md:w-full max-md:overflow-x-auto max-md:[scrollbar-width:none]">
      {LIBRARY_VIEWS.map((v) => {
        const href = places.find((p) => p.id === v.id)!.href;
        const on = v.id === current;
        return (
          <Link
            key={v.id}
            href={href}
            aria-current={on ? "page" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              navigate(href);
            }}
            className={cx("flex h-7 items-center justify-center whitespace-nowrap rounded-sm px-3 text-sm outline-none transition-colors focus-visible:shadow-focus max-md:flex-1", on ? "bg-surface text-ink shadow-1" : "text-ink-2 hover:text-ink")}
          >
            {t(v.label)}
          </Link>
        );
      })}
    </nav>
  );
}

/** Make something new here, or bring files in. */
export function AddButtons({ folderId }: { folderId: string | null }) {
  const t = useT();
  const ui = useLibraryUI();
  const { mac } = useShell();
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button icon={<FilePlus2 size={14} aria-hidden />}>
            {t("New")} <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label={t("New")} align="end">
          <MenuItem icon={<FolderPlus size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("newFolder"), mac)} onSelect={() => ui.openNewFolder(folderId)}>
            {t("Folder")}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<FileText size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("newDocument"), mac)} onSelect={() => ui.createNew("document", folderId)}>
            {t("Document")}
          </MenuItem>
          <MenuItem icon={<Sheet size={14} aria-hidden />} onSelect={() => ui.createNew("spreadsheet", folderId)}>
            {t("Spreadsheet")}
          </MenuItem>
          <MenuItem icon={<Presentation size={14} aria-hidden />} onSelect={() => ui.createNew("presentation", folderId)}>
            {t("Presentation")}
          </MenuItem>
          <MenuItem icon={<CalendarCheck size={14} aria-hidden />} onSelect={() => ui.createNew("organizer", folderId)}>
            {t("Organizer")}
          </MenuItem>
          <MenuItem icon={<FileType size={14} aria-hidden />} onSelect={() => ui.createNew("text", folderId)}>
            {t("Text file")}
          </MenuItem>
          <MenuSub label={t("More")} icon={<MoreHorizontal size={14} aria-hidden />}>
            <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => ui.createNew("markdown", folderId)}>
              {t("Markdown file")}
            </MenuItem>
            <MenuItem icon={<Waypoints size={14} aria-hidden />} onSelect={() => ui.createNew("canvas", folderId)}>
              {t("Canvas")}
            </MenuItem>
            <MenuItem icon={<Braces size={14} aria-hidden />} onSelect={() => ui.createNew("json", folderId)}>
              {t("JSON file")}
            </MenuItem>
            <MenuItem icon={<NotebookPen size={14} aria-hidden />} onSelect={openMeetingNotes}>
              {t("Meeting notes…")}
            </MenuItem>
            <MenuItem icon={<Lock size={14} aria-hidden />} onSelect={() => ui.openLock([], folderId)}>
              {t("Locked folder…")}
            </MenuItem>
          </MenuSub>
        </MenuContent>
      </Menu>
      <Tooltip content={t("Add files")} shortcut={shortcutKeys(getShortcut("addFiles"), mac)}>
        <Button variant="primary" icon={<Upload size={14} aria-hidden />} onClick={() => ui.openAdd(folderId)}>
          {t("Add files")}
        </Button>
      </Tooltip>
    </>
  );
}

/** Big drop target shown when the library (or a folder) is empty. */
export function DropZone({ folderId, title, big = false, actions, children }: { folderId: string | null; title: string; /** The first thing someone new sees. */ big?: boolean; actions?: ReactNode; children?: ReactNode }) {
  const where = placeWords(useOnDesktop());
  const ui = useLibraryUI();
  const { mac } = useShell();
  return (
    <div {...dropFolder(folderId)} className={cx("flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-app px-6 text-center", big ? "py-14 md:py-16" : "py-12")}>
      <EmptyArt icon={<Upload size={18} aria-hidden />} />
      <div>
        <h3 className={cx("font-semibold text-ink", big ? "text-xl tracking-[-0.02em]" : "text-md")}>{title}</h3>
        <p className="mx-auto mt-1 max-w-[52ch] text-sm text-ink-2">
          {children ?? (
            <>
              <span className="pointer-coarse:hidden">Drop files anywhere in Crate, paste them, or choose them from your computer.</span>
              <span className="hidden pointer-coarse:inline">Choose files from this device.</span> They stay in {where.place}; nothing is uploaded.
            </>
          )}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" size={big ? "lg" : "md"} icon={<Upload size={big ? 16 : 14} aria-hidden />} onClick={() => (big ? ui.pickFiles(folderId) : ui.openAdd(folderId))}>
          Choose files
        </Button>
        {actions}
      </div>
      <p className="crate-keys text-xs text-ink-3">
        Shortcut {shortcutKeys(getShortcut("addFiles"), mac).join(" ")} · Paste with {mac ? "⌘V" : "Ctrl+V"}
      </p>
    </div>
  );
}

export { folderHref };
