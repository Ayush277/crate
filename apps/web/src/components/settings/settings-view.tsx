"use client";

import { ActivityLog } from "./activity-log";
import { SettingsSearch } from "./settings-search";
import { QuickActions } from "./quick-actions";
import { Extras } from "./extras";
import { SearchAndAi } from "./search-ai";
import { CreatorCard } from "@/components/creator-card";
import { Button, cx, Dialog, FormatGlyph, IconChip, Segmented, useToast } from "@crate/ui";
import { AppWindowMac, CircleUserRound, Check, FileType2, Globe, HardDrive, Info, Keyboard, Monitor, Moon, Palette, Plug, SlidersHorizontal, Sparkles, Sun, X, type LucideIcon } from "lucide-react";
import { BASE, isHex, OWN_THEME, ownPreset, presetById, readableAccent, STYLE_PRESETS, THEME_PRESETS, type Corners, type Glass, type Look, type Tint } from "@/lib/themes";
import { resolveTheme } from "@/lib/prefs";
import { STYLE_FONT, styleById } from "@/lib/styles";
import { StylePicker } from "./style-picker";
import { APP_FONTS, CODE_FONTS, DOC_FONTS, type FontChoice, type TextSize } from "@/lib/fonts";
import { showWelcome } from "@/components/shell/welcome";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppPage } from "@/components/shell/page";
import { ShortcutTable } from "@/components/shell/app-shell";
import { useSync } from "@/components/sync/sync-context";
import { useShell } from "@/components/shell/shell-context";
import { capabilityLabels, CURRENT_PHASE, formatPlan, statusLabel, type Capability } from "@/lib/format-plan";
import { APP_VERSION } from "@/lib/version";
import { formatBytes } from "@crate/file-core";
import { licences } from "@/lib/licences";
import { COPYRIGHT, REPO_URL } from "@/lib/creator";
import { SITE_URL } from "@/lib/share";
import { settingsSections, type SettingsSectionId } from "@/lib/places";
import { LANGS, useT, type Lang } from "@/lib/i18n";
import { defaultPrefs, PREFS_KEY, type DensityPref, type ThemePref } from "@/lib/prefs";
import { shortcuts } from "@/lib/shortcuts";
import { TABS_KEY } from "@/lib/tabs";
import { useLibrary } from "@/components/library/library-context";
import { libraryUsage, placeWords, revealLibrary, useOnDesktop } from "@/lib/desktop/native";
import { useConnections } from "@/components/connections/connections-context";
import { connectedHref } from "@/lib/connections/connections";
import { AutoBackupControls, autoBackupHint, BackupStatus, DriveCopy, useBackup } from "@/components/backup/backup-context";
import { useAccount } from "@/components/account/account-context";
import { Avatar } from "@/components/account/avatar";
import { DefaultAppsSetting } from "@/components/desktop/default-apps";
import { MenuBarSettings } from "@/components/desktop/menu-bar-settings";
import { useHasDesk } from "@/lib/desktop/desk";

const SECTION_ICONS: Record<SettingsSectionId, LucideIcon> = {
  appearance: Palette,
  ai: Sparkles,
  extras: SlidersHorizontal,
  storage: HardDrive,
  shortcuts: Keyboard,
  mac: AppWindowMac,
  formats: FileType2,
  connections: Plug,
  account: CircleUserRound,
  about: Info,
};

export function SettingsView({ section }: { section: SettingsSectionId }) {
  const t = useT();
  const { navigate } = useShell();
  const menuBar = useHasDesk(); // Only in the Mac app, from the version that has it.
  const body: Record<SettingsSectionId, ReactNode> = {
    appearance: <Appearance />,
    ai: <SearchAndAi />,
    extras: <Extras />,
    storage: <Storage />,
    shortcuts: <Shortcuts />,
    mac: <MenuBar />,
    formats: <Formats />,
    connections: <Connections />,
    account: <Account />,
    about: <About />,
  };
  return (
    <AppPage title={t("Settings")}>
      <SettingsSearch section={section} mac={!!menuBar} />
      <QuickActions />
      <div className="grid gap-6 md:grid-cols-[196px_minmax(0,1fr)] md:gap-6">
        <nav aria-label="Settings sections" className="self-start rounded-xl bg-surface p-1.5 shadow-1 max-md:overflow-x-auto max-md:[scrollbar-width:none] md:sticky md:top-4">
          <ul className="flex gap-1 max-md:w-max md:flex-col">
            {settingsSections.filter((s) => s.id !== "mac" || menuBar || section === "mac").map((s) => {
              const href = `/app/settings/${s.id}/`;
              const active = s.id === section;
              const Icon = SECTION_ICONS[s.id];
              return (
                <li key={s.id}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(href);
                    }}
                    className={cx(
                      "group flex h-10 items-center gap-2.5 whitespace-nowrap rounded-lg px-2 text-sm outline-none transition-colors focus-visible:shadow-focus",
                      active ? "bg-surface font-medium text-ink shadow-1" : "text-ink-2 hover:bg-hover hover:text-ink",
                    )}
                  >
                    <IconChip active={active}>
                      <Icon size={14} />
                    </IconChip>
                    {t(s.label)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div key={section} className="crate-arrive min-w-0 rounded-xl bg-surface p-5 shadow-1 md:p-7">{body[section]}</div>
      </div>
    </AppPage>
  );
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  const t = useT();
  return (
    <div data-setting={label} className="flex flex-col gap-2 border-b border-line-subtle py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div>
        <div className="text-sm font-medium text-ink">{t(label)}</div>
        {hint ? <div className="mt-0.5 max-w-[52ch] text-xs text-ink-2">{typeof hint === "string" ? t(hint) : hint}</div> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();
  return (
    <section aria-label={t(title)} data-setting={title}>
      <h3 className="mb-5 text-lg font-semibold tracking-[-0.015em] text-ink">{t(title)}</h3>
      {children}
    </section>
  );
}

/** The style's own colours first, when there's a style on, then every theme. */
const coloursFor = (style: string, own: string) => [...STYLE_PRESETS.filter((p) => p.id === style), ...THEME_PRESETS, ownPreset(own)];

function ThemePresets() {
  const { prefs, setPrefs } = useShell();
  const t = useT();
  return (
    <div role="radiogroup" aria-label="Colour preset" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {coloursFor(prefs.style, prefs.look.own).map((p) => {
        const on = prefs.themePreset === p.id;
        const light = { ...BASE.light, ...p.light };
        const dark = { ...BASE.dark, ...p.dark };
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={on}
            title={t(p.description)}
            onClick={() => setPrefs({ themePreset: p.id })}
            className={cx("flex flex-col gap-1.5 rounded-md border p-2 text-left outline-none transition-shadow focus-visible:shadow-focus", on ? "border-accent shadow-1" : "border-line-subtle hover:border-line")}
          >
            <span aria-hidden className="flex h-8 overflow-hidden rounded-sm border border-line-subtle">
              <span className="flex flex-1 items-center gap-1 px-1.5" style={{ background: light["--bg-app"] }}>
                <span className="h-2 w-5 rounded-full" style={{ background: light["--text"] }} />
                <span className="size-2.5 rounded-full" style={{ background: light["--accent"] }} />
              </span>
              <span className="flex flex-1 items-center gap-1 px-1.5" style={{ background: dark["--bg-app"] }}>
                <span className="h-2 w-5 rounded-full" style={{ background: dark["--text"] }} />
                <span className="size-2.5 rounded-full" style={{ background: dark["--accent"] }} />
              </span>
            </span>
            <span className="flex items-center gap-1 text-xs font-medium text-ink">
              {on ? <Check size={12} aria-hidden className="text-accent" /> : null}
              {t(p.name)}
            </span>
          </button>
        );
      })}
      {prefs.themePreset === OWN_THEME || prefs.look.darkPreset === OWN_THEME ? (
        <label className="col-span-full flex items-center gap-2 text-sm text-ink-2">
          <input
            type="color"
            aria-label={t("Colour of your own theme")}
            value={prefs.look.own}
            onChange={(e) => setPrefs({ look: { ...prefs.look, own: e.target.value.toUpperCase() } })}
            className="size-8 cursor-pointer rounded-sm border border-line bg-surface p-0.5"
          />
          {t("Pick any colour. Your own theme is made from it.")}
        </label>
      ) : null}
    </div>
  );
}

/** A second theme for dark mode, corners, and for Crate's own look the glass and the colour behind it. */
function LookRows() {
  const { prefs, setPrefs } = useShell();
  const t = useT();
  const { look } = prefs;
  const set = (patch: Partial<Look>) => setPrefs({ look: { ...look, ...patch } });
  return (
    <>
      <Row label="In dark mode" hint="Use another theme when Crate is dark.">
        <select aria-label={t("In dark mode")} value={look.darkPreset} onChange={(e) => set({ darkPreset: e.target.value })} className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus">
          <option value="">{t("The same theme")}</option>
          {coloursFor(prefs.style, look.own).map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.name)}
            </option>
          ))}
        </select>
      </Row>
      {prefs.style === "glass" ? (
        <>
          <Row label="Glass" hint="How much shows through panels and menus.">
            <Segmented<Glass>
              label="Glass"
              value={look.glass}
              onValueChange={(glass) => set({ glass })}
              options={[
                { value: "clear", label: t("Clear") },
                { value: "frosted", label: t("Frosted") },
                { value: "solid", label: t("Solid") },
              ]}
            />
          </Row>
          <Row label="Background colour" hint="How much of the theme's colour is behind everything. Always one flat colour.">
            <Segmented<Tint>
              label="Background colour"
              value={look.tint}
              onValueChange={(tint) => set({ tint })}
              options={[
                { value: "none", label: t("None") },
                { value: "soft", label: t("Soft") },
                { value: "strong", label: t("Strong") },
              ]}
            />
          </Row>
        </>
      ) : null}
      <Row label="Corners" hint="The shape of buttons, cards and panels.">
        <Segmented<Corners>
          label="Corners"
          value={look.corners}
          onValueChange={(corners) => set({ corners })}
          options={[
            { value: "sharp", label: t("Sharp") },
            { value: "normal", label: t("Default") },
            { value: "round", label: t("Round") },
          ]}
        />
      </Row>
    </>
  );
}

/** Each typeface written in itself. */
function FontPicker() {
  const { prefs, setPrefs } = useShell();
  const t = useT();
  return (
    <div role="radiogroup" aria-label="Typeface" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {(prefs.style === "glass" ? APP_FONTS : [{ id: STYLE_FONT, name: t(styleById(prefs.style).name), note: t("The style's own"), css: styleById(prefs.style).font }, ...APP_FONTS]).map((f) => {
        const on = prefs.appFont === f.id;
        return (
          <button
            key={f.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setPrefs({ appFont: f.id })}
            className={cx("relative flex min-w-0 flex-col rounded-md border p-2.5 text-left outline-none transition-colors focus-visible:shadow-focus sm:w-[148px]", on ? "border-accent bg-selected" : "border-line-subtle hover:border-line-strong")}
          >
            <span aria-hidden style={{ fontFamily: f.css }} className="text-xl font-medium text-ink">
              Ag
            </span>
            <span style={{ fontFamily: f.css }} className="mt-1 truncate text-sm font-medium text-ink">
              {f.name}
            </span>
            <span className="truncate text-2xs text-ink-3">{f.note}</span>
            {on ? <Check size={14} aria-hidden className="absolute right-2 top-2 text-accent" /> : null}
          </button>
        );
      })}
    </div>
  );
}

function FontSelect({ label, fonts, value, sample, onChange }: { label: string; fonts: readonly FontChoice[]; value: string; sample: string; onChange: (id: string) => void }) {
  const now = fonts.find((f) => f.id === value) ?? fonts[0]!;
  return (
    <div className="flex flex-col gap-2 sm:w-[260px]">
      <select aria-label={label} value={now.id} onChange={(e) => onChange(e.target.value)} className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus">
        {fonts.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <p aria-hidden style={{ fontFamily: now.css }} className="rounded-sm bg-sunken px-2.5 py-2 text-md text-ink">
        {sample}
      </p>
    </div>
  );
}

const ACCENT_SUGGESTIONS = [
  "#2747D9", "#0B74C4", "#0891B2", "#0E7C86", "#0F8A6A", "#1F7A4D", "#4D7C0F", "#8F6400", "#B45309", "#C2410C",
  "#D1432F", "#B5172F", "#C0265B", "#C43379", "#93278F", "#7C3AED", "#6D4AE0", "#7A4A21", "#475569", "#111827",
];

function AccentPicker() {
  const { prefs, setPrefs } = useShell();
  const systemDark = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
  const dark = resolveTheme(prefs.theme, systemDark) === "dark";
  const mode = dark ? "dark" : "light";
  const preset = presetById((dark && prefs.look.darkPreset) || prefs.themePreset, prefs.look.own);
  const surface = preset[mode]["--bg-surface"] ?? BASE[mode]["--bg-surface"];
  const current = prefs.accent || (preset[mode]["--accent"] ?? BASE[mode]["--accent"]);
  const fixed = prefs.accent ? readableAccent(prefs.accent, surface, mode) : null;
  const saved = prefs.savedAccents;
  const swatch = (hex: string, removable = false) => (
    <span key={hex} className="relative">
      <button
        type="button"
        aria-label={`Use ${hex}`}
        aria-pressed={prefs.accent.toUpperCase() === hex.toUpperCase()}
        onClick={() => setPrefs({ accent: hex })}
        className={cx("block size-6 rounded-full border border-black/10 outline-none focus-visible:shadow-focus", prefs.accent.toUpperCase() === hex.toUpperCase() && "ring-2 ring-ink ring-offset-2 ring-offset-surface")}
        style={{ background: hex }}
      />
      {removable ? (
        <button type="button" aria-label={`Remove ${hex} from saved colours`} onClick={() => setPrefs({ savedAccents: saved.filter((s) => s !== hex) })} className="absolute -right-1.5 -top-1.5 grid size-3.5 place-items-center rounded-full bg-raised text-ink-3 shadow-1 hover:text-ink">
          <X size={9} aria-hidden />
        </button>
      ) : null}
    </span>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input
            type="color"
            aria-label="Pick an accent colour"
            value={isHex(current) ? current : "#2747D9"}
            onChange={(e) => setPrefs({ accent: e.target.value.toUpperCase() })}
            className="size-8 cursor-pointer rounded-sm border border-line bg-surface p-0.5"
          />
          <span className="font-mono text-xs">{prefs.accent || "Preset colour"}</span>
        </label>
        {prefs.accent ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setPrefs({ accent: "" })}>
              Use the preset&apos;s
            </Button>
            {!saved.includes(prefs.accent.toUpperCase()) ? (
              <Button size="sm" variant="ghost" disabled={saved.length >= 12} onClick={() => setPrefs({ savedAccents: [...saved, prefs.accent.toUpperCase()] })}>
                Save colour
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2" aria-label="Suggested colours" role="group">
        {ACCENT_SUGGESTIONS.map((h) => swatch(h))}
      </div>
      {saved.length ? (
        <div>
          <div className="mb-1 text-2xs font-medium text-ink-3">Saved colours</div>
          <div className="flex flex-wrap items-center gap-2.5">{saved.map((h) => swatch(h, true))}</div>
        </div>
      ) : null}
      {fixed?.adjusted ? (
        <p className="text-xs text-ink-3">
          Shown as <span className="font-mono">{fixed.accent}</span> in {mode} mode so it stays readable.
        </p>
      ) : null}
    </div>
  );
}

function Appearance() {
  const { prefs, setPrefs, prefsPersisted } = useShell();
  const t = useT();
  return (
    <Section title="Appearance">
      <Row label="Language" hint="Crate's menus, navigation and settings. Some longer messages are still in English, and your files are never translated.">
        <select
          aria-label={t("Language")}
          value={prefs.language}
          onChange={(e) => setPrefs({ language: e.target.value as Lang })}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus"
        >
          {LANGS.map((l) => (
            <option key={l.id} value={l.id} lang={l.id}>
              {l.id === "en" ? l.label : `${l.label} (${l.english})`}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Theme" hint="Match system follows your operating system as it changes.">
        <Segmented<ThemePref>
          label="Theme"
          value={prefs.theme}
          onValueChange={(theme) => setPrefs({ theme })}
          options={[
            { value: "light", label: t("Light"), icon: <Sun size={14} aria-hidden /> },
            { value: "dark", label: t("Dark"), icon: <Moon size={14} aria-hidden /> },
            { value: "system", label: t("System"), icon: <Monitor size={14} aria-hidden /> },
          ]}
        />
      </Row>
      <div data-setting="Style" className="flex flex-col gap-3 border-b border-line-subtle py-4">
        <div>
          <div className="text-sm font-medium text-ink">{t("Style")}</div>
          <div className="mt-0.5 max-w-[62ch] text-xs text-ink-2">{t("A whole new look: shapes, lines, buttons and type, not only colours. Your files never change, and Glass brings back the look you had.")}</div>
        </div>
        <StylePicker />
      </div>
      <Row label="Typeface" hint="The font for the whole app. All of them come with Crate, so nothing is fetched from another site.">
        <FontPicker />
      </Row>
      <Row label="Text size" hint="Menus, lists and notes. Your files keep the sizes saved in them.">
        <Segmented<TextSize>
          label="Text size"
          value={prefs.textSize}
          onValueChange={(textSize) => setPrefs({ textSize })}
          options={[
            { value: "small", label: t("Small") },
            { value: "default", label: t("Default") },
            { value: "large", label: t("Large") },
            { value: "larger", label: t("Larger") },
          ]}
        />
      </Row>
      <Row label="Documents and notes" hint="The font Crate documents and Markdown are shown in. Word files keep their own.">
        <FontSelect label="Font for documents and notes" fonts={DOC_FONTS} value={prefs.docFont} sample="The quick brown fox jumps over 13 lazy dogs." onChange={(docFont) => setPrefs({ docFont })} />
      </Row>
      <Row label="Code and plain text" hint="The font for code, data files and text set in Mono.">
        <FontSelect label="Font for code and plain text" fonts={CODE_FONTS} value={prefs.codeFont} sample="const total = 0O1lI + 42;" onChange={(codeFont) => setPrefs({ codeFont })} />
      </Row>
      <Row label="When Crate opens" hint="Go back to the file or page you left open, at the same place in it, or start on Home.">
        <Segmented<"last" | "home">
          label="When Crate opens"
          value={prefs.startAt}
          onValueChange={(startAt) => setPrefs({ startAt })}
          options={[
            { value: "last", label: t("Where I left off") },
            { value: "home", label: t("Home") },
          ]}
        />
      </Row>
      <Row label="Density" hint="Row height in lists, tables and menus.">
        <Segmented<DensityPref>
          label="Density"
          value={prefs.density}
          onValueChange={(density) => setPrefs({ density })}
          options={[
            { value: "compact", label: t("Compact") },
            { value: "default", label: t("Default") },
            { value: "comfortable", label: t("Comfortable") },
          ]}
        />
      </Row>
      <Row label="Colours" hint="A colour preset for the whole app, in light and dark. Every preset keeps text readable.">
        <ThemePresets />
      </Row>
      <LookRows />
      <Row label="Accent colour" hint="Buttons, links, selection and focus. Crate darkens or lightens it if needed so text on it stays readable.">
        <AccentPicker />
      </Row>
      <Row label="Blur previews" hint="Blurs the pictures of what's inside files, in lists and on Home, until you point at one. Useful on a shared screen or in public. File names and search results still show.">
        <Segmented<"on" | "off">
          label="Blur previews"
          value={prefs.blurPreviews ? "on" : "off"}
          onValueChange={(v) => setPrefs({ blurPreviews: v === "on" })}
          options={[
            { value: "on", label: t("On") },
            { value: "off", label: t("Off") },
          ]}
        />
      </Row>
      <Row label="Add files" hint="Whether Add files first shows what Crate opens and where files are kept, or goes straight to choosing files.">
        <Segmented<"sheet" | "direct">
          label="Add files"
          value={prefs.addDirect ? "direct" : "sheet"}
          onValueChange={(v) => setPrefs({ addDirect: v === "direct" })}
          options={[
            { value: "sheet", label: t("Show the guide") },
            { value: "direct", label: t("Straight to files") },
          ]}
        />
      </Row>
      <Row label="Welcome note" hint="A short note with tips on how to begin.">
        <Button size="sm" onClick={showWelcome}>
          Show it
        </Button>
      </Row>
      <Row label="Files open with" hint="Hide parts you don't need while working, so the file gets more of the screen.">
        <div className="flex flex-col gap-2">
          <Segmented<"shown" | "hidden">
            label="File bar (name, location and actions)"
            value={prefs.fileHeader ? "shown" : "hidden"}
            onValueChange={(v) => setPrefs({ fileHeader: v === "shown" })}
            options={[
              { value: "shown", label: t("File bar") },
              { value: "hidden", label: t("Name only") },
            ]}
          />
          <Segmented<"shown" | "hidden">
            label="Notes about files"
            value={prefs.fileTips ? "shown" : "hidden"}
            onValueChange={(v) => setPrefs({ fileTips: v === "shown" })}
            options={[
              { value: "shown", label: t("Show notes") },
              { value: "hidden", label: t("Warnings only") },
            ]}
          />
        </div>
      </Row>
      <Row label="On a phone, files open" hint="Full screen shows only the file, and one small button that brings the tools back.">
        <Segmented<"full" | "tools">
          label="On a phone, files open"
          value={prefs.phoneRead ? "full" : "tools"}
          onValueChange={(v) => setPrefs({ phoneRead: v === "full" })}
          options={[
            { value: "full", label: "Full screen" },
            { value: "tools", label: "With tools" },
          ]}
        />
      </Row>
      <div className="mt-4">
        <div className="mb-2 text-2xs font-medium text-ink-3">Preview</div>
        <ul className="overflow-hidden rounded-md shadow-0" aria-label="Density preview">
          {formatPlan.slice(0, 4).map((f) => (
            <li key={f.name} className="flex h-[var(--row-h)] items-center justify-between gap-3 border-b border-line-subtle px-3 text-sm last:border-b-0">
              <span className="truncate">{f.name}</span>
              <FormatGlyph family={f.family} ext={f.extensions[0]!} />
            </li>
          ))}
        </ul>
      </div>
      <Row label="Check spelling" hint="Underlines misspelt words in documents, Markdown notes, text files and sheet cells, using your browser's or Mac's own dictionary. Right-click a word for suggestions (Shift+right-click in documents). Code, data and formulas aren't checked.">
        <Segmented<"on" | "off">
          label="Check spelling"
          value={prefs.spellcheck ? "on" : "off"}
          onValueChange={(v) => setPrefs({ spellcheck: v === "on" })}
          options={[
            { value: "on", label: t("On") },
            { value: "off", label: t("Off") },
          ]}
        />
      </Row>
      {!prefsPersisted ? (
        <p role="alert" className="mt-4 text-xs text-warn">
          This browser is blocking storage, so these choices will reset when you reload.
        </p>
      ) : null}
    </Section>
  );
}

const bytes = formatBytes;

async function readStorage(): Promise<[{ usage: number; quota: number } | "unsupported", boolean | null]> {
  if (!navigator.storage?.estimate) return ["unsupported", null];
  const e = await navigator.storage.estimate();
  const p = navigator.storage.persisted ? await navigator.storage.persisted() : null;
  return [{ usage: e.usage ?? 0, quota: e.quota ?? 0 }, p];
}

function Storage() {
  const toast = useToast();
  const { setPrefs } = useShell();
  const desktop = useOnDesktop();
  const where = desktop ? "this Mac" : "this browser";
  const [est, setEst] = useState<{ usage: number; quota: number } | null | "unsupported">(null);
  const [disk, setDisk] = useState<{ bytes: number; path: string } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const lib = useLibrary();
  const backup = useBackup();
  const liveFiles = lib.snapshot.files.filter((f) => f.trashedAt === null);
  const trashedFiles = lib.snapshot.files.filter((f) => f.trashedAt !== null);
  const sum = (fs: typeof liveFiles) => fs.reduce((n, f) => n + f.size, 0);

  const refreshDisk = () => libraryUsage().then(setDisk, () => setDisk(null));
  useEffect(() => {
    let cancelled = false;
    if (desktop) {
      libraryUsage().then((d) => !cancelled && setDisk(d), () => {});
    } else {
      readStorage().then(([e, p]) => {
        if (cancelled) return;
        setEst(e);
        setPersisted(p);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [desktop]);

  const requestPersist = async () => {
    if (!navigator.storage?.persist) return;
    const ok = await navigator.storage.persist();
    setPersisted(ok);
    toast.show({
      message: ok ? "Storage is now persistent in this browser." : "The browser declined. It may still evict data when space runs low.",
      tone: ok ? "neutral" : "danger",
    });
  };

  const reset = () => {
    try {
      window.localStorage.removeItem(PREFS_KEY);
      window.localStorage.removeItem(TABS_KEY);
    } catch {
      /* ignore */
    }
    setPrefs(defaultPrefs);
    setConfirmReset(false);
    toast.show({ message: "Preferences and tabs were reset." });
  };

  const pct = est && est !== "unsupported" && est.quota ? Math.min(100, (est.usage / est.quota) * 100) : 0;

  return (
    <Section title="Storage">
      <p className="mb-4 max-w-[62ch] text-sm text-ink-2">
        {desktop
          ? "Crate keeps your library in a folder on this Mac. Nothing is uploaded and no account is needed."
          : "Crate keeps everything in this browser. Nothing is uploaded and no account is needed. If you sign in, this browser also keeps your sign-in (not your files) so you stay signed in. Clearing this site's data in your browser deletes what Crate has stored."}
      </p>
      <Row label="Your files" hint="Counted from Crate's own records.">
        <span className="font-mono text-xs text-ink-2" data-testid="library-usage">
          {liveFiles.length} {liveFiles.length === 1 ? "file" : "files"} · {bytes(sum(liveFiles))}
          {trashedFiles.length ? ` (+ ${bytes(sum(trashedFiles))} in Trash)` : ""}
        </span>
      </Row>
      <Row label="Copy in Google Drive" hint="Crate is free and has no storage of its own. With sync on, your files are always in your own Google Drive too, and nothing is downloaded to this device by itself.">
        <DriveCopy />
      </Row>
      <Row label="Full backup" hint="Only when you ask. Save it anywhere, such as the desktop. One ZIP with every file in its folders, plus stars, PDF marks, the Planner and your look-and-feel settings. Any computer can open it. Earlier versions, saved signatures and AI keys aren't in it.">
        <span className="flex flex-wrap items-center justify-end gap-2">
          <BackupStatus />
          <Button size="sm" variant="primary" disabled={!!backup.busy || !lib.snapshot.files.length} onClick={() => void backup.backUp()}>
            {desktop ? "Save a backup" : "Download a backup"}
          </Button>
        </span>
      </Row>
      <Row label="Copies in a folder" hint={autoBackupHint(backup.automatic.kind)}>
        <AutoBackupControls />
      </Row>
      <Row label="Restore from a backup" hint="Adds back what's missing. Files already here are never overwritten or deleted.">
        <Button size="sm" disabled={!!backup.busy} onClick={backup.pickRestore}>
          Choose a backup…
        </Button>
      </Row>
      <Row label="Duplicate files" hint="Finds files you have more than once, by what's in them, and moves the spare copies to Trash.">
        <Link href="/app/tools/?t=duplicates" className="inline-flex h-7 items-center rounded-md border border-line px-3 text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
          Find duplicates
        </Link>
      </Row>
      {desktop ? (
        <>
          <Row label="Where files are kept" hint="Records in a SQLite database; each file's contents as a file beside it.">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono text-xs text-ink-2" title={disk?.path}>
                {disk ? disk.path : "Checking…"}
              </span>
              <Button size="sm" variant="secondary" onClick={() => void revealLibrary().catch((e: unknown) => toast.show({ message: e instanceof Error ? e.message : "Couldn't open Finder.", tone: "danger" }))}>
                Show in Finder
              </Button>
            </span>
          </Row>
          <Row label="Used by the library" hint="The database and file contents, including Trash.">
            <span className="font-mono text-xs text-ink-2">{disk ? bytes(disk.bytes) : "Checking…"}</span>
          </Row>
        </>
      ) : (
        <>
      <Row label="Where bytes are kept" hint="Origin Private File System when the browser allows page writes; otherwise IndexedDB.">
        <span className="text-sm text-ink-2">
          {lib.storageKind === "opfs" ? "Browser file storage (OPFS)" : lib.storageKind === "idb" ? "Browser database (IndexedDB)" : lib.status.state === "error" ? "Unavailable" : "Checking…"}
        </span>
      </Row>
      <Row label="Used by Crate in this browser" hint="As reported by the browser; includes caches.">
        {est === null ? (
          <span className="text-sm text-ink-3">Checking…</span>
        ) : est === "unsupported" ? (
          <span className="text-sm text-ink-3">This browser does not report storage use.</span>
        ) : (
          <div className="w-56">
            <div className="flex justify-between font-mono text-xs text-ink-2" data-testid="storage-usage">
              <span>{bytes(est.usage)}</span>
              <span>of {bytes(est.quota)}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
              <div className="h-full bg-ink-2" style={{ width: `${Math.max(pct, 0.5)}%` }} />
            </div>
          </div>
        )}
      </Row>
      <Row
        label="Persistent storage"
        hint="Asks the browser not to evict Crate's data when disk space runs low. Some browsers decide automatically."
      >
        {persisted === null ? (
          <span className="text-sm text-ink-3">Not reported</span>
        ) : persisted ? (
          <span className="text-sm font-medium text-ok">On</span>
        ) : (
          <Button size="sm" onClick={requestPersist}>
            Request persistence
          </Button>
        )}
      </Row>
        </>
      )}
      <Row label="Erase all files" hint={`Permanently removes every file and folder Crate has stored on ${where}, including Trash.`}>
        <Button size="sm" variant="secondary" className="text-danger" disabled={lib.snapshot.files.length + lib.snapshot.folders.length === 0} onClick={() => setConfirmErase(true)}>
          Erase…
        </Button>
      </Row>
      <Dialog
        open={confirmErase}
        onOpenChange={setConfirmErase}
        title="Erase all files?"
        description={`${lib.snapshot.files.length} ${lib.snapshot.files.length === 1 ? "file" : "files"} and ${lib.snapshot.folders.length} ${lib.snapshot.folders.length === 1 ? "folder" : "folders"} will be removed from ${where} for good. Download anything you want to keep first. This can't be undone.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmErase(false)} autoFocus>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await lib.eraseAll();
                setConfirmErase(false);
                toast.show({ message: `All files were erased from ${where}.` });
                if (desktop) void refreshDisk();
                else setEst(await readStorage().then(([e]) => e));
              }}
            >
              Erase everything
            </Button>
          </>
        }
      />
      <Row label="Reset preferences" hint="Restores theme, density, sidebar and open tabs to their defaults.">
        <Button size="sm" variant="secondary" onClick={() => setConfirmReset(true)}>
          Reset…
        </Button>
      </Row>
      <Dialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset preferences?"
        description="Theme, density, sidebar and open tabs go back to their defaults. This cannot be undone."
        footer={
          <>
            <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
            <Button variant="danger" onClick={reset}>
              Reset preferences
            </Button>
          </>
        }
      />
      <ActivityLog />
    </Section>
  );
}

function MenuBar() {
  return (
    <Section title="Menu bar and shortcuts">
      <MenuBarSettings />
    </Section>
  );
}

function Shortcuts() {
  const { mac } = useShell();
  return (
    <Section title="Shortcuts">
      <p className="mb-4 max-w-[62ch] text-sm text-ink-2">
        In the browser, ⌘T, ⌘W and ⌘, belong to the browser, so tab shortcuts use {mac ? "⌥" : "Alt"}. Two-key shortcuts: press G,
        then the letter.
      </p>
      <ShortcutTable groups={[...new Set(shortcuts.map((s) => s.group))]} mac={mac} />
    </Section>
  );
}

export function FormatTable() {
  const caps: Capability[] = ["view", "edit", "import", "export"];
  return (
    <div className="overflow-x-auto rounded-md shadow-0">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-2xs font-medium text-ink-3">
            <th className="px-3 py-2 font-medium">Format</th>
            {caps.map((c) => (
              <th key={c} className="px-3 py-2 font-medium">
                {capabilityLabels[c]}
              </th>
            ))}
            <th className="px-3 py-2 font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          {formatPlan.map((f) => (
            <tr key={f.name} className="border-b border-line-subtle align-top last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                <div className="font-medium text-ink">{f.name}</div>
                <div className="mt-1 flex flex-wrap gap-2">
                  {f.extensions.map((e) => (
                    <FormatGlyph key={e} family={f.family} ext={e} />
                  ))}
                </div>
              </th>
              {caps.map((c) => {
                const s = f.capabilities[c];
                return (
                  <td key={c} className={cx("whitespace-nowrap px-3 py-2 text-xs", s === "unsupported" ? "text-ink-3" : "text-ink-2")}>
                    {statusLabel(s, CURRENT_PHASE)}
                  </td>
                );
              })}
              <td className="px-3 py-2 text-xs text-ink-2">{f.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Formats() {
  const desktop = useOnDesktop();
  return (
    <Section title="Formats">
      <DefaultAppsSetting />
      <p className="mb-4 max-w-[62ch] text-sm text-ink-2">
        You can add any file: it is stored {desktop ? "on this Mac" : "in this browser"} and can be downloaded again. This is what Crate can do with each kind.
      </p>
      <FormatTable />
    </Section>
  );
}

export function LicenceTable() {
  return (
    <div className="overflow-x-auto rounded-md shadow-0">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-2xs text-ink-3">
            <th className="px-3 py-2 font-medium">Package</th>
            <th className="px-3 py-2 font-medium">Licence</th>
            <th className="px-3 py-2 font-medium max-sm:hidden">Used for</th>
          </tr>
        </thead>
        <tbody>
          {licences.map((l) => (
            <tr key={l.name} className="border-b border-line-subtle last:border-b-0">
              <td className="px-3 py-2">
                <a href={l.url} className="font-mono text-xs text-accent underline-offset-2 hover:underline" target="_blank" rel="noreferrer noopener">
                  {l.name}
                </a>
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-2">{l.licence}</td>
              <td className="px-3 py-2 text-xs text-ink-2 max-sm:hidden">{l.use}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function About() {
  const where = placeWords(useOnDesktop());
  return (
    <Section title="About & licences">
      <Row label="Crate website" hint="What Crate does, the guide, downloads and news. Opens in a new tab.">
        <a href={`${SITE_URL}/?site`} target="_blank" rel="noopener" className="inline-flex h-8 items-center gap-2 rounded-md border border-line px-3 text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
          <Globe size={14} aria-hidden />
          Go to website
        </a>
      </Row>
      <dl className="mb-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-ink-3">Version</dt>
        <dd>{APP_VERSION}</dd>
        <dt className="text-ink-3">Data</dt>
        <dd>Stored only in {where.place}</dd>
        <dt className="text-ink-3">Copyright</dt>
        <dd>
          {COPYRIGHT}{" "}
          <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
            Licence
          </a>
        </dd>
      </dl>
      <div className="mb-6">
        <CreatorCard />
      </div>
      <h4 className="mb-2 text-2xs font-medium text-ink-3">Open-source software in this app</h4>
      <LicenceTable />
    </Section>
  );
}

function Connections() {
  const { backend, connections, connect, disconnect } = useConnections();
  const { navigate } = useShell();
  const unsupported = backend?.unsupported ?? null;
  return (
    <Section title="Connections">
      <Row
        label="Connected folders"
        hint="A folder elsewhere on this computer that Crate can browse and copy from, read-only. Google Drive, Dropbox, OneDrive and iCloud Drive folders synced by their own apps work this way, and so do external drives."
      >
        <Button
          size="sm"
          disabled={!!unsupported}
          onClick={async () => {
            const c = await connect();
            if (c) navigate(connectedHref(c.id));
          }}
        >
          Connect a folder…
        </Button>
      </Row>
      {unsupported ? <p className="mb-4 rounded-sm border border-line bg-sunken px-3 py-2 text-xs text-ink-2">{unsupported}</p> : null}
      {connections.map((c) => (
        <Row key={c.id} label={c.name} hint={`${c.source} · read-only · connected ${new Date(c.addedAt).toLocaleDateString()}`}>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => navigate(connectedHref(c.id))}>
              Open
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void disconnect(c.id)}>
              Disconnect
            </Button>
          </div>
        </Row>
      ))}
      <Row
        label="Signing in to Google Drive, Dropbox or OneDrive"
        hint="Not available. Connecting directly needs Crate to be registered with each provider and, for Google Drive, a paid security review. Use the folder their desktop app syncs instead."
      >
        <span className="text-xs text-ink-3">Not available</span>
      </Row>
    </Section>
  );
}

function Account() {
  const t = useT();
  return (
    <Section title="Account & sync">
      <AccountRow />
      <SyncRow />
      <Row
        label="Working together"
        hint="Share an edit or view-only link to a document, Markdown or text file. Changes are encrypted on each device and passed on by a relay your team runs. Choose it in Team."
      >
        <Link href="/app/team/" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
          {t("Open Team")}
        </Link>
      </Row>
      <Row label="What's stored where" hint={<StoredWhere />}>
        <span />
      </Row>
    </Section>
  );
}

/** Sign-in exists only in builds with an account service (decision 0072); files never need it. */
function AccountRow() {
  const t = useT();
  const { status, profile } = useAccount();
  const { navigate } = useShell();
  if (status === "off")
    return (
      <Row
        label="Account"
        hint="Accounts aren't set up on this copy of Crate. Everything works without one: your library, editing, annotations, conversion and exports all stay on this device."
      >
        <span className="text-xs text-ink-3">Not available</span>
      </Row>
    );
  return (
    <Row
      label="Account"
      hint={
        profile
          ? `Signed in as ${profile.display_name || "you"}. Your profile is shown beside your feedback and your cursor in live files. Your files still stay on this device.`
          : "Optional. Sign in or create an account with Google for a profile and to give feedback. Your files stay on this device either way."
      }
    >
      {profile ? (
        <button type="button" onClick={() => navigate("/app/account/")} className="inline-flex items-center gap-2 rounded-md border border-line px-2 py-1 text-sm outline-none hover:bg-hover focus-visible:shadow-focus">
          <Avatar name={profile.display_name} url={profile.avatar_url} size={22} />
          {t("Profile")}
        </button>
      ) : (
        <Button size="sm" variant="primary" disabled={status === "loading"} onClick={() => navigate("/app/account/")}>
          {t("Sign in")}
        </Button>
      )}
    </Row>
  );
}

/** Sync as it stands on this device; turning it on and off happens on the profile page. */
function SyncRow() {
  const sync = useSync();
  if (!sync.driveSetUp) {
    return (
      <Row label="Sync and cloud backup" hint={sync.oldApp ? "Your copy of the Mac app is older than sync. The newest Crate for Mac has it." : "Keep the same files on every computer and phone, through your own Google Drive."}>
        <span className="text-xs text-ink-3">{sync.oldApp ? "Needs a newer app" : "Not available here"}</span>
      </Row>
    );
  }
  return (
    <Row label="Sync and cloud backup" hint="Keep the same files on every computer and phone, through a Crate folder in your own Google Drive. Off until you turn it on.">
      <Link href="/app/account/" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
        {sync.driveOn ? "On, see details" : "Set up"}
      </Link>
    </Row>
  );
}

function StoredWhere() {
  const desktop = useOnDesktop();
  const place = placeWords(desktop);
  return (
    <>
      Files, folders, annotations and unsaved changes are kept in {place.storage}. Settings, chats and any AI key you add are kept in this {desktop ? "app" : "browser"}&apos;s local storage. Crate never sends your files, their names or contents anywhere by itself. They leave only when you choose: Google Drive sync copies them to your own Drive, asking AI sends your question and the text of the files it&apos;s about to the AI you chose (Settings → Search & AI), a share link carries the file to whoever you give it to, and a file you make live sends its changes, encrypted on this device, to the relay you chose. The keys for live files are kept in local storage. The text Crate reads from files for search is kept in this {desktop ? "app" : "browser"} too.
      {desktop ? null : " The website counts page visits with Vercel Web Analytics: no cookies, and only the page's path (such as /app/library/), never a file's details."}
    </>
  );
}
