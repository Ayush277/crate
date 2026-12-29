"use client";

import { cx } from "@crate/ui";
import { CalendarDays, House, Library, Menu as MenuIcon, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { navPlace, places, placeForPath, type PlaceId } from "@/lib/places";
import { NewMenu } from "./new-menu";
import { useShell } from "./shell-context";

const cell = "flex h-full flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-2xs outline-none focus-visible:shadow-focus";

/** Along the bottom of a phone's screen, within the thumb's reach. An open file has its own tools there instead. */
export function PhoneNav() {
  const t = useT();
  const { path, prefs, navigate, overlay, setOverlay } = useShell();
  const now = navPlace(placeForPath(path));
  const third = prefs.hiddenPlaces.includes("money") ? "planner" : "money";

  // Messages and floating panels sit above the bar (globals.css).
  useEffect(() => {
    document.documentElement.dataset.phoneNav = "";
    return () => {
      delete document.documentElement.dataset.phoneNav;
    };
  }, []);

  const go = (id: PlaceId, icon: ReactNode) => {
    const p = places.find((x) => x.id === id)!;
    const on = now === id;
    return (
      <Link
        href={p.href}
        aria-current={on ? "page" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(p.href);
        }}
        className={cx(cell, on ? "font-medium text-accent" : "text-ink-2")}
      >
        {icon}
        {t(p.label)}
      </Link>
    );
  };

  return (
    <nav aria-label={t("Main")} className="crate-phone-nav flex shrink-0 items-center gap-1 rounded-t-xl bg-surface px-2 shadow-1 md:hidden">
      {go("home", <House size={20} aria-hidden />)}
      {go("library", <Library size={20} aria-hidden />)}
      <div className="grid flex-1 place-items-center">
        <NewMenu
          align="center"
          trigger={
            <button type="button" aria-label={t("New")} className="grid size-11 place-items-center rounded-full bg-accent text-accent-ink shadow-2 outline-none focus-visible:shadow-focus">
              <Plus size={22} aria-hidden />
            </button>
          }
        />
      </div>
      {go(third, third === "money" ? <Wallet size={20} aria-hidden /> : <CalendarDays size={20} aria-hidden />)}
      <button type="button" aria-label={t("Open navigation")} aria-expanded={overlay === "drawer"} onClick={() => setOverlay("drawer")} className={cx(cell, now && !["home", "library", third].includes(now) ? "font-medium text-accent" : "text-ink-2")}>
        <MenuIcon size={20} aria-hidden />
        {t("More")}
      </button>
    </nav>
  );
}
