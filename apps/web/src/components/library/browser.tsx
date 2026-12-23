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
  MenuTrigger,
  Tooltip,
} from "@crate/ui";
import { ArrowDownUp, Braces, ChevronDown, ChevronRight, Eye, EyeOff, FilePlus2, FileText, FileType, Filter, FolderPlus, GalleryVerticalEnd, LayoutGrid, List, Loader2, PanelRight, Rows4, Search, Sheet, Upload, X, Presentation } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BackupBanner } from "@/components/backup/backup-context";
import { useTextIndex } from "@/components/search/text-index";
import { updateChecklist } from "@/lib/onboarding";
import type { TextHit } from "@/lib/search/text";
import { fileActive, filterByFamily, folderMap, itemId, sortItems, type Item, type SortKey } from "@/lib/library/ops";
import { folderHref, LIBRARY_VIEWS, places } from "@/lib/places";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "@/components/shell/shell-context";
import { FileList } from "./file-list";
import { Inspector } from "./inspector";
import { useItemActions, type ListContext } from "./item-actions";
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
  const bulk = actionsFor(items).filter((a) => !["open", "openTab", "quickLook", "rename", "duplicate", "download", "reveal", "pin", "folderColour"].includes(a.id));
  return (
    <div role="toolbar" aria-label={t("Selection")} className="sticky top-0 z-10 mb-3 crate-float flex flex-wrap items-center gap-1 rounded-md px-2 py-1 shadow-2">
      <span className="mr-2 text-sm font-medium" aria-live="polite">
        {items.length} selected
      </span>
      {bulk.map((a) => (
        <Button key={a.id} size="sm" variant="ghost" icon={a.icon} className={cx(a.danger && "text-danger hover:text-danger")} onClick={a.run}>
          {a.label.replace("…", "")}
        </Button>
      ))}
      <IconButton label={t("Clear selection")} size="sm" className="ml-auto" onClick={onClear}>
        <X size={14} aria-hidden />
      </IconButton>
    </div>
  );
}

/** Shared page frame for Library, Recent, Starred and Trash: toolbar, list or grid, details panel. */
export function Browser({ title, crumbs, description, items, context, sortable, searchable, searchFn, empty, headerActions }: BrowserProps) {
  const t = useT();
  const { status, snapshot } = useLibrary();
  const { prefs, setPrefs, mac } = useShell();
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
  const unread = prefs.readText ? Math.max(0, reading.total - reading.ready - reading.failed) : 0;

  // Selection only ever refers to items on screen.
  const visibleSelected = useMemo(() => new Set(shown.map(itemId).filter((id) => selected.has(id))), [shown, selected]);
  const selectedItems = shown.filter((i) => visibleSelected.has(itemId(i)));

  const onSort = (key: SortKey) => setPrefs(prefs.sortKey === key ? { sortDir: prefs.sortDir === "asc" ? "desc" : "asc" } : { sortKey: key, sortDir: key === "name" || key === "kind" ? "asc" : "desc" });

  const inspectorKeys = shortcutKeys(getShortcut("toggleInspector"), mac);

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-6 md:px-10 md:py-9">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              {crumbs && crumbs.length ? (
                <nav aria-label={t("Folder path")} className="mb-1">
                  <ol className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
                    {crumbs.map((c) => (
                      <li key={c.href} className="flex items-center gap-1">
                        <Link href={c.href} className="rounded-xs hover:text-ink hover:underline focus-visible:shadow-focus focus-visible:outline-none">
                          {c.label}
                        </Link>
                        <ChevronRight size={12} aria-hidden />
                      </li>
                    ))}
                  </ol>
                </nav>
              ) : null}
              <h2 className="truncate text-xl font-semibold tracking-[-0.022em] text-ink">{title}</h2>
              {description ? <p className="mt-1 max-w-[62ch] text-sm text-ink-2">{description}</p> : null}
            </div>
            {headerActions ? <div className="flex flex-wrap gap-2">{headerActions}</div> : null}
          </div>

          {!crumbs?.length && LIBRARY_VIEWS.some((v) => v.id === context) ? <LibraryViews current={context} /> : null}
          <BackupBanner className="mb-4" />

          <div className="mb-3 flex flex-wrap items-center gap-2">
            {searchable ? (
              <div className="relative w-full max-w-[320px] max-sm:max-w-none">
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
              <>
                <Menu>
                  <MenuTrigger asChild>
                    <Button size="sm" variant="ghost" icon={<Filter size={14} aria-hidden />} aria-label={families.size ? `Filter by type, ${families.size} selected` : "Filter by type"}>
                      {families.size ? `Type · ${families.size}` : "Type"}
                    </Button>
                  </MenuTrigger>
                  <MenuContent label={t("Filter by type")}>
                    <MenuLabel>{t("Show only")}</MenuLabel>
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
                    {families.size ? (
                      <>
                        <MenuSeparator />
                        <MenuCheckboxItem checked={false} onCheckedChange={() => setFamilies(new Set())}>
                          Clear filter
                        </MenuCheckboxItem>
                      </>
                    ) : null}
                  </MenuContent>
                </Menu>
                {tags.length || tag !== null ? (
                  <Menu>
                    <MenuTrigger asChild>
                      <Button size="sm" variant="ghost" icon={<Tag size={14} aria-hidden />} aria-label={tag === null ? "Show files with a tag" : `Showing files tagged ${tag}`}>
                        {tag ?? "Tag"}
                      </Button>
                    </MenuTrigger>
                    <MenuContent label={t("Tags")}>
                      <MenuLabel>{t("Files with this tag, in every folder")}</MenuLabel>
                      <div className="max-h-72 overflow-auto">
                        {tags.map((x) => (
                          <MenuCheckboxItem key={x.tag} checked={tag?.toLowerCase() === x.tag.toLowerCase()} onCheckedChange={(on) => setTag(on ? x.tag : null)}>
                            {`${x.tag} (${x.count})`}
                          </MenuCheckboxItem>
                        ))}
                      </div>
                    </MenuContent>
                  </Menu>
                ) : null}
                <Menu>
                  <MenuTrigger asChild>
                    <Button size="sm" variant="ghost" icon={<ArrowDownUp size={14} aria-hidden />}>
                      Sort
                    </Button>
                  </MenuTrigger>
                  <MenuContent label={t("Sort")}>
                    <MenuLabel>{t("Sort by")}</MenuLabel>
                    <MenuRadioGroup<SortKey>
                      value={prefs.sortKey}
                      onValueChange={(k) => setPrefs({ sortKey: k })}
                      options={[
                        { value: "name", label: t("Name") },
                        { value: "modified", label: t("Date modified") },
                        { value: "size", label: t("Size") },
                        { value: "kind", label: t("Kind") },
                      ]}
                    />
                    <MenuSeparator />
                    <MenuRadioGroup<"asc" | "desc">
                      value={prefs.sortDir}
                      onValueChange={(d) => setPrefs({ sortDir: d })}
                      options={[
                        { value: "asc", label: t("Ascending") },
                        { value: "desc", label: t("Descending") },
                      ]}
                    />
                  </MenuContent>
                </Menu>
              </>
            ) : null}
            <div className="ml-auto flex items-center gap-1">
              <ViewSwitch />
              <Tooltip content={prefs.inspector ? "Hide the details panel" : "Show details of the selected file"} shortcut={inspectorKeys}>
                <Button size="sm" variant="ghost" className="max-lg:hidden" aria-pressed={prefs.inspector} icon={<PanelRight size={14} aria-hidden />} onClick={() => setPrefs({ inspector: !prefs.inspector })}>
                  {prefs.inspector ? "Hide details" : "Details"}
                </Button>
              </Tooltip>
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
            <p className="flex items-center gap-2 py-10 text-sm text-ink-3" role="status">
              <Loader2 size={16} aria-hidden className="animate-spin motion-reduce:animate-none" />
              Opening your library…
            </p>
          ) : status.state === "error" ? (
            <EmptyState title={t("Crate couldn't open its storage")} icon={<X size={18} aria-hidden />}>
              {status.message} Private browsing or blocked site data can prevent Crate from saving files.
            </EmptyState>
          ) : shown.length === 0 ? (
            searching ? (
              <EmptyState title={`Nothing found for “${query.trim()}”`} icon={<Search size={18} aria-hidden />}>
                {prefs.readText
                  ? `Crate looked at every file and folder name, and at the words inside your PDFs, Word, Excel and PowerPoint files, notes and scans.${unread ? ` It is still reading ${unread} ${unread === 1 ? "file" : "files"}; results appear as it finishes.` : ""}`
                  : "Crate looked at file and folder names only. Turn on reading inside files in Settings, under Search & AI, to find words in PDFs, Word and Excel files too."}
              </EmptyState>
            ) : tag !== null ? (
              <EmptyState title={`Nothing tagged “${tag}” here`} icon={<Tag size={18} aria-hidden />} actions={<Button size="sm" onClick={() => setTag(null)}>{t("Show all files")}</Button>}>
                Add tags from a file&apos;s menu.
              </EmptyState>
            ) : families.size && items.length ? (
              <EmptyState title={t("Nothing of that type here")} icon={<Filter size={18} aria-hidden />} actions={<Button size="sm" onClick={() => setFamilies(new Set())}>{t("Clear filter")}</Button>}>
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

/** List, Compact, Grid or Gallery: one choice, saved, used by the Library, folders and Home. */
export function ViewSwitch() {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  return (
    <>
      <Tooltip content={prefs.blurPreviews ? t("Show previews") : t("Blur previews until you point at them")}>
        <IconButton label={t("Blur previews")} size="sm" aria-pressed={prefs.blurPreviews} onClick={() => setPrefs({ blurPreviews: !prefs.blurPreviews })}>
          {prefs.blurPreviews ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
        </IconButton>
      </Tooltip>
      <div role="group" aria-label={t("View")} className="flex rounded-md bg-sunken p-0.5">
        {(
          [
            ["list", "List view", <List key="i" size={14} aria-hidden />],
            ["compact", "Compact list: more files on screen", <Rows4 key="i" size={14} aria-hidden />],
            ["grid", "Grid view", <LayoutGrid key="i" size={14} aria-hidden />],
            ["gallery", "Gallery: large cards with details", <GalleryVerticalEnd key="i" size={14} aria-hidden />],
          ] as const
        ).map(([v, label, icon]) => (
          <IconButton key={v} label={label} size="sm" aria-pressed={prefs.libraryView === v} className={cx(prefs.libraryView === v && "bg-surface text-ink shadow-1")} onClick={() => setPrefs({ libraryView: v })}>
            {icon}
          </IconButton>
        ))}
      </div>
    </>
  );
}

/** Everything, Recent, Starred and Archived: the Library's own views, side by side. */
function LibraryViews({ current }: { current: string }) {
  const t = useT();
  const { navigate } = useShell();
  return (
    <nav aria-label={t("Library views")} className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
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
            className={cx("whitespace-nowrap rounded-sm px-3 py-1.5 text-sm outline-none transition-colors focus-visible:shadow-focus", on ? "bg-sunken font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
          >
            {t(v.label)}
          </Link>
        );
      })}
    </nav>
  );
}

/** Buttons for adding content, shared by Library and Home. */
export function AddButtons({ folderId, showFolder = true }: { folderId: string | null; showFolder?: boolean }) {
  const t = useT();
  const ui = useLibraryUI();
  const { mac } = useShell();
  return (
    <>
      {showFolder ? (
        <Tooltip content={t("New folder")} shortcut={shortcutKeys(getShortcut("newFolder"), mac)}>
          <Button size="sm" icon={<FolderPlus size={14} aria-hidden />} onClick={() => ui.openNewFolder(folderId)}>
            New folder
          </Button>
        </Tooltip>
      ) : null}
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" icon={<FilePlus2 size={14} aria-hidden />}>
            New <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label={t("New")}>
          <MenuItem icon={<FileText size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("newDocument"), mac)} onSelect={() => ui.createNew("document", folderId)}>
            Document
          </MenuItem>
          <MenuItem icon={<Sheet size={14} aria-hidden />} onSelect={() => ui.createNew("spreadsheet", folderId)}>
            Spreadsheet
          </MenuItem>
          <MenuItem icon={<Presentation size={14} aria-hidden />} onSelect={() => ui.createNew("presentation", folderId)}>
            Presentation
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<FileType size={14} aria-hidden />} onSelect={() => ui.createNew("text", folderId)}>
            Text file
          </MenuItem>
          <MenuItem icon={<FileText size={14} aria-hidden />} onSelect={() => ui.createNew("markdown", folderId)}>
            Markdown file
          </MenuItem>
          <MenuItem icon={<Braces size={14} aria-hidden />} onSelect={() => ui.createNew("json", folderId)}>
            JSON file
          </MenuItem>
          <MenuItem icon={<Waypoints size={14} aria-hidden />} onSelect={() => ui.createNew("canvas", folderId)}>
            Canvas
          </MenuItem>
          <MenuItem icon={<CalendarCheck size={14} aria-hidden />} onSelect={() => ui.createNew("organizer", folderId)}>
            Organizer
          </MenuItem>
          <MenuItem icon={<Lock size={14} aria-hidden />} onSelect={() => ui.openLock([], folderId)}>
            Locked folder…
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<NotebookPen size={14} aria-hidden />} onSelect={openMeetingNotes}>
            Meeting notes…
          </MenuItem>
        </MenuContent>
      </Menu>
      <Tooltip content={t("Add files")} shortcut={shortcutKeys(getShortcut("addFiles"), mac)}>
        <Button size="sm" variant="primary" icon={<Upload size={14} aria-hidden />} onClick={() => ui.openAdd(folderId)}>
          Add files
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
    <div className={cx("flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong bg-app px-6 text-center", big ? "py-16 md:py-20" : "py-12")}>
      <div className="grid size-10 place-items-center rounded-md bg-sunken text-ink-2">
        <Upload size={18} aria-hidden />
      </div>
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
