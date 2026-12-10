"use client";

import { cx, Kbd, Tooltip } from "@crate/ui";
import { HardDrive } from "lucide-react";
import Link from "next/link";
import { places, placeForPath } from "@/lib/places";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { placeIcons } from "./use-commands";
import { Wordmark } from "../wordmark";

/**
 * Places navigation. Three layouts from one component:
 * full (≥1024 and not collapsed), rail (768–1023, or collapsed), drawer content (<768).
 */
export function Sidebar({ variant }: { variant: "auto" | "drawer" }) {
  const { path, prefs, mac, navigate } = useShell();
  const current = placeForPath(path);
  const desktop = useOnDesktop();
  const rail = variant === "auto" && prefs.sidebarCollapsed;
  const main = places.filter((p) => p.id !== "settings");
  const settings = places.find((p) => p.id === "settings")!;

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
        className={cx(
          "group flex h-8 items-center gap-2.5 rounded-sm px-2 text-sm outline-none transition-colors duration-[var(--motion-fast)]",
          "focus-visible:shadow-focus",
          active ? "bg-selected font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink",
          rail ? "justify-center px-0 lg:justify-center" : "max-lg:justify-center max-lg:px-0",
          variant === "drawer" && "!justify-start !px-2",
        )}
      >
        <Icon size={16} aria-hidden className={active ? "text-accent" : undefined} />
        <span className={cx(rail && "sr-only", variant === "auto" && !rail && "max-lg:sr-only")}>{p.label}</span>
      </Link>
    );
    const showTip = variant === "auto";
    return (
      <li key={p.id}>
        {showTip ? (
          <Tooltip content={p.label} shortcut={shortcutKeys(getShortcut(p.shortcut), mac)} side="right">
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
    <nav aria-label="Workspace" className="flex h-full flex-col gap-1 px-2 pb-3">
      <div className={cx("flex h-[var(--titlebar-h)] items-center px-2", rail ? "justify-center" : "max-lg:justify-center", variant === "drawer" && "!justify-start")}>
        <Link href="/" className="rounded-xs outline-none focus-visible:shadow-focus" aria-label="Crate website">
          <Wordmark compact={rail || undefined} />
        </Link>
      </div>
      <ul className="flex flex-col gap-0.5">{main.map(item)}</ul>
      <div className="mt-auto flex flex-col gap-2">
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
