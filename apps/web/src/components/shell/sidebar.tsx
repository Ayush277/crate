"use client";

import { CustomOr } from "@/components/library/custom-icon";
import { cx, Kbd, Tooltip, FileTypeIcon } from "@crate/ui";
import { ChevronDown, FlaskConical, FolderSync, HardDrive, LifeBuoy, Pin, Search, X } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactElement } from "react";
import { hrefParam, LAB_PLACES, LIBRARY_VIEWS, MAIN_PLACES, normalizePath, places, placeForPath, type PlaceId } from "@/lib/places";
import { connectedHref } from "@/lib/connections/connections";
import { useConnections } from "@/components/connections/connections-context";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { SidebarAccount } from "@/components/account/sidebar-account";
import { placeIcons } from "./use-commands";
import { Wordmark } from "../wordmark";
import { useLibrary } from "@/components/library/library-context";
import { FolderGlyph } from "@/components/library/file-list";
import { getFormat } from "@crate/file-core";
import { fileHref, folderHref } from "@/lib/places";
import { useT } from "@/lib/i18n";

/**
 * Places navigation. Three layouts from one component:
 * full (≥1024 and not collapsed), rail (768–1023, or collapsed), drawer content (<768).
 */
export function Sidebar({ variant }: { variant: "auto" | "drawer" }) {
  const t = useT();
  const { path, prefs, setPrefs, setOverlay, mac, navigate } = useShell();
  const place = placeForPath(path);
  const current = LIBRARY_VIEWS.some((v) => v.id === place) ? "library" : place;
  const desktop = useOnDesktop();
  const rail = variant === "auto" && prefs.sidebarCollapsed;
  const byId = (id: PlaceId) => places.find((p) => p.id === id)!;
  const labsOpen = prefs.labs || LAB_PLACES.some((id) => id === current);
  // One highlight that slides to the current place, instead of each item lighting up on its own.
  const listRef = useRef<HTMLUListElement>(null);
  const [mark, setMark] = useState<{ y: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const ul = listRef.current;
    if (!ul) return;
    const measure = () => {
      const a = ul.querySelector<HTMLElement>('[aria-current="page"]');
      setMark(a ? { y: a.getBoundingClientRect().top - ul.getBoundingClientRect().top, h: a.offsetHeight } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ul);
    return () => ro.disconnect();
  }, [current, rail, variant, labsOpen]);

  const item = (p: (typeof places)[number]) => {
    const Icon = placeIcons[p.id];
    const active = current === p.id;
    const link = (
      <Link
        href={p.href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(p.href);
        }}
        aria-current={active ? "page" : undefined}
        data-spot
        className={cx(
          "group relative z-[1] flex h-8 items-center gap-2.5 rounded-sm px-2 text-sm outline-none transition-colors duration-[var(--motion-fast)]",
          "focus-visible:shadow-focus",
          active ? cx("font-medium text-ink", !mark && "bg-selected") : "text-ink-2 hover:bg-hover hover:text-ink",
          rail ? "justify-center px-0 lg:justify-center" : "max-lg:justify-center max-lg:px-0",
          variant === "drawer" && "!justify-start !px-2",
        )}
      >
        <Icon size={16} aria-hidden className={cx("transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-110", active && "text-accent")} />
        <span className={cx(rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")}>{t(p.label)}</span>
      </Link>
    );
    const showTip = variant === "auto";
    return (
      <li key={p.id}>
        {showTip ? (
          <Tooltip content={t(p.label)} shortcut={shortcutKeys(getShortcut(p.shortcut), mac)} side="right">
            {link}
          </Tooltip>
        ) : (
          link
        )}
      </li>
    );
  };

  const labelHidden = cx(rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only");
  const rowClass = cx(
    "group relative z-[1] flex h-8 w-full items-center gap-2.5 rounded-sm px-2 text-sm text-ink-2 outline-none transition-colors hover:bg-hover hover:text-ink focus-visible:shadow-focus",
    rail ? "justify-center px-0" : "max-lg:justify-center max-lg:px-0",
    variant === "drawer" && "!justify-start !px-2",
  );
  const searchKeys = shortcutKeys(getShortcut("palette"), mac);
  const search = (
    <button type="button" data-spot className={rowClass} onClick={() => setOverlay("palette")}>
      <Search size={16} aria-hidden className="transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-110" />
      <span className={labelHidden}>{t("Search")}</span>
      <Kbd keys={searchKeys} className={cx("ml-auto", variant === "auto" && (rail ? "hidden" : "max-lg:hidden"))} />
    </button>
  );
  const labs = (
    <button type="button" aria-expanded={labsOpen} aria-label={t("Labs")} className={rowClass} onClick={() => setPrefs({ labs: !labsOpen })}>
      <FlaskConical size={16} aria-hidden />
      <span className={labelHidden}>{t("Labs")}</span>
      <ChevronDown size={13} aria-hidden className={cx("ml-auto text-ink-3 transition-transform", !labsOpen && "-rotate-90", variant === "auto" && (rail ? "hidden" : "max-lg:hidden"))} />
    </button>
  );
  const tip = (content: string, shortcut: string[] | undefined, child: ReactElement) =>
    variant === "auto" ? (
      <Tooltip content={content} {...(shortcut ? { shortcut } : {})} side="right">
        {child}
      </Tooltip>
    ) : (
      child
    );

  return (
    <nav aria-label={t("Workspace")} className="flex h-full flex-col gap-1 px-2 pb-3">
      <div className={cx("flex h-[var(--titlebar-h)] items-center px-2", rail ? "justify-center" : "max-lg:justify-center", variant === "drawer" && "!justify-start")}>
        <Link href="/" className="rounded-xs outline-none focus-visible:shadow-focus" aria-label={t("Crate website")}>
          <Wordmark compact={rail || undefined} nameClassName={variant === "auto" ? "max-lg:hidden" : undefined} animate />
        </Link>
      </div>
      <ul ref={listRef} className="relative flex flex-col gap-0.5">
        <li aria-hidden className="pointer-events-none absolute inset-x-0 top-0 rounded-sm bg-selected transition-[transform,height,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none" style={{ transform: `translateY(${mark?.y ?? 0}px)`, height: mark?.h ?? 32, opacity: mark ? 1 : 0 }}>
          <span className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-accent" />
        </li>
        {item(byId("home"))}
        <li>{tip(t("Search"), searchKeys, search)}</li>
        {MAIN_PLACES.slice(1).map((id) => item(byId(id)))}
        {item(byId("trash"))}
        <li className="mt-2">{tip(t("Labs: features still being tried out"), undefined, labs)}</li>
        {labsOpen ? LAB_PLACES.map((id) => item(byId(id))) : null}
      </ul>
      <PinnedLinks rail={rail} variant={variant} />
      <ConnectedLinks rail={rail} variant={variant} />
      <div className="mt-auto flex flex-col gap-2">
        <SidebarAccount labelHidden={labelHidden} center={cx(rail ? "justify-center" : "max-lg:justify-center", variant === "drawer" && "!justify-start")} />
        <ul>{item(byId("settings"))}</ul>
        <Link
          href="/app/settings/storage/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.button !== 0) return;
            e.preventDefault();
            navigate("/app/settings/storage/");
          }}
          className={cx(
            "flex items-center gap-2 rounded-sm px-2 py-1.5 text-xs text-ink-3 outline-none hover:text-ink-2 focus-visible:shadow-focus",
            rail ? "justify-center" : "max-lg:justify-center",
            variant === "drawer" && "!justify-start",
          )}
        >
          <HardDrive size={14} aria-hidden />
          <span className={labelHidden}>{desktop ? "Local · this Mac" : "Local · this browser"}</span>
        </Link>
        <Link
          href="/welcome/"
          target="_blank"
          className={cx("flex items-center gap-2 rounded-sm px-2 pb-1 text-xs text-ink-3 outline-none hover:text-ink-2 focus-visible:shadow-focus", rail ? "justify-center" : "max-lg:justify-center", variant === "drawer" && "!justify-start")}
        >
          <LifeBuoy size={14} aria-hidden />
          <span className={labelHidden}>{t("Help & website")}</span>
        </Link>
      </div>
    </nav>
  );
}

/** "Connected" and, when there's room, each connected folder by name. */
function ConnectedLinks({ rail, variant }: { rail: boolean; variant: "auto" | "drawer" }) {
  const t = useT();
  const { path, href, navigate } = useShell();
  const { connections, backend } = useConnections();
  if (backend?.unsupported && !connections.length) return null;
  const onConnected = normalizePath(path) === "/app/connected/";
  const active = hrefParam(href, "c");
  const compact = variant === "auto" && (rail || undefined);
  const go = (to: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };
  const cls = (on: boolean) =>
    cx(
      "flex h-8 items-center gap-2.5 rounded-sm px-2 text-sm outline-none focus-visible:shadow-focus",
      on ? "bg-selected font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink",
      rail ? "justify-center px-0" : "max-lg:justify-center max-lg:px-0",
      variant === "drawer" && "!justify-start !px-2",
    );
  const hide = cx(compact && "sr-only", variant === "auto" && !rail && "max-lg:sr-only");
  return (
    <ul className="mt-3 flex flex-col gap-0.5 border-t border-line-subtle pt-3" aria-label={t("Connected folders")}>
      <li>
        <Link href="/app/connected/" onClick={go("/app/connected/")} aria-current={onConnected && !active ? "page" : undefined} className={cls(onConnected && !active)}>
          <FolderSync size={16} aria-hidden />
          <span className={hide}>{t("Connected")}</span>
        </Link>
      </li>
      {rail
        ? null
        : connections.map((c) => {
            const to = connectedHref(c.id);
            const on = onConnected && active === c.id;
            return (
              <li key={c.id} className={variant === "auto" ? "max-lg:hidden" : undefined}>
                <Link href={to} onClick={go(to)} aria-current={on ? "page" : undefined} className={cx(cls(on), "pl-8 text-xs")} title={`${c.name} · ${c.source}`}>
                  <span className="truncate">{c.name}</span>
                </Link>
              </li>
            );
          })}
    </ul>
  );
}

/** Files and folders pinned from the Library (right-click → Pin to sidebar). */
function PinnedLinks({ rail, variant }: { rail: boolean; variant: "auto" | "drawer" }) {
  const t = useT();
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
    <section aria-label={t("Pinned")} className="mt-3 border-t border-line-subtle pt-3">
      <h2 className={cx("mb-1 flex items-center gap-1.5 px-2 text-2xs font-medium uppercase tracking-wider text-ink-3", rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")}>
        <Pin size={11} aria-hidden /> Pinned
      </h2>
      <ul className="flex flex-col gap-0.5">
        {items.map((p, i) => {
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
              className={cx(
                "group/pin crate-slide-in flex h-8 items-center gap-2.5 rounded-sm px-2 text-sm outline-none transition-colors focus-visible:shadow-focus",
                on ? "bg-selected font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink",
                rail ? "justify-center px-0" : "max-lg:justify-center max-lg:px-0",
                variant === "drawer" && "!justify-start !px-2",
              )}
              style={{ animationDelay: `${i * 30}ms` }}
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
      </ul>
    </section>
  );
}
