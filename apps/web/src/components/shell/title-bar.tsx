"use client";

import { UpdateButton } from "@/components/desktop/update-prompt";
import { Button, cx, IconButton, Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuSeparator, MenuTrigger, Tooltip, NameText } from "@crate/ui";
import { ArrowLeft, ArrowRight, Menu as MenuIcon, Monitor, Moon, PanelLeft, Search, Sun, WifiOff } from "lucide-react";
import { useHrefTitle } from "@/components/library/use-href-title";
import type { ThemePref } from "@/lib/prefs";
import { putOn, STYLES, type StyleId } from "@/lib/styles";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { TabStrip } from "./tab-strip";
import { useT } from "@/lib/i18n";
import { useOnline } from "@/lib/use-online";
import { NightfallSwitch } from "./nightfall-switch";
import { NotificationBell } from "./notifications";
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

/**
 * One bar of glass above the page: the sidebar button and history, the open tabs, then the bell, night sky, theme
 * and account. On a phone the tabs drop to a second row, and only when there's more than one.
 */
export function TitleBar() {
  const t = useT();
  const { href, mac, prefs, setPrefs, setOverlay, tabs } = useShell();
  const titleFor = useHrefTitle();
  const ThemeIcon = themeIcon[prefs.theme];

  return (
    <header data-ui="bar" className="relative z-[var(--z-overlay)] flex shrink-0 flex-wrap items-center gap-x-1 rounded-xl bg-surface px-1.5 shadow-1 max-md:mx-2 md:h-[var(--titlebar-h)] md:flex-nowrap md:px-2">
      <IconButton label={t("Open navigation")} className="md:hidden" onClick={() => setOverlay("drawer")}>
        <MenuIcon size={18} aria-hidden />
      </IconButton>
      <div className="flex shrink-0 items-center max-md:hidden">
        <Tooltip content={t("Toggle sidebar")} shortcut={shortcutKeys(getShortcut("toggleSidebar"), mac)}>
          <IconButton
            label={t("Toggle sidebar")}
            className="max-lg:hidden"
            aria-pressed={!prefs.sidebarCollapsed}
            onClick={() => setPrefs({ sidebarCollapsed: !prefs.sidebarCollapsed })}
          >
            <PanelLeft size={16} aria-hidden className="crate-duo" />
          </IconButton>
        </Tooltip>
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
      {/* On wider screens the tab already says it, so it's only spoken there. */}
      <h1 className="flex h-12 min-w-0 flex-1 items-center text-md font-semibold tracking-[-0.01em] text-ink md:sr-only">
        <NameText name={titleFor(href)} />
      </h1>
      <TabStrip className={cx("max-md:order-last max-md:basis-full max-md:pb-1.5 md:ml-1 md:flex-1", tabs.tabs.length < 2 && "max-md:hidden")} />

      <div className="flex shrink-0 items-center gap-0.5 md:ml-1 md:border-l md:border-line-subtle md:pl-2">
        <Offline />
        <IconButton label={t("Search files and commands")} className="md:hidden" onClick={() => setOverlay("palette")}>
          <Search size={17} aria-hidden />
        </IconButton>
        <NotificationBell />
        <NightfallSwitch />
        <Menu>
          <Tooltip content={t("Theme")}>
            <MenuTrigger asChild>
              <Button variant="ghost" size="sm" className="w-7 px-0" aria-label={`Theme: ${prefs.theme}`}>
                <ThemeIcon size={16} aria-hidden className="crate-duo" />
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
            <MenuSeparator />
            <MenuLabel>{t("Style")}</MenuLabel>
            <MenuRadioGroup<StyleId> value={prefs.style} onValueChange={(id) => setPrefs((now) => putOn(id, now))} options={STYLES.map((s) => ({ value: s.id, label: t(s.name) }))} />
          </MenuContent>
        </Menu>
        <UpdateButton />
        <AccountButton />
      </div>
    </header>
  );
}
