"use client";

import { Segmented } from "@crate/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useShell } from "@/components/shell/shell-context";
import { placeIcons } from "@/components/shell/use-commands";
import { useT } from "@/lib/i18n";
import { EXTRAS, places, type PlaceId } from "@/lib/places";
import { TOOLS } from "@/lib/tools/list";

const ON_OFF = ["on", "off"] as const;

/** Parts of Crate that not everybody needs. Off, they stay out of the menu and off Home; nothing in them is deleted. */
export function Extras() {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  const on = prefs.extraPlaces ?? [];
  const options = ON_OFF.map((v) => ({ value: v, label: t(v === "on" ? "On" : "Off") }));
  const put = (id: PlaceId, yes: boolean) => setPrefs({ extraPlaces: yes ? [...on.filter((x) => x !== id), id] : on.filter((x) => x !== id) });
  return (
    <section aria-label={t("Extras")}>
      <h3 className="text-lg font-semibold tracking-[-0.015em] text-ink">{t("Extras")}</h3>
      <p className="mb-3 mt-1 max-w-[62ch] text-sm text-ink-2">{t("Crate starts with your files and one box to ask them anything. Add only what you use. Turning something off never deletes what's in it.")}</p>
      {EXTRAS.map(({ id, note }) => {
        const label = places.find((p) => p.id === id)!.label;
        const Icon = placeIcons[id];
        return (
          <div key={id} data-setting={label} className="flex items-center gap-3 border-b border-line-subtle py-4">
            <Icon size={18} aria-hidden className="crate-duo shrink-0 text-ink-2" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-ink">{t(label)}</div>
              <div className="mt-0.5 text-xs text-ink-2">{t(note)}</div>
            </div>
            <Segmented<"on" | "off"> label={t(label)} value={on.includes(id) ? "on" : "off"} onValueChange={(v) => put(id, v === "on")} options={options} />
          </div>
        );
      })}
      <div data-setting="Jobs above an open file" className="flex items-center gap-3 border-b border-line-subtle py-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink">{t("Jobs above an open file")}</div>
          <div className="mt-0.5 text-xs text-ink-2">{t("The few things people do most with that kind of file, one press away.")}</div>
        </div>
        <Segmented<"on" | "off"> label={t("Jobs above an open file")} value={prefs.fileJobs ? "on" : "off"} onValueChange={(v) => setPrefs({ fileJobs: v === "on" })} options={options} />
      </div>
      <Link href="/app/tools/" className="group mt-4 flex items-center gap-3 rounded-lg bg-sunken px-4 py-3 outline-none hover:bg-hover focus-visible:shadow-focus">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{t("All tools")}</span>
          <span className="block text-xs text-ink-2">{t("{n} small jobs, from scanning paper to joining PDFs.", { n: TOOLS.length })}</span>
        </span>
        <ArrowRight size={16} aria-hidden className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </section>
  );
}
