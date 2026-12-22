"use client";

import { CustomOr } from "@/components/library/custom-icon";
import { cx, FileTypeIcon, Kbd, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@crate/ui";
import { CalendarCheck, ChevronDown, FileText, FileType, FolderPlus, FolderSync, HardDrive, LifeBuoy, Plus, Presentation, Search, Sheet, Upload, Waypoints, X } from "lucide-react";
import { ScanLine } from "lucide-react";
import { SCAN_HREF } from "@/lib/tools/scan-inbox";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { hrefParam, NAV_GROUPS, normalizePath, places, placeForPath, type PlaceId } from "@/lib/places";
import { connectedHref } from "@/lib/connections/connections";
import { useConnections } from "@/components/connections/connections-context";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { SidebarAccount } from "@/components/account/sidebar-account";
import { placeIcons } from "./use-commands";
import { Wordmark } from "../wordmark";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI, type NewFileKind } from "@/components/library/library-ui";
import { FolderGlyph } from "@/components/library/file-list";
import { getFormat } from "@crate/file-core";
import { fileHref, folderHref } from "@/lib/places";
import { useT } from "@/lib/i18n";

type Variant = "auto" | "drawer";

/** Words that only show when the sidebar is wide enough for them. */
const wordsHidden = (rail: boolean, variant: Variant) => cx(rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only");

const rowClass = (rail: boolean, variant: Variant, active = false) =>
  cx(
    "group flex h-8 w-full items-center gap-2.5 rounded-sm px-2.5 text-sm outline-none transition-colors duration-[var(--motion-fast)] focus-visible:shadow-focus",
    active ? "bg-surface font-medium text-ink shadow-1" : "text-ink-2 hover:bg-hover hover:text-ink",
    rail ? "justify-center px-0" : variant === "auto" && "max-lg:justify-center max-lg:px-0",
  );

/** A named group that folds away. In the narrow rail it's a line and the icons, always open. */
function Group({ id, label, beta, rail, variant, hasCurrent, children }: { id: string; label: string; beta?: boolean | undefined; rail: boolean; variant: Variant; hasCurrent?: boolean; children: ReactNode }) {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  const closed = prefs.navClosed.includes(id) && !hasCurrent;
  const heading = cx(rail && "hidden", variant === "auto" && !rail && "max-lg:hidden");
  return (
    <section aria-label={t(label)}>
      {variant === "auto" ? <div aria-hidden className={cx("mx-2 my-2 h-px bg-line-subtle", !rail && "lg:hidden")} /> : null}
      <button
        type="button"
        aria-expanded={!closed}
        onClick={() => setPrefs({ navClosed: closed ? prefs.navClosed.filter((x) => x !== id) : [...prefs.navClosed.filter((x) => x !== id), id] })}
        className={cx("group/head mt-5 flex h-6 w-full items-center gap-1.5 rounded-sm px-2.5 text-2xs font-medium text-ink-3 outline-none hover:text-ink-2 focus-visible:shadow-focus", heading)}
      >
        {t(label)}
        {beta ? <span className="rounded-full bg-hover px-1.5 text-2xs font-normal text-ink-2">{t("Beta")}</span> : null}
        <ChevronDown size={12} aria-hidden className={cx("ml-auto", closed ? "-rotate-90" : "opacity-0 group-hover/head:opacity-100 group-focus-visible/head:opacity-100")} />
      </button>
      <ul className={cx("mt-1 flex flex-col gap-px", closed && (rail ? "" : variant === "auto" ? "lg:hidden" : "hidden"))}>{children}</ul>
    </section>
  );
}

/**
 * Places navigation: New, Home, then groups. Three layouts from one component: full (≥1024 and not
 * collapsed), rail (768–1023, or collapsed), drawer content (<768).
 */
export function Sidebar({ variant }: { variant: Variant }) {
  const t = useT();
  const { path, prefs, mac, navigate } = useShell();
  const place = placeForPath(path);
  const current = place === "archive" ? "library" : place;
  const desktop = useOnDesktop();
  const rail = variant === "auto" && prefs.sidebarCollapsed;
  const hidden = wordsHidden(rail, variant);

  const item = (id: PlaceId) => {
    const p = places.find((x) => x.id === id)!;
    const Icon = placeIcons[id];
    const active = current === id;
    const link = (
      <Link
        href={p.href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(p.href);
        }}
        aria-current={active ? "page" : undefined}
        className={rowClass(rail, variant, active)}
      >
        <Icon size={16} aria-hidden className={cx("shrink-0", active && "text-accent")} />
        <span className={cx("truncate", hidden)}>{t(p.label)}</span>
      </Link>
    );
    return (
      <li key={id}>
        {variant === "auto" ? (
          <Tooltip content={t(p.label)} shortcut={shortcutKeys(getShortcut(p.shortcut), mac)} side="right">
            {link}
          </Tooltip>
        ) : (
          link
        )}
      </li>
    );
  };
  const foot = cx("flex h-8 min-w-0 items-center gap-2.5 rounded-sm px-2.5 text-xs text-ink-3 outline-none hover:bg-hover hover:text-ink-2 focus-visible:shadow-focus", rail ? "justify-center px-0" : variant === "auto" && "max-lg:justify-center max-lg:px-0");

  return (
    <nav aria-label={t("Workspace")} className="flex h-full flex-col px-2.5 pb-2.5">
      <div className={cx("flex h-[var(--titlebar-h)] shrink-0 items-center px-2.5", rail ? "justify-center" : variant === "auto" && "max-lg:justify-center")}>
        <Link href="/" className="rounded-xs outline-none focus-visible:shadow-focus" aria-label={t("Crate website")}>
          <Wordmark compact={rail || undefined} nameClassName={variant === "auto" ? "max-lg:hidden" : undefined} />
        </Link>
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        <NewMenu rail={rail} variant={variant} />
        <SearchButton rail={rail} variant={variant} />
      </div>
      <div className="-mx-1 mt-1.5 min-h-0 flex-1 overflow-y-auto px-1 pb-3 pt-1">
        <ul className="flex flex-col gap-px">{item("home")}</ul>
        {NAV_GROUPS.map((g) => (
          <Group key={g.id} id={g.id} label={g.label} beta={g.beta} rail={rail} variant={variant} hasCurrent={g.places.some((id) => id === current)}>
            {g.places.map(item)}
          </Group>
        ))}
        <PinnedLinks rail={rail} variant={variant} />
        <ConnectedLinks rail={rail} variant={variant} />
      </div>
      <div className="flex shrink-0 flex-col gap-px pt-2">
        <ul className="flex flex-col gap-px">
          {item("trash")}
          {item("settings")}
        </ul>
        {/* On wider screens your picture is already in the top corner. */}
        {variant === "drawer" ? <SidebarAccount labelHidden={hidden} center="" /> : null}
        <div className={cx("flex items-center", rail ? "flex-col" : variant === "auto" && "max-lg:flex-col")}>
          <Link
            href="/app/settings/storage/"
            title={t("Where your files are kept")}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.button !== 0) return;
              e.preventDefault();
              navigate("/app/settings/storage/");
            }}
            className={cx(foot, "flex-1")}
          >
            <HardDrive size={14} aria-hidden className="shrink-0" />
            <span className={cx("truncate", hidden)}>{desktop ? "Local · this Mac" : "Local · this browser"}</span>
          </Link>
          <Link href="/welcome/" target="_blank" title={t("Help & website")} className={foot}>
            <LifeBuoy size={14} aria-hidden />
            <span className="sr-only">{t("Help & website")}</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}

/** Files, words inside them, and every command. */
function SearchButton({ rail, variant }: { rail: boolean; variant: Variant }) {
  const t = useT();
  const { mac, setOverlay } = useShell();
  return (
    <button type="button" aria-label={t("Search files and commands")} onClick={() => setOverlay("palette")} className={rowClass(rail, variant)}>
      <Search size={16} aria-hidden className="shrink-0" />
      <span className={wordsHidden(rail, variant)}>{t("Search")}</span>
      <Kbd keys={shortcutKeys(getShortcut("palette"), mac)} className={cx("ml-auto", rail ? "hidden" : variant === "auto" && "max-lg:hidden")} />
    </button>
  );
}

/** Everything you can make or bring in, from any page. */
function NewMenu({ rail, variant }: { rail: boolean; variant: Variant }) {
  const t = useT();
  const { mac, setOverlay, navigate } = useShell();
  const ui = useLibraryUI();
  const make = (kind: NewFileKind) => () => {
    setOverlay(null);
    ui.createNew(kind);
  };
  const KINDS: [NewFileKind, string, typeof FileText][] = [
    ["document", "Document", FileText],
    ["spreadsheet", "Spreadsheet", Sheet],
    ["presentation", "Presentation", Presentation],
    ["organizer", "Organizer", CalendarCheck],
    ["canvas", "Canvas", Waypoints],
    ["text", "Text file", FileType],
    ["markdown", "Markdown file", FileText],
  ];
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={t("New")}
          className={cx("flex h-9 w-full items-center gap-2.5 rounded-sm bg-surface px-2.5 text-sm font-medium text-ink shadow-1 outline-none transition-shadow duration-[var(--motion-fast)] hover:shadow-2 focus-visible:shadow-focus", rail ? "justify-center px-0" : variant === "auto" && "max-lg:justify-center max-lg:px-0")}
        >
          <Plus size={16} aria-hidden className="shrink-0 text-accent" />
          <span className={wordsHidden(rail, variant)}>{t("New")}</span>
          <ChevronDown size={13} aria-hidden className={cx("ml-auto text-ink-3", rail ? "hidden" : variant === "auto" && "max-lg:hidden")} />
        </button>
      </MenuTrigger>
      <MenuContent label={t("New")} align="start">
        {KINDS.map(([kind, label, Icon]) => (
          <MenuItem key={kind} icon={<Icon size={14} aria-hidden />} {...(kind === "document" ? { shortcut: shortcutKeys(getShortcut("newDocument"), mac) } : {})} onSelect={make(kind)}>
            {t(label)}
          </MenuItem>
        ))}
        <MenuItem icon={<ScanLine size={14} aria-hidden />} onSelect={() => (setOverlay(null), navigate(SCAN_HREF))}>
          {t("Scan to PDF")}
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<FolderPlus size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("newFolder"), mac)} onSelect={() => (setOverlay(null), ui.openNewFolder())}>
          {t("Folder")}
        </MenuItem>
        <MenuItem icon={<Upload size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("addFiles"), mac)} onSelect={() => (setOverlay(null), ui.openAdd())}>
          {t("Add files from this device…")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/** "Connected" and, when there's room, each connected folder by name. */
function ConnectedLinks({ rail, variant }: { rail: boolean; variant: Variant }) {
  const t = useT();
  const { path, href, navigate } = useShell();
  const { connections, backend } = useConnections();
  if (backend?.unsupported && !connections.length) return null;
  const onConnected = normalizePath(path) === "/app/connected/";
  const active = hrefParam(href, "c");
  const go = (to: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };
  const hide = wordsHidden(rail, variant);
  return (
    <Group id="connected" label="Connected folders" rail={rail} variant={variant} hasCurrent={onConnected}>
      <li>
        <Link href="/app/connected/" onClick={go("/app/connected/")} aria-current={onConnected && !active ? "page" : undefined} className={rowClass(rail, variant, onConnected && !active)}>
          <FolderSync size={16} aria-hidden className="shrink-0" />
          <span className={hide}>{connections.length ? t("All connected") : t("Connect a folder")}</span>
        </Link>
      </li>
      {rail
        ? null
        : connections.map((c) => {
            const to = connectedHref(c.id);
            const on = onConnected && active === c.id;
            return (
              <li key={c.id} className={variant === "auto" ? "max-lg:hidden" : undefined}>
                <Link href={to} onClick={go(to)} aria-current={on ? "page" : undefined} className={cx(rowClass(rail, variant, on), "pl-8")} title={`${c.name} · ${c.source}`}>
                  <span className="truncate">{c.name}</span>
                </Link>
              </li>
            );
          })}
    </Group>
  );
}

/** Files and folders pinned from the Library (right-click → Pin to sidebar). */
function PinnedLinks({ rail, variant }: { rail: boolean; variant: Variant }) {
  const { href, navigate, prefs, setPrefs } = useShell();
  const { snapshot } = useLibrary();
  const items = prefs.pinned
    .map((id) => {
      const file = snapshot.files.find((f) => f.id === id && f.trashedAt === null);
      if (file) return { id, name: file.name, to: fileHref(file.id), file };
      const folder = snapshot.folders.find((f) => f.id === id && f.trashedAt === null);
      return folder ? { id, name: folder.name, to: folderHref(folder.id), file: null } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  if (!items.length) return null;
  const compact = rail || variant === "auto";
  return (
    <Group id="pinned" label="Pinned" rail={rail} variant={variant}>
        {items.map((p) => {
          const on = href === p.to || href.startsWith(`${p.to}&`);
          const glyph = <CustomOr id={p.id} size={16}>{p.file ? <FileTypeIcon ext={p.file.name.includes(".") ? p.file.name.slice(p.file.name.lastIndexOf(".") + 1) : p.file.formatId} family={getFormat(p.file.formatId).family} size={16} /> : <FolderGlyph id={p.id} size={16} />}</CustomOr>;
          const link = (
            <Link
              href={p.to}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                navigate(p.to);
              }}
              aria-current={on ? "page" : undefined}
              title={p.name}
              className={cx("group/pin", rowClass(rail, variant, on))}
            >
              {glyph}
              <span className={cx("min-w-0 flex-1 truncate", rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")}>{p.name}</span>
              {rail ? null : (
                <button
                  type="button"
                  aria-label={`Unpin ${p.name}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPrefs({ pinned: prefs.pinned.filter((x) => x !== p.id) });
                  }}
                  className={cx("rounded-xs p-0.5 text-ink-3 opacity-0 outline-none hover:text-ink focus-visible:opacity-100 focus-visible:shadow-focus group-hover/pin:opacity-100", variant === "auto" && "max-lg:hidden")}
                >
                  <X size={12} aria-hidden />
                </button>
              )}
            </Link>
          );
          return <li key={p.id}>{compact ? <Tooltip content={p.name} side="right">{link}</Tooltip> : link}</li>;
        })}
    </Group>
  );
}
