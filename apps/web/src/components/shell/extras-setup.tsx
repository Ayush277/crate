"use client";

import { useEffect } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { withEveryExtra, type PlaceId } from "@/lib/places";
import { plannerStore } from "@/lib/planner/store";
import { useShell } from "./shell-context";

/** The small file each extra place keeps its things in. The Plan has a store of its own. */
const KEPT: Partial<Record<PlaceId, string>> = { money: "money.json", saved: "saved.json", team: "teams.json" };

/** Remembers, per admin on this device, that every place was turned on, so one they turn off again stays off. */
const ADMIN_KEY = "crate.admin.places";

/**
 * Decides once which extra places the menu starts with: only the ones this person already uses, so
 * nobody loses a place they had, and everyone else begins with three. An admin starts with all of them.
 */
export function ExtrasSetup() {
  const { prefs, prefsReady, setPrefs } = useShell();
  const { snapshot, status } = useLibrary();
  const { isAdmin, user } = useAccount();
  const admin = isAdmin ? (user?.id ?? null) : null;
  const due = prefsReady && prefs.extraPlaces === null && status.state === "ready";
  useEffect(() => {
    if (!due) return;
    let gone = false;
    const names = new Set(snapshot.files.filter((f) => f.trashedAt === null && f.origin === "crate").map((f) => f.name.toLowerCase()));
    void (async () => {
      const tasks = await plannerStore.allTasks().then((l) => l.length > 0, () => false);
      if (gone) return;
      const used = [...(Object.keys(KEPT) as PlaceId[]).filter((id) => names.has(KEPT[id]!)), ...(tasks ? (["planner"] as const) : [])];
      setPrefs((now) => (now.extraPlaces === null ? { extraPlaces: used } : {}));
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- looked at once, when both are ready
  }, [due]);
  useEffect(() => {
    if (!prefsReady || !admin) return;
    try {
      if (window.localStorage.getItem(ADMIN_KEY) === admin) return;
      window.localStorage.setItem(ADMIN_KEY, admin);
    } catch {
      return; // Without storage it would come back on every visit; Settings, Extras still has the switches.
    }
    setPrefs((now) => ({ extraPlaces: withEveryExtra(now.extraPlaces) }));
  }, [prefsReady, admin, setPrefs]);
  return null;
}
