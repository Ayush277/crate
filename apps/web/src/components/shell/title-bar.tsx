"use client";

import { Button, IconButton, Kbd, Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuTrigger, Tooltip } from "@crate/ui";
import { ArrowLeft, ArrowRight, Menu as MenuIcon, Monitor, Moon, PanelLeft, Search, Sun } from "lucide-react";
import { useHrefTitle } from "@/components/library/use-href-title";
import type { ThemePref } from "@/lib/prefs";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";

const themeIcon = { light: Sun, dark: Moon, system: Monitor } as const;

export function TitleBar() {
  const { href, mac, prefs, setPrefs, setOverlay } = useShell();
  const titleFor = useHrefTitle();
  const paletteKeys = shortcutKeys(getShortcut("palette"), mac);
  const ThemeIcon = themeIcon[prefs.theme];

  return (
    <header className="flex h-[var(--titlebar-h)] items-center gap-1 border-b border-line-subtle px-2 md:px-3">
      <IconButton label="Open navigation" className="md:hidden" onClick={() => setOverlay("drawer")}>
        <MenuIcon size={16} aria-hidden />
      </IconButton>
      <Tooltip content="Toggle sidebar" shortcut={shortcutKeys(getShortcut("toggleSidebar"), mac)}>
        <IconButton
          label="Toggle sidebar"
          className="max-lg:hidden"
          aria-pressed={!prefs.sidebarCollapsed}
          onClick={() => setPrefs({ sidebarCollapsed: !prefs.sidebarCollapsed })}
        >
          <PanelLeft size={16} aria-hidden />
        </IconButton>
      </Tooltip>
      <div className="flex items-center max-sm:hidden">
        <Tooltip content="Back">
          <IconButton label="Back" onClick={() => window.history.back()}>
            <ArrowLeft size={16} aria-hidden />
          </IconButton>
        </Tooltip>
        <Tooltip content="Forward">
          <IconButton label="Forward" onClick={() => window.history.forward()}>
            <ArrowRight size={16} aria-hidden />
          </IconButton>
        </Tooltip>
      </div>
      <h1 className="ml-1 truncate text-sm font-medium text-ink">{titleFor(href)}</h1>

      <div className="flex flex-1 justify-center px-2">
        <button
          type="button"
          onClick={() => setOverlay("palette")}
          className="flex h-8 w-full max-w-[420px] items-center gap-2 rounded-sm border border-line bg-sunken px-2.5 text-sm text-ink-3 outline-none transition-colors duration-[var(--motion-fast)] hover:border-line-strong hover:text-ink-2 focus-visible:shadow-focus max-sm:w-8 max-sm:justify-center max-sm:px-0"
        >
          <Search size={15} aria-hidden />
          <span className="flex-1 text-left max-sm:sr-only">Search files and commands</span>
          <Kbd keys={paletteKeys} className="max-sm:hidden" />
        </button>
      </div>

      <Menu>
        <Tooltip content="Theme">
          <MenuTrigger asChild>
            <Button variant="ghost" size="sm" className="w-7 px-0" aria-label={`Theme: ${prefs.theme}`}>
              <ThemeIcon size={16} aria-hidden />
            </Button>
          </MenuTrigger>
        </Tooltip>
        <MenuContent align="end">
          <MenuLabel>Theme</MenuLabel>
          <MenuRadioGroup<ThemePref>
            value={prefs.theme}
            onValueChange={(theme) => setPrefs({ theme })}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "system", label: "Match system" },
            ]}
          />
        </MenuContent>
      </Menu>
    </header>
  );
}
