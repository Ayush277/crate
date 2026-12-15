"use client";

import { CustomOr } from "@/components/library/custom-icon";
import { cx, Kbd, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip, FileTypeIcon } from "@crate/ui";
import { CalendarCheck, FilePlus2, FileText, FolderSync, HardDrive, NotebookPen, Pin, Plus, Presentation, Sheet, StickyNote, Upload, Waypoints, X } from "lucide-react";
import { useLibraryUI } from "@/components/library/library-ui";
import Link from "next/link";
import { Fragment, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { hrefParam, normalizePath, places, placeForPath } from "@/lib/places";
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

/** Each place keeps its own colour in every theme, monochrome ones included. */
const PLACE_COLOURS: Record<(typeof places)[number]["id"], string> = {
  home: "#3b6cf6",
  recent: "#d98a06",
  starred: "#e0a100",
  library: "#6366f1",
  ask: "#8e4ec6",
  team: "#0e9384",
  planner: "#1f9d55",
  graph: "#db2777",
  templates: "#ea580c",
  archive: "#64748b",
  trash: "#e5484d",
  settings: "#71717a",
};

/**
 * Places navigation. Three layouts from one component:
 * full (≥1024 and not collapsed), rail (768–1023, or collapsed), drawer content (<768).
 */
export function Sidebar({ variant }: { variant: "auto" | "drawer" }) {
  const t = useT();
  const { path, prefs, mac, navigate } = useShell();
  const current = placeForPath(path);
  const desktop = useOnDesktop();
  const rail = variant === "auto" && prefs.sidebarCollapsed;
  const main = places.filter((p) => p.id !== "settings");
  const { snapshot } = useLibrary();
  const counts: Partial<Record<(typeof places)[number]["id"], number>> = {
    starred: snapshot.files.filter((f) => f.starred && f.trashedAt === null).length,
    trash: snapshot.files.filter((f) => f.trashedAt !== null).length + snapshot.folders.filter((f) => f.trashedAt !== null).length,
  };
  const sections: { title: string; ids: string[] }[] = [
    { title: "Files", ids: ["home", "recent", "starred", "library"] },
    { title: "Plan & create", ids: ["ask", "team", "planner", "graph", "templates"] },
    { title: "Tidy up", ids: ["archive", "trash"] },
  ];
  const settings = places.find((p) => p.id === "settings")!;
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
  }, [current, rail, variant]);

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
          "group relative z-[1] flex h-9 items-center gap-2.5 rounded-[10px] px-1.5 text-[13.5px] outline-none transition-colors duration-[var(--motion-fast)]",
          "focus-visible:shadow-focus",
          active ? cx("font-medium text-ink", !mark && "bg-selected") : "text-ink-2 hover:bg-hover hover:text-ink",
          rail ? "justify-center px-0 lg:justify-center" : "max-lg:justify-center max-lg:px-0",
          variant === "drawer" && "!justify-start !px-2",
        )}
      >
        <span
          className={cx("grid size-6 shrink-0 place-items-center rounded-[7px] transition-[background-color,box-shadow,transform] duration-200", active ? "shadow-[0_2px_8px_-3px_var(--tile)]" : "group-hover:scale-105")}
          style={{ "--tile": PLACE_COLOURS[p.id], color: PLACE_COLOURS[p.id], background: `color-mix(in oklab, ${PLACE_COLOURS[p.id]} ${active ? 18 : 10}%, transparent)` } as React.CSSProperties}
        >
          <Icon size={15} aria-hidden className="transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-110" />
        </span>
        <span className={cx("flex-1 truncate", rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")}>{t(p.label)}</span>
        {counts[p.id] ? <span className={cx("rounded-full px-1.5 text-2xs tabular-nums", active ? "bg-accent/15 text-accent" : "text-ink-3", rail && "sr-only", variant === "auto" && !rail && "max-lg:hidden")}>{counts[p.id]}</span> : null}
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

  return (
    <nav aria-label={t("Workspace")} className="flex h-full flex-col gap-1 px-2 pb-3">
      <div className={cx("flex h-[var(--titlebar-h)] items-center px-2", rail ? "justify-center" : "max-lg:justify-center", variant === "drawer" && "!justify-start")}>
        <Link href="/" className="rounded-xs outline-none focus-visible:shadow-focus" aria-label={t("Crate website")}>
          <Wordmark compact={rail || undefined} nameClassName={variant === "auto" ? "max-lg:hidden" : undefined} animate />
        </Link>
      </div>
      <NewButton rail={rail} variant={variant} />
      <ul ref={listRef} className="relative mt-1 flex flex-col gap-px">
        <li aria-hidden className="crate-nav-mark pointer-events-none absolute inset-x-0 top-0 rounded-[10px] transition-[transform,height,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none" style={{ transform: `translateY(${mark?.y ?? 0}px)`, height: mark?.h ?? 36, opacity: mark ? 1 : 0 }} />
        {sections.map((sec, i) => (
          <Fragment key={sec.title}>
            <li role="presentation" className={cx("px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-3/80", i === 0 ? "pt-1" : "pt-4", rail && "hidden", variant === "auto" && !rail && "max-lg:hidden")}>
              {t(sec.title)}
            </li>
            {i > 0 ? <li role="presentation" aria-hidden className={cx("mx-2 my-1.5 border-t border-line-subtle", rail ? "block" : variant === "auto" ? "hidden max-lg:block" : "hidden")} /> : null}
            {main.filter((p) => sec.ids.includes(p.id)).map(item)}
          </Fragment>
        ))}
        {main.filter((p) => !sections.some((sec) => sec.ids.includes(p.id))).map(item)}
      </ul>
      <PinnedLinks rail={rail} variant={variant} />
      <ConnectedLinks rail={rail} variant={variant} />
      <div className="mt-auto flex flex-col gap-2">
        <SidebarAccount labelHidden={labelHidden} center={cx(rail ? "justify-center" : "max-lg:justify-center", variant === "drawer" && "!justify-start")} />
        <ul>{item(settings)}</ul>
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
        {variant === "auto" && !rail ? (
          <div className="hidden items-center gap-1.5 px-2 text-xs text-ink-3 lg:flex">
            <Kbd keys={shortcutKeys(getShortcut("palette"), mac)} /> for everything
          </div>
        ) : null}
      </div>
    </nav>
  );
}

/** One button for everything new: blank files of each kind, or files from this device. */
function NewButton({ rail, variant }: { rail: boolean; variant: "auto" | "drawer" }) {
  const t = useT();
  const ui = useLibraryUI();
  const compact = rail || variant === "auto";
  const kinds = [
    { kind: "document", label: "Document", icon: FileText, tint: "#2747D9" },
    { kind: "spreadsheet", label: "Spreadsheet", icon: Sheet, tint: "#1f9d55" },
    { kind: "presentation", label: "Presentation", icon: Presentation, tint: "#D2602A" },
    { kind: "organizer", label: "Organizer", icon: CalendarCheck, tint: "#0e9384" },
    { kind: "text", label: "Text note", icon: StickyNote, tint: "#64748b" },
    { kind: "markdown", label: "Markdown note", icon: NotebookPen, tint: "#8e4ec6" },
    { kind: "canvas", label: "Canvas", icon: Waypoints, tint: "#d97706" },
  ] as const;
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={t("New")}
          className={cx(
            "crate-new-btn group mt-1 flex h-9 items-center gap-2 rounded-[10px] px-2.5 text-[13.5px] font-medium text-white outline-none focus-visible:shadow-focus",
            rail ? "justify-center px-0" : compact ? "max-lg:justify-center max-lg:px-0" : undefined,
            variant === "drawer" && "!justify-start !px-2.5",
          )}
        >
          <Plus size={16} aria-hidden className="transition-transform duration-300 group-hover:rotate-90" />
          <span className={cx("flex-1 text-left", rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")}>{t("New")}</span>
          <FilePlus2 size={14} aria-hidden className={cx("opacity-70", rail && "hidden", variant === "auto" && !rail && "max-lg:hidden")} />
        </button>
      </MenuTrigger>
      <MenuContent label="New" align="start">
        {kinds.map(({ kind, label, icon: Icon, tint }) => (
          <MenuItem key={kind} icon={<Icon size={15} aria-hidden style={{ color: tint }} />} onSelect={() => ui.createNew(kind, null)}>
            {label}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={<Upload size={15} aria-hidden />} onSelect={() => ui.pickFiles(null)}>
          Add files from this device…
        </MenuItem>
      </MenuContent>
    </Menu>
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
