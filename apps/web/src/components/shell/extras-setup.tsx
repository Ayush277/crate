"use client";

import { useEffect } from "react";
import { useLibrary } from "@/components/library/library-context";
import type { PlaceId } from "@/lib/places";
import { plannerStore } from "@/lib/planner/store";
import { useShell } from "./shell-context";

/** The small file each extra place keeps its things in. The Plan has a store of its own. */
const KEPT: Partial<Record<PlaceId, string>> = { money: "money.json", saved: "saved.json", team: "teams.json" };

/**
 * Decides once which extra places the menu starts with: only the ones this person already uses, so
 * nobody loses a place they had, and everyone else begins with three.
 */
export function ExtrasSetup() {
  const { prefs, prefsReady, setPrefs } = useShell();
  const { snapshot, status } = useLibrary();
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
  return null;
}
