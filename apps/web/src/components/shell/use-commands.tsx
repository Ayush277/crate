"use client";

import type { PaletteItem } from "@crate/ui";
import {
  Clock,
  Home,
  Keyboard,
  Library,
  Monitor,
  Moon,
  PanelLeft,
  Plus,
  RotateCcw,
  Settings,
  Star,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useEffectEvent, useMemo } from "react";
import { places, settingsSections, titleForPath, type PlaceId } from "@/lib/places";
import { createMatcher, getShortcut, shortcutKeys, shortcuts, type ShortcutId } from "@/lib/shortcuts";
import { activeTab } from "@/lib/tabs";
import { useShell } from "./shell-context";

export const placeIcons: Record<PlaceId, typeof Home> = {
  home: Home,
  recent: Clock,
  starred: Star,
  library: Library,
  trash: Trash2,
  settings: Settings,
};

function isTyping(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el as HTMLElement).isContentEditable;
}

/** Runs a shortcut's action. Shared by the keyboard handler and the palette. */
export function useShortcutActions(): Record<ShortcutId, () => void> {
  const { prefs, setPrefs, dispatchTabs, setOverlay, navigate, tabs } = useShell();
  return useMemo(() => {
    const go = (id: PlaceId) => () => navigate(places.find((p) => p.id === id)!.href);
    return {
      palette: () => setOverlay("palette"),
      toggleSidebar: () => {
        if (window.matchMedia("(max-width: 767px)").matches) setOverlay("drawer");
        else setPrefs({ sidebarCollapsed: !prefs.sidebarCollapsed });
      },
      shortcuts: () => setOverlay("shortcuts"),
      newTab: () => dispatchTabs({ type: "open", href: "/app/" }),
      closeTab: () => dispatchTabs({ type: "close", id: activeTab(tabs).id }),
      reopenTab: () => dispatchTabs({ type: "reopen" }),
      nextTab: () => dispatchTabs({ type: "cycle", dir: 1 }),
      prevTab: () => dispatchTabs({ type: "cycle", dir: -1 }),
      goHome: go("home"),
      goRecent: go("recent"),
      goStarred: go("starred"),
      goLibrary: go("library"),
      goTrash: go("trash"),
      goSettings: go("settings"),
    };
  }, [prefs.sidebarCollapsed, setPrefs, dispatchTabs, setOverlay, navigate, tabs]);
}

/** Global keyboard handling. Disabled while a modal overlay owns the keyboard. */
export function useGlobalShortcuts(): void {
  const { mac, overlay } = useShell();
  const actions = useShortcutActions();

  // Reads the latest overlay and actions without re-subscribing the listener.
  const onShortcut = useEffectEvent((id: ShortcutId, e: KeyboardEvent) => {
    if (overlay && id !== "palette") return;
    e.preventDefault();
    if (id === "palette" && overlay === "palette") return;
    actions[id]();
  });

  useEffect(() => {
    const matcher = createMatcher(shortcuts, mac);
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return;
      const id = matcher.feed(e, performance.now(), isTyping(document.activeElement));
      if (id) onShortcut(id, e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac]);
}

/** Everything the ⌘K palette can do. Each item runs a real action. */
export function usePaletteItems(): PaletteItem[] {
  const { mac, prefs, setPrefs, navigate, tabs, dispatchTabs } = useShell();
  const actions = useShortcutActions();
  return useMemo(() => {
    const keys = (id: ShortcutId) => shortcutKeys(getShortcut(id), mac);
    const items: PaletteItem[] = places.map((p) => {
      const Icon = placeIcons[p.id];
      return {
        id: `go-${p.id}`,
        group: "Go to",
        label: p.label,
        icon: <Icon size={16} aria-hidden />,
        shortcut: keys(p.shortcut),
        run: () => navigate(p.href),
      };
    });
    for (const s of settingsSections) {
      items.push({
        id: `settings-${s.id}`,
        group: "Settings",
        label: `Settings: ${s.label}`,
        icon: <Settings size={16} aria-hidden />,
        run: () => navigate(`/app/settings/${s.id}/`),
      });
    }
    const themes = [
      { v: "light", label: "Use light theme", icon: Sun },
      { v: "dark", label: "Use dark theme", icon: Moon },
      { v: "system", label: "Match system theme", icon: Monitor },
    ] as const;
    for (const t of themes) {
      items.push({
        id: `theme-${t.v}`,
        group: "Appearance",
        label: t.label,
        keywords: ["theme", "appearance", "mode"],
        icon: <t.icon size={16} aria-hidden />,
        ...(prefs.theme === t.v ? { hint: "current" } : {}),
        run: () => setPrefs({ theme: t.v }),
      });
    }
    for (const d of ["compact", "default", "comfortable"] as const) {
      items.push({
        id: `density-${d}`,
        group: "Appearance",
        label: `Density: ${d[0]!.toUpperCase()}${d.slice(1)}`,
        keywords: ["rows", "spacing"],
        ...(prefs.density === d ? { hint: "current" } : {}),
        run: () => setPrefs({ density: d }),
      });
    }
    items.push(
      { id: "tab-new", group: "Tabs", label: "New tab", icon: <Plus size={16} aria-hidden />, shortcut: keys("newTab"), run: actions.newTab },
      { id: "tab-close", group: "Tabs", label: "Close tab", icon: <X size={16} aria-hidden />, shortcut: keys("closeTab"), run: actions.closeTab },
    );
    if (tabs.closed.length) {
      items.push({ id: "tab-reopen", group: "Tabs", label: "Reopen closed tab", icon: <RotateCcw size={16} aria-hidden />, shortcut: keys("reopenTab"), run: actions.reopenTab });
    }
    if (tabs.tabs.length > 1) {
      for (const t of tabs.tabs) {
        items.push({
          id: `tab-switch-${t.id}`,
          group: "Tabs",
          label: `Switch to tab: ${titleForPath(t.href)}`,
          ...(t.id === tabs.activeId ? { hint: "current" } : {}),
          run: () => dispatchTabs({ type: "activate", id: t.id }),
        });
      }
    }
    items.push(
      { id: "sidebar", group: "View", label: "Toggle sidebar", icon: <PanelLeft size={16} aria-hidden />, shortcut: keys("toggleSidebar"), run: actions.toggleSidebar },
      { id: "shortcuts", group: "Help", label: "Keyboard shortcuts", icon: <Keyboard size={16} aria-hidden />, shortcut: keys("shortcuts"), run: actions.shortcuts },
    );
    return items;
  }, [mac, prefs.theme, prefs.density, setPrefs, navigate, tabs, dispatchTabs, actions]);
}
