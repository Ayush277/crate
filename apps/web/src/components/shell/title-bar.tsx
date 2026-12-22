"use client";

import { UpdateButton } from "@/components/desktop/update-prompt";
import { Button, IconButton, Kbd, Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuTrigger, Tooltip } from "@crate/ui";
import { ArrowLeft, ArrowRight, Menu as MenuIcon, Monitor, Moon, PanelLeft, Search, Sun, WifiOff } from "lucide-react";
import { useHrefTitle } from "@/components/library/use-href-title";
import type { ThemePref } from "@/lib/prefs";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { useT } from "@/lib/i18n";
import { useOnline } from "@/lib/use-online";
import { WhatsNewBell } from "./whats-new";
import { AccountButton } from "@/components/account/account-button";

const themeIcon = { light: Sun, dark: Moon, system: Monitor } as const;

/** Shown only while there's no connection, so people know their work is still safe. */
function Offline() {
  const t = useT();
  if (useOnline()) return null;
  const words = t("No internet. Your files are on this device, so you can keep working.");
  return (
    <Tooltip content={words}>
      <span role="status" tabIndex={0} aria-label={words} className="flex h-7 shrink-0 items-center gap-1.5 rounded-sm bg-sunken px-2 text-xs font-medium text-ink-2 outline-none focus-visible:shadow-focus">
        <WifiOff size={13} aria-hidden />
        <span className="max-sm:hidden">{t("Offline")}</span>
      </span>
    </Tooltip>
  );
}

export function TitleBar() {
  const t = useT();
  const { href, mac, prefs, setPrefs, setOverlay } = useShell();
  const titleFor = useHrefTitle();
  const paletteKeys = shortcutKeys(getShortcut("palette"), mac);
  const ThemeIcon = themeIcon[prefs.theme];

  return (
    <header className="flex h-[var(--titlebar-h)] items-center gap-1 border-b border-line-subtle px-2 md:px-3">
      <IconButton label={t("Open navigation")} className="md:hidden" onClick={() => setOverlay("drawer")}>
        <MenuIcon size={16} aria-hidden />
      </IconButton>
      <Tooltip content={t("Toggle sidebar")} shortcut={shortcutKeys(getShortcut("toggleSidebar"), mac)}>
        <IconButton
          label={t("Toggle sidebar")}
          className="max-lg:hidden"
          aria-pressed={!prefs.sidebarCollapsed}
          onClick={() => setPrefs({ sidebarCollapsed: !prefs.sidebarCollapsed })}
        >
          <PanelLeft size={16} aria-hidden />
        </IconButton>
      </Tooltip>
      <div className="flex items-center max-sm:hidden">
        <Tooltip content={t("Back")}>
          <IconButton label={t("Back")} onClick={() => window.history.back()}>
            <ArrowLeft size={16} aria-hidden />
          </IconButton>
        </Tooltip>
        <Tooltip content={t("Forward")}>
          <IconButton label={t("Forward")} onClick={() => window.history.forward()}>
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
          <span className="flex-1 text-left max-sm:sr-only">{t("Search files and commands")}</span>
          <Kbd keys={paletteKeys} className="max-sm:hidden" />
        </button>
      </div>

      <Offline />
      <WhatsNewBell />
      <Menu>
        <Tooltip content={t("Theme")}>
          <MenuTrigger asChild>
            <Button variant="ghost" size="sm" className="w-7 px-0" aria-label={`Theme: ${prefs.theme}`}>
              <ThemeIcon size={16} aria-hidden />
            </Button>
          </MenuTrigger>
        </Tooltip>
        <MenuContent align="end">
          <MenuLabel>{t("Theme")}</MenuLabel>
          <MenuRadioGroup<ThemePref>
            value={prefs.theme}
            onValueChange={(theme) => setPrefs({ theme })}
            options={[
              { value: "light", label: t("Light") },
              { value: "dark", label: t("Dark") },
              { value: "system", label: t("Match system") },
            ]}
          />
        </MenuContent>
      </Menu>
      <UpdateButton />
      <AccountButton />
    </header>
  );
}
