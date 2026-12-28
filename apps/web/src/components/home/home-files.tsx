"use client";

import { familyLabels, type FileRecord } from "@crate/file-core";
import type { FileFamily } from "@crate/design-system";
import { Button, cx, EmptyState, Menu, MenuContent, MenuRadioGroup, MenuTrigger, Segmented } from "@crate/ui";
import { ArrowDownUp, ChevronDown, Filter, PencilLine, Star, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ViewSwitch } from "@/components/library/browser";
import { FileList, type FileNote, type LibraryView } from "@/components/library/file-list";
import type { ListContext } from "@/components/library/item-actions";
import { useLibraryUI } from "@/components/library/library-ui";
import { ListSkeleton } from "@/components/library/list-skeleton";
import { SelectionBar } from "@/components/library/selection-bar";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { familyCounts, homeFiles, isNew, sortHome, type HomeSort, type HomeTab } from "@/lib/library/home";
import { folderMap, folderPath, itemId, type Item } from "@/lib/library/ops";
import type { Snapshot } from "@/lib/library/store";
import { placeLabel, readPlaces, type Place } from "@/lib/reading";
import { sectionTitle, textLink } from "./home-folders";

const TABS: { value: HomeTab; label: string }[] = [
  { value: "recent", label: "Recent" },
  { value: "starred", label: "Starred" },
  { value: "added", label: "Added" },
  { value: "edited", label: "Edited" },
  { value: "all", label: "All files" },
];

const SORTS: { value: HomeSort; label: string }[] = [
  { value: "latest", label: "Latest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "Name, A to Z" },
  { value: "nameDesc", label: "Name, Z to A" },
  { value: "largest", label: "Largest first" },
  { value: "smallest", label: "Smallest first" },
  { value: "kind", label: "By type" },
];

/** What each tab's dates mean, for the list's date column. */
const LISTS: Record<HomeTab, { context: ListContext; date?: string }> = {
  recent: { context: "recent", date: "Last used" },
  starred: { context: "starred" },
  added: { context: "home" },
  edited: { context: "search" },
  all: { context: "search" },
};

/** Two full lines of cards, or about as much height in rows. */
const FEW: Record<LibraryView, number> = { gallery: 8, grid: 12, list: 10, compact: 14 };
const MANY = 60;

const since = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function ago(t: number, now: number): string {
  const m = Math.round((t - now) / 60000);
  if (m > -1) return "just now";
  if (m > -60) return since.format(m, "minute");
  const h = Math.round(m / 60);
  if (h > -24) return since.format(h, "hour");
  return since.format(Math.round(h / 24), "day");
}

/** Your files on Home: which ones, of what type, in what order and drawn how. A click opens one. */
export function HomeFiles({ snapshot, loading }: { snapshot: Snapshot; loading: boolean }) {
  const t = useT();
  const ui = useLibraryUI();
  const { prefs, setPrefs } = useShell();
  const { homeTab: tab, homeSort: sort, homeView: view } = prefs;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [family, setFamily] = useState<FileFamily | "any">("any");
  const [more, setMore] = useState(false);
  const arrived = useArrivals(snapshot, loading, () => {
    // What was just added is what you want to see, so nothing may be hiding it.
    setFamily("any");
    if (tab === "starred" || tab === "edited") setPrefs({ homeTab: "recent" });
  });

  const inTab = useMemo(() => homeFiles(snapshot, tab), [snapshot, tab]);
  const counts = useMemo(() => familyCounts(inTab), [inTab]);
  const matching = useMemo(() => sortHome(family === "any" ? inTab : inTab.filter((f) => familyCounts([f]).has(family)), sort, tab, arrived), [inTab, family, sort, tab, arrived]);
  const items = useMemo<Item[]>(() => matching.slice(0, more ? MANY : FEW[view]).map((file) => ({ type: "file", file })), [matching, more, view]);
  const notes = useNotes(items, snapshot, tab);
  const chosen = items.filter((i) => selected.has(itemId(i)));
  const { context, date } = LISTS[tab];

  const show = (next: () => void) => {
    setSelected(new Set());
    setMore(false);
    next();
  };
  const types = familyLabels.filter(([f]) => counts.has(f) || f === family);
  const typeLabel = familyLabels.find(([f]) => f === family)?.[1];

  return (
    <section aria-labelledby="files-heading" className="mt-8">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 id="files-heading" className={cx(sectionTitle, "max-md:order-1")}>
          {t("Your files")}
        </h3>
        <div className="-my-1 py-1 max-md:order-3 max-md:-mx-4 max-md:w-screen max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none]">
          <Segmented<HomeTab> label={t("Which files to show")} value={tab} onValueChange={(homeTab) => show(() => setPrefs({ homeTab }))} options={TABS.map((x) => ({ value: x.value, label: t(x.label) }))} className="whitespace-nowrap" />
        </div>
        <div className="ml-auto flex items-center gap-0.5 max-md:order-2">
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" icon={<Filter size={14} aria-hidden />} aria-label={`${t("Type")}: ${typeLabel ?? t("All types")}`} className={cx(typeLabel && "!bg-accent/12 !text-accent")}>
                <span className="max-md:sr-only">{typeLabel ?? t("Type")}</span>
                <ChevronDown size={12} aria-hidden className="max-md:hidden" />
              </Button>
            </MenuTrigger>
            <MenuContent label={t("Type")} align="end">
              <MenuRadioGroup<FileFamily | "any">
                value={family}
                onValueChange={(f) => show(() => setFamily(f))}
                options={[{ value: "any" as const, label: `${t("All types")} (${inTab.length})` }, ...types.map(([f, label]) => ({ value: f, label: `${label} (${counts.get(f) ?? 0})` }))]}
              />
            </MenuContent>
          </Menu>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" icon={<ArrowDownUp size={14} aria-hidden />} aria-label={`${t("Sort by")}: ${t(SORTS.find((x) => x.value === sort)!.label)}`}>
                <span className="max-md:sr-only">{t(SORTS.find((x) => x.value === sort)!.label)}</span>
                <ChevronDown size={12} aria-hidden className="max-md:hidden" />
              </Button>
            </MenuTrigger>
            <MenuContent label={t("Sort by")} align="end">
              <MenuRadioGroup<HomeSort> value={sort} onValueChange={(homeSort) => show(() => setPrefs({ homeSort }))} options={SORTS.map((x) => ({ value: x.value, label: t(x.label) }))} />
            </MenuContent>
          </Menu>
          <ViewSwitch place="homeView" />
        </div>
      </div>
      {/* Every tab keeps at least this height, so what's below doesn't jump up when one has little in it. */}
      <div className="md:min-h-[260px]">
        {loading ? (
          <ListSkeleton view={view} count={view === "gallery" ? 4 : 6} label="Opening your files…" pairs />
        ) : items.length ? (
          <>
            <SelectionBar items={chosen} all={items} context={context} onSelect={setSelected} />
            <FileList key={tab} quick notes={notes} items={items} context={context} dateLabel={date} view={view} label={t(TABS.find((x) => x.value === tab)!.label)} selected={selected} onSelect={setSelected} />
            {matching.length > items.length || more ? (
              <div className="mt-3 flex items-center justify-center gap-4">
                <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={cx(textLink, "px-2 py-1")}>
                  {more ? t("Show fewer") : t("Show all {n}", { n: matching.length })}
                </button>
                {more && matching.length > MANY ? (
                  <Link href="/app/library/" className={cx(textLink, "px-2 py-1")}>
                    {t("The rest are in the Library")}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </>
        ) : family !== "any" ? (
          <EmptyState icon={<Filter size={18} aria-hidden />} title={t("Nothing of that type here")} actions={<Button onClick={() => setFamily("any")}>{t("Clear filter")}</Button>} />
        ) : tab === "starred" ? (
          <EmptyState icon={<Star size={18} aria-hidden />} title={t("No starred files")}>
            {t("Press the star on a file to keep it here.")}
          </EmptyState>
        ) : tab === "edited" ? (
          <EmptyState icon={<PencilLine size={18} aria-hidden />} title={t("Nothing edited yet")}>
            {t("Files you change will appear here.")}
          </EmptyState>
        ) : (
          <EmptyState
            icon={<Upload size={18} aria-hidden />}
            title={t("No files here yet")}
            actions={
              <Button variant="primary" icon={<Upload size={14} aria-hidden />} onClick={() => ui.openAdd(null)}>
                {t("Add files")}
              </Button>
            }
          />
        )}
      </div>
    </section>
  );
}

const NONE: ReadonlySet<string> = new Set();
/** A file that turns up with an older date came from another device, not from someone adding it here. */
const JUST_NOW_MS = 15_000;

/** The files added while Home is open. */
function useArrivals(snapshot: Snapshot, loading: boolean, onArrive: () => void): ReadonlySet<string> {
  const [arrived, setArrived] = useState(NONE);
  const known = useRef<ReadonlySet<string> | null>(null);
  const tell = useRef(onArrive);
  useEffect(() => {
    tell.current = onArrive;
  });
  useEffect(() => {
    if (loading) return;
    const before = known.current;
    known.current = new Set(snapshot.files.map((f) => f.id));
    if (!before) return;
    const now = Date.now();
    const fresh = snapshot.files.filter((f) => !before.has(f.id) && f.trashedAt === null && now - f.createdAt < JUST_NOW_MS);
    if (!fresh.length) return;
    setArrived((s) => new Set([...s, ...fresh.map((f) => f.id)]));
    tell.current();
  }, [snapshot.files, loading]);
  return arrived;
}

/** What a card says under a file's name: where you stopped reading, which folder it's in, and when. */
function useNotes(items: Item[], snapshot: Snapshot, tab: HomeTab): ReadonlyMap<string, FileNote> | undefined {
  // The clock and this browser's reading places are read after hydration, so the static page and first paint agree.
  const [here, setHere] = useState<{ now: number; places: Record<string, Place> } | null>(null);
  useEffect(() => setHere({ now: Date.now(), places: readPlaces() }), [items]); // eslint-disable-line react-hooks/set-state-in-effect
  return useMemo(() => {
    if (!here) return undefined;
    const fm = folderMap(snapshot.folders);
    return new Map(items.flatMap((i) => (i.type === "file" ? [[i.file.id, noteFor(i.file, here, folderPath(fm, i.file.folderId).at(-1)?.name, tab)] as const] : [])));
  }, [items, snapshot.folders, here, tab]);
}

function noteFor(f: FileRecord, { now, places }: { now: number; places: Record<string, Place> }, folder: string | undefined, tab: HomeTab): FileNote {
  const p = places[f.id];
  // Only once there's something to come back to: a file seen whole at a glance has no place in it.
  const place = p && (p.p < 1 || p.n > 20 || (p.pages && p.n > 1)) ? p : null;
  const when = tab === "edited" ? `edited ${ago(f.modifiedAt, now)}` : tab === "added" || f.openedAt === null ? `added ${ago(f.createdAt, now)}` : `opened ${ago(f.openedAt, now)}`;
  // The part that matters most comes first: on a small card the end is cut.
  const text = place ? `${placeLabel(place)} · ${when}` : [when[0]!.toUpperCase() + when.slice(1), folder].filter(Boolean).join(" · ");
  return { text, read: place ? place.p : null, isNew: isNew(f, now) };
}
