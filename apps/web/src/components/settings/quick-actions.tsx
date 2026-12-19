"use client";

import { cx, useToast } from "@crate/ui";
import { AppWindowMac, ArrowDownToLine, DatabaseBackup, Eye, EyeOff, Keyboard, Moon, RefreshCw, Rows3, Search, SpellCheck, Sun } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { useBackup } from "@/components/backup/backup-context";
import { CrateScene } from "@/components/crate-scene";
import { useShell } from "@/components/shell/shell-context";
import { checkForUpdate, showUpdate } from "@/lib/desktop/updates";
import { useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";
import { resolveTheme, type DensityPref } from "@/lib/prefs";

const DENSITY: DensityPref[] = ["compact", "default", "comfortable"];
const DENSITY_LABEL: Record<DensityPref, string> = { compact: "Compact", default: "Default", comfortable: "Comfortable" };

const darkQuery = "(prefers-color-scheme: dark)";
const onDark = (cb: () => void) => {
  const mq = window.matchMedia(darkQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** The things people come to Settings for, one click each, above every section. */
export function QuickActions() {
  const t = useT();
  const toast = useToast();
  const desktop = useOnDesktop();
  const backup = useBackup();
  const { prefs, setPrefs, setOverlay, navigate } = useShell();
  const systemDark = useSyncExternalStore(onDark, () => window.matchMedia(darkQuery).matches, () => false);
  const dark = resolveTheme(prefs.theme, systemDark) === "dark";

  const look = async () => {
    try {
      if (await checkForUpdate(true)) showUpdate(true);
      else toast.show({ message: "Crate is up to date." });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't check for updates.", tone: "danger" });
    }
  };

  return (
    <section aria-label={t("Quick actions")} className="relative mb-6 overflow-hidden rounded-[20px] border border-line-subtle bg-raised p-4 shadow-1 md:p-5">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(90%_130%_at_0%_0%,color-mix(in_oklab,var(--accent)_16%,transparent),transparent_60%)]" />
      <div className="relative flex items-center gap-6">
        <span className="px-5 max-md:hidden">
          <CrateScene size={68} />
        </span>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          <Quick icon={dark ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />} label={t("Theme")} value={dark ? t("Dark") : t("Light")} onClick={() => setPrefs({ theme: dark ? "light" : "dark" })} />
          <Quick icon={<Rows3 size={17} aria-hidden />} label={t("Density")} value={t(DENSITY_LABEL[prefs.density])} onClick={() => setPrefs({ density: DENSITY[(DENSITY.indexOf(prefs.density) + 1) % DENSITY.length]! })} />
          <Quick icon={<SpellCheck size={17} aria-hidden />} label={t("Check spelling")} value={prefs.spellcheck ? t("On") : t("Off")} pressed={prefs.spellcheck} onClick={() => setPrefs({ spellcheck: !prefs.spellcheck })} />
          <Quick icon={<DatabaseBackup size={17} aria-hidden />} label={t("Full backup")} value={backup.last ? t("Back up again") : t("Back up now")} onClick={() => void backup.backUp()} />
          <Quick icon={prefs.blurPreviews ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />} label={t("Blur previews")} value={prefs.blurPreviews ? t("On") : t("Off")} pressed={prefs.blurPreviews} onClick={() => setPrefs({ blurPreviews: !prefs.blurPreviews })} />
          <Quick icon={<Keyboard size={17} aria-hidden />} label={t("Shortcuts")} value={t("See them all")} onClick={() => setOverlay("shortcuts")} />
          {desktop ? (
            <>
              <Quick icon={<AppWindowMac size={17} aria-hidden />} label={t("Open files with Crate")} value={t("Choose formats")} onClick={() => navigate("/app/settings/formats/")} />
              <Quick icon={<RefreshCw size={17} aria-hidden />} label={t("Updates")} value={t("Check now")} onClick={() => void look()} />
            </>
          ) : (
            <>
              <Quick icon={<Search size={17} aria-hidden />} label={t("Find anything")} value={t("Files and commands")} onClick={() => setOverlay("palette")} />
              <Quick icon={<ArrowDownToLine size={17} aria-hidden />} label={t("Crate for Mac")} value={t("Download")} href="/download/" />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Quick({ icon, label, value, onClick, href, pressed }: { icon: ReactNode; label: string; value: string; onClick?: () => void; href?: string; pressed?: boolean }) {
  const cls = "crate-quick flex min-w-0 items-center gap-3 rounded-[13px] border border-line-subtle bg-surface px-3 py-2.5 text-left outline-none hover:border-accent/40 hover:shadow-2 focus-visible:shadow-focus";
  const body = (
    <>
      <span className={cx("crate-quick-icon grid size-9 shrink-0 place-items-center rounded-[10px]", pressed === false ? "bg-sunken text-ink-3" : "bg-accent/12 text-accent")}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-ink">{label}</span>
        <span className="block truncate text-xs text-ink-2">{value}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener" className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={cls}>
      {body}
    </button>
  );
}
