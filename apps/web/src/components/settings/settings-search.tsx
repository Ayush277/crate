"use client";

import { cx } from "@crate/ui";
import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { settingsSections, type SettingsSectionId } from "@/lib/places";
import { findSettings, SETTINGS, takeWanted, wantSetting, type SettingEntry } from "@/lib/settings-index";

/** Brings a setting into view and marks it for a moment. False when it isn't on the page. */
function show(label: string): boolean {
  const el = document.querySelector<HTMLElement>(`[data-setting="${CSS.escape(label)}"]`);
  if (!el) return false;
  el.scrollIntoView({ block: "center" });
  el.dataset.found = "";
  setTimeout(() => delete el.dataset.found, 1800);
  return true;
}

/** Type "font" or "backup" and go straight to that setting. */
export function SettingsSearch({ section, mac }: { section: SettingsSectionId; /** The Mac app's own settings are here too. */ mac: boolean }) {
  const t = useT();
  const { navigate } = useShell();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = useMemo(() => findSettings(query, t, mac ? SETTINGS : SETTINGS.filter((s) => s.section !== "mac")).slice(0, 7), [query, t, mac]);
  const now = Math.min(at, Math.max(0, found.length - 1));

  // Arrived from a result in another section: its settings may still be loading.
  useEffect(() => {
    const label = takeWanted();
    if (!label) return;
    let tries = 0;
    let timer = 0;
    const look = () => {
      if (!show(label) && tries++ < 12) timer = window.setTimeout(look, 80);
    };
    timer = window.setTimeout(look, 60);
    return () => window.clearTimeout(timer);
  }, [section]);

  const go = (s: SettingEntry) => {
    setQuery("");
    if (s.section === section) {
      show(s.label);
      return;
    }
    wantSetting(s.label);
    navigate(`/app/settings/${s.section}/`);
  };

  return (
    <div className="relative mb-4">
      <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input
        type="search"
        role="combobox"
        aria-label={t("Search settings")}
        aria-expanded={query.trim() !== ""}
        aria-controls="settings-found"
        aria-activedescendant={found.length ? `setting-${now}` : undefined}
        placeholder={t("Search settings, like font or backup")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (found.length) setAt((now + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length);
          } else if (e.key === "Enter" && found[now]) {
            e.preventDefault();
            go(found[now]);
          } else if (e.key === "Escape" && query) {
            e.preventDefault();
            setQuery("");
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) setQuery("");
        }}
        className="h-10 w-full rounded-lg bg-surface pl-9 pr-3 text-sm text-ink shadow-1 outline-none placeholder:text-ink-3 focus-visible:shadow-focus"
      />
      {query.trim() ? (
        <ul id="settings-found" role="listbox" aria-label={t("Settings found")} className="crate-float absolute inset-x-0 top-full z-[var(--z-dropdown)] mt-1.5 rounded-lg p-1.5 shadow-3">
          {found.map((s, i) => (
            <li
              key={`${s.section}:${s.label}`}
              id={`setting-${i}`}
              role="option"
              aria-selected={i === now}
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => setAt(i)}
              onClick={() => go(s)}
              className={cx("flex h-9 cursor-default items-center justify-between gap-3 rounded-sm px-2.5 text-sm", i === now ? "bg-hover text-ink" : "text-ink-2")}
            >
              <span className="truncate">{t(s.label)}</span>
              <span className="shrink-0 text-xs text-ink-3">{t(settingsSections.find((x) => x.id === s.section)!.label)}</span>
            </li>
          ))}
          {found.length ? null : (
            <li role="presentation" className="px-2.5 py-2 text-sm text-ink-3">
              {t("No setting with that name")}
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
