"use client";

import { useMemo, useSyncExternalStore } from "react";
import { z } from "zod";
import { useAccount } from "@/components/account/account-context";
import { useDataFile } from "@/components/library/use-data-file";
import { useShell } from "@/components/shell/shell-context";
import { folderHidden, folderMap } from "@/lib/library/ops";
import type { Folder } from "@crate/file-core";
import { makeStore } from "@/lib/store";
import { noTeams, onTeams, teamsNow, type TeamView } from "@/lib/team/hub";
import { identitySchema, newIdentity, roomSchema, type Identity } from "@/lib/team/keys";
import { linkSchema } from "@/lib/team/sync-plan";

const placeSchema = z.object({
  /** The folder in this library its files are kept in. */
  local: z.string().nullable().catch(null),
  /** Not kept on this person's devices. */
  off: z.boolean().catch(false),
  links: z.record(z.string(), linkSchema).catch({}),
  skip: z.array(z.string()).catch([]),
});
export type Place = z.infer<typeof placeSchema>;
export const noPlace: Place = { local: null, off: false, links: {}, skip: [] };

const recSchema = z.object({ id: z.string(), room: roomSchema, owner: z.string(), name: z.string().catch("Team"), local: z.string().nullable().catch(null), folders: z.record(z.string(), placeSchema).catch({}) });
export type TeamRec = z.infer<typeof recSchema>;
const schema = z.object({ me: identitySchema.nullable().catch(null), teams: z.array(recSchema).catch([]) });

/** The teams you're in and who you are in them, in a small file in Crate data, so your other devices are you too. */
export function useTeams() {
  const { value, problem, change } = useDataFile("teams", "Teams.json", schema);
  return useMemo(
    () => ({
      me: value?.me ?? null,
      teams: value?.teams ?? null,
      problem,
      /** Who I am, made the first time it's needed. */
      identity: async (): Promise<Identity> => {
        const mine = value?.me ?? (await newIdentity());
        let got = mine;
        await change((v) => ({ ...v, me: (got = v.me ?? mine) }));
        return got;
      },
      put: (t: TeamRec) => change((v) => ({ ...v, teams: [...v.teams.filter((x) => x.id !== t.id), t] })),
      edit: (id: string, fn: (t: TeamRec) => TeamRec) => change((v) => ({ ...v, teams: v.teams.map((x) => (x.id === id ? fn(x) : x)) })),
      editPlace: (id: string, folder: string, fn: (p: Place) => Place) =>
        change((v) => ({ ...v, teams: v.teams.map((x) => (x.id === id ? { ...x, folders: { ...x.folders, [folder]: fn(x.folders[folder] ?? noPlace) } } : x)) })),
      remove: (id: string) => change((v) => ({ ...v, teams: v.teams.filter((x) => x.id !== id) })),
    }),
    [value, problem, change],
  );
}

interface Shelf {
  snapshot: { folders: readonly Folder[] };
  createFolder: (name: string, parent: string | null) => Promise<Folder | { error: string }>;
}

/** Makes a folder of one's own beside one that already has the name: a team never moves into a folder you had. */
async function freshFolder(lib: Shelf, name: string, parent: string | null): Promise<string> {
  const taken = new Set(lib.snapshot.folders.filter((d) => d.parentId === parent).map((d) => d.name.toLowerCase()));
  for (let n = 0; ; n++) {
    const it = n === 0 ? name : n === 1 ? `${name} (team)` : `${name} (team ${n})`;
    if (taken.has(it.toLowerCase())) continue;
    const made = await lib.createFolder(it, parent);
    if (!("error" in made)) return made.id;
    if (n > 20) throw new Error(made.error);
  }
}

/** The folder in this library that a team folder is kept in: made, and remembered. */
export async function makePlace(lib: Shelf, store: Pick<ReturnType<typeof useTeams>, "teams" | "edit" | "editPlace">, team: { id: string; name: string }, folder: { id: string; name: string }): Promise<string> {
  const rec = store.teams?.find((t) => t.id === team.id);
  let top = rec?.local ?? null;
  if (!top || !lib.snapshot.folders.some((d) => d.id === top) || folderHidden(folderMap([...lib.snapshot.folders]), top)) {
    top = await freshFolder(lib, team.name, null);
    const id = top;
    await store.edit(team.id, (x) => ({ ...x, local: id }));
  }
  const id = await freshFolder(lib, folder.name || "Files", top);
  await store.editPlace(team.id, folder.id, (p) => ({ ...p, local: id, off: false }));
  return id;
}

/** The teams as they are right now. */
export const useTeamViews = (): TeamView[] => useSyncExternalStore(onTeams, teamsNow, noTeams);

/** Files on their way: a part between 0 and 1, or null while it waits for someone who has it. Keyed by fingerprint. */
export const passing = makeStore<Readonly<Record<string, number | null>>>({});

/** The name and colour others see. */
export function useMyName() {
  const { prefs } = useShell();
  const { profile } = useAccount();
  return { name: prefs.liveName.trim() || profile?.display_name.trim() || "", color: prefs.liveColor };
}
