"use client";

import { CustomOr } from "@/components/library/custom-icon";
import { cx, FileTypeIcon, Glide, IconChip, Kbd, Menu, MenuCheckboxItem, MenuContent, MenuLabel, MenuTrigger, Tooltip, NameText } from "@crate/ui";
import { ChevronDown, FolderSync, HardDrive, LifeBuoy, Lock, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { EXTRAS, hrefParam, NAV, navPlace, normalizePath, places, placeForPath, type PlaceId } from "@/lib/places";
import { connectedHref } from "@/lib/connections/connections";
import { useConnections } from "@/components/connections/connections-context";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { SidebarAccount } from "@/components/account/sidebar-account";
import { useAccount } from "@/components/account/account-context";
import { LOCKED_PLACES } from "@/lib/account/guest";
import { placeIcons } from "./use-commands";
import { Wordmark } from "../wordmark";
import { useLibrary } from "@/components/library/library-context";
import { FolderGlyph } from "@/components/library/file-list";
import { dropFolder } from "@/components/library/use-item-drag";
import { getFormat } from "@crate/file-core";
import { fileHref, folderHref } from "@/lib/places";
import { fileActive, folderMap } from "@/lib/library/ops";
import { useT } from "@/lib/i18n";

type Variant = "auto" | "drawer";

/** Words that only show when the sidebar is wide enough for them. */
const wordsHidden = (rail: boolean, variant: Variant) => cx(rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only");

const rowClass = (rail: boolean, variant: Variant, active = false) =>
  cx(
    "group flex h-[34px] w-full items-center gap-2.5 rounded-md px-1.5 text-sm outline-none transition-colors duration-[var(--motion-fast)] focus-visible:shadow-focus",
    active ? "bg-surface font-medium text-ink shadow-1" : "text-ink-2 hover:bg-hover hover:text-ink",
    rail ? "justify-center px-0" : variant === "auto" && "max-lg:justify-center max-lg:px-0",
  );

/** A named group that folds away. In the narrow rail it's a line and the icons, always open. */
function Group({ id, label, rail, variant, hasCurrent, children }: { id: string; label: string; rail: boolean; variant: Variant; hasCurrent?: boolean; children: ReactNode }) {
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
        className={cx("group/head mt-4 flex h-6 w-full items-center gap-1.5 rounded-sm px-2.5 text-2xs font-medium text-ink-3 outline-none hover:text-ink-2 focus-visible:shadow-focus", heading)}
      >
        {t(label)}
        <ChevronDown size={12} aria-hidden className={cx("ml-auto", closed ? "-rotate-90" : "opacity-0 group-hover/head:opacity-100 group-focus-visible/head:opacity-100")} />
      </button>
      <ul className={cx("mt-1 flex flex-col gap-px", closed && (rail ? "" : variant === "auto" ? "lg:hidden" : "hidden"))}>{children}</ul>
    </section>
  );
}

/**
 * Places navigation: Search, Home, Files and Boards, then what you pinned, used last or connected. Three layouts from one component: full (≥1024 and not
 * collapsed), rail (768–1023, or collapsed), drawer content (<768).
 */
export function Sidebar({ variant }: { variant: Variant }) {
  const t = useT();
  const { path, prefs, mac, navigate } = useShell();
  const current = normalizePath(path) === "/app/connected/" ? "library" : navPlace(placeForPath(path));
  const desktop = useOnDesktop();
  const { guest } = useAccount();
  // A place that's off shows while you're on it, so the menu always says where you are.
  const shown = [...NAV, ...EXTRAS.map((x) => x.id).filter((id) => prefs.extraPlaces?.includes(id) || id === current)];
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
        {...(id === "library" ? dropFolder(null) : {})}
        className={rowClass(rail, variant, active)}
      >
        <IconChip active={active}>
          <Icon size={14} />
        </IconChip>
        <span className={cx("truncate", hidden)}>{t(p.label)}</span>
        {guest && LOCKED_PLACES[id] ? <LockMark hidden={hidden} /> : null}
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
  const foot = cx("flex h-8 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-xs text-ink-3 outline-none hover:bg-hover hover:text-ink-2 focus-visible:shadow-focus", rail ? "justify-center px-0" : variant === "auto" && "max-lg:justify-center max-lg:px-0");

  return (
    <nav aria-label={t("Workspace")} data-ui="side" className="flex h-full flex-col px-2.5 pb-2.5">
      <div className={cx("flex h-[var(--titlebar-h)] shrink-0 items-center px-2", rail ? "justify-center" : variant === "auto" && "max-lg:justify-center")}>
        <Link href="/app/" className="flex rounded-xs outline-none focus-visible:shadow-focus" aria-label={t("Crate, go to Home")}>
          <Wordmark compact={rail || undefined} nameClassName={cx("ml-1", variant === "auto" && "max-lg:hidden")} />
        </Link>
      </div>
      <div className="shrink-0">
        <SearchButton rail={rail} variant={variant} />
      </div>
      <div className="relative -mx-1 mt-1.5 min-h-0 flex-1 overflow-y-auto px-1 pb-3 pt-1">
        <Glide hover="a, button:not([aria-expanded])" />
        <ul className="flex flex-col gap-px">{shown.map(item)}</ul>
        <PinnedLinks rail={rail} variant={variant} />
        <RecentFiles rail={rail} variant={variant} />
        <ConnectedLinks rail={rail} variant={variant} />
      </div>
      <div className="relative flex shrink-0 flex-col gap-px pt-2">
        <Glide hover="a, button" />
        <ul className="flex flex-col gap-px">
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
            <HardDrive size={14} aria-hidden className="crate-duo shrink-0" />
            <span className={cx("truncate", hidden)}>{desktop ? "Local · this Mac" : "Local · this browser"}</span>
          </Link>
          <ChoosePlaces className={foot} />
          <Link href="/welcome/" target="_blank" title={t("Help & website")} className={foot}>
            <LifeBuoy size={14} aria-hidden className="crate-duo" />
            <span className="sr-only">{t("Help & website")}</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}

/** Beside a place that opens with a free account. */
function LockMark({ hidden }: { hidden: string }) {
  const t = useT();
  return (
    <span className={cx("ml-auto shrink-0 text-ink-3", hidden)} title={t("Free with an account")}>
      <Lock size={12} aria-hidden />
      <span className="sr-only">{t("Free with an account")}</span>
    </span>
  );
}

/** Adds a place to the menu, or takes it out. One that's out still opens from search. */
function ChoosePlaces({ className }: { className: string }) {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  const on = prefs.extraPlaces ?? [];
  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button" title={t("Add to the menu")} aria-label={t("Add to the menu")} className={className}>
          <SlidersHorizontal size={14} aria-hidden className="crate-duo" />
        </button>
      </MenuTrigger>
      <MenuContent align="start" label={t("Add to the menu")}>
        <MenuLabel>{t("Add to the menu")}</MenuLabel>
        {EXTRAS.map(({ id }) => (
          <MenuCheckboxItem key={id} checked={on.includes(id)} onCheckedChange={() => setPrefs({ extraPlaces: on.includes(id) ? on.filter((x) => x !== id) : [...on, id] })}>
            {t(places.find((p) => p.id === id)!.label)}
          </MenuCheckboxItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

const RECENT = 7;
/**
 * The files used last, one click away. The order holds still while you move between them: a file
 * already listed stays where it is, and one that's new to the list comes in at the top.
 */
function RecentFiles({ rail, variant }: { rail: boolean; variant: Variant }) {
  const { href, navigate, prefs } = useShell();
  const { snapshot } = useLibrary();
  const wanted = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files
      .filter((f) => f.openedAt && fileActive(fm, f) && !prefs.pinned.includes(f.id))
      .sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0))
      .slice(0, RECENT)
      .map((f) => f.id);
  }, [snapshot, prefs.pinned]);
  const [order, setOrder] = useState<string[]>([]);
  if (wanted.length !== order.length || wanted.some((id) => !order.includes(id))) setOrder([...wanted.filter((id) => !order.includes(id)), ...order.filter((id) => wanted.includes(id))]);
  // The narrow rail has no room for names, and icons alone wouldn't say which file is which.
  if (rail || !order.length) return null;
  return (
    <div className={variant === "auto" ? "max-lg:hidden" : undefined}>
      <Group id="recent" label="Recent" rail={rail} variant={variant}>
        {order.map((id) => {
          const f = snapshot.files.find((x) => x.id === id);
          if (!f) return null;
          const to = fileHref(id);
          const on = href === to || href.startsWith(`${to}&`);
          return (
            <li key={id}>
              <Link
                href={to}
                title={f.name}
                aria-current={on ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(to);
                }}
                className={rowClass(rail, variant, on)}
              >
                <span className="grid size-6 shrink-0 place-items-center">
                  <CustomOr id={id} size={16}>
                    <FileTypeIcon ext={f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".") + 1) : f.formatId} family={getFormat(f.formatId).family} size={16} />
                  </CustomOr>
                </span>
                <NameText name={f.name} className="flex-1" />
              </Link>
            </li>
          );
        })}
      </Group>
    </div>
  );
}

/** Files, words inside them, and every command. */
function SearchButton({ rail, variant }: { rail: boolean; variant: Variant }) {
  const t = useT();
  const { mac, setOverlay } = useShell();
  return (
    <button type="button" aria-label={t("Search files and commands")} onClick={() => setOverlay("palette")} className={rowClass(rail, variant)}>
      <IconChip>
        <Search size={14} />
      </IconChip>
      <span className={wordsHidden(rail, variant)}>{t("Search")}</span>
      {rail ? null : <Kbd keys={shortcutKeys(getShortcut("palette"), mac)} className={cx("ml-auto", variant === "auto" && "max-lg:hidden")} />}
    </button>
  );
}

/** "Connected" and, when there's room, each connected folder by name. */
function ConnectedLinks({ rail, variant }: { rail: boolean; variant: Variant }) {
  const t = useT();
  const { path, href, navigate } = useShell();
  const { connections } = useConnections();
  // Connecting a first folder starts in Files.
  if (!connections.length) return null;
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
          <IconChip active={onConnected && !active}>
            <FolderSync size={14} />
          </IconChip>
          <span className={hide}>{t("All connected")}</span>
        </Link>
      </li>
      {rail
        ? null
        : connections.map((c) => {
            const to = connectedHref(c.id);
            const on = onConnected && active === c.id;
            return (
              <li key={c.id} className={variant === "auto" ? "max-lg:hidden" : undefined}>
                <Link href={to} onClick={go(to)} aria-current={on ? "page" : undefined} className={cx(rowClass(rail, variant, on), "pl-10")} title={`${c.name} · ${c.source}`}>
                  <NameText name={c.name} />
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
              {...(p.file ? {} : dropFolder(p.id))}
              className={cx("group/pin", rowClass(rail, variant, on))}
            >
              <span className="grid size-6 shrink-0 place-items-center">{glyph}</span>
              <NameText name={p.name} className={cx("flex-1", rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")} />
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
