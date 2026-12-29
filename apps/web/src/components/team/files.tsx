"use client";

import { Button, cx, Dialog, FileTypeIcon, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast, NameText } from "@crate/ui";
import { ArrowRight, FolderPlus, Lock, MoreHorizontal, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { detectFormat, splitName } from "@crate/file-core";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { describeError } from "@/lib/library/import";
import { fileHref, folderHref } from "@/lib/places";
import { addFolder, put, putFile, setSees, type OpenFolder } from "@/lib/team/hub";
import { here, nameOf, type TeamFolder } from "@/lib/team/model";
import { MOST } from "@/lib/team/sync-plan";
import { isOwner, niceTime, PeoplePicks, type TeamProps } from "./common";
import { makePlace, noPlace, passing, useTeams } from "./use-teams";

export function TeamFiles(props: TeamProps) {
  const { team, me } = props;
  const store = useTeams();
  const { teams, editPlace } = store;
  const { snapshot, createFolder, createFile, getBytes } = useLibrary();
  const toast = useToast();
  const moving = passing.use();
  const owner = isOwner(props);
  const [making, setMaking] = useState(false);
  const [seeing, setSeeing] = useState<TeamFolder | null>(null);
  const [adding, setAdding] = useState<OpenFolder | null>(null);
  const [all, setAll] = useState<string | null>(null);
  const rec = teams?.find((t) => t.id === team.id);
  const failed = (e: unknown) => toast.show({ message: describeError(e), tone: "danger" });

  /** The folder in this library a team folder is kept in, made if it isn't there yet. */
  const placeOf = async (f: OpenFolder): Promise<string> => {
    const place = rec?.folders[f.id];
    if (place?.local && snapshot.folders.some((d) => d.id === place.local)) return place.local;
    return makePlace({ snapshot, createFolder }, store, { id: team.id, name: team.data.name }, f);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-[62ch] text-sm text-ink-2">Each folder is in your Files too. Put something in it, or change it, and everyone who sees the folder gets it.</p>
        {owner ? (
          <Button icon={<FolderPlus size={14} aria-hidden />} onClick={() => setMaking(true)}>
            New folder
          </Button>
        ) : null}
      </div>
      {team.folders.length === 0 ? <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-2">{owner ? "No folders yet. Make one and choose who sees it." : "No folder is open to you yet."}</p> : null}
      {team.folders.map((f) => {
        const meta = team.data.folders.find((x) => x.id === f.id);
        if (!meta) return null;
        const place = rec?.folders[f.id] ?? noPlace;
        const rows = f.rows.filter((r) => !r.gone).sort((a, b) => b.at - a.at);
        const shown = all === f.id ? rows : rows.slice(0, 6);
        const see = meta.open ? "Everyone in the team" : here(team.data).filter((p) => p.id === team.data.owner || meta.locked[p.id]).map((p) => (p.id === me.id ? "you" : p.name)).join(", ").replace(/^you$/, "Only you").replace(/^you,/, "You,");
        return (
          <section key={f.id} aria-label={f.name} className="rounded-xl bg-surface shadow-1">
            <div className="flex flex-wrap items-center gap-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-md font-semibold text-ink">{f.name}</h3>
                <p className="flex items-center gap-1.5 text-xs text-ink-2">
                  {meta.open ? <Users size={12} aria-hidden /> : <Lock size={12} aria-hidden />} {see}
                </p>
              </div>
              {place.local && !place.off ? (
                <Link href={folderHref(place.local)} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                  Open <ArrowRight size={13} aria-hidden />
                </Link>
              ) : null}
              <Button icon={<Plus size={13} aria-hidden />} onClick={() => setAdding(f)}>
                Add files
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <IconButton label={`More for ${f.name}`}>
                    <MoreHorizontal size={15} aria-hidden />
                  </IconButton>
                </MenuTrigger>
                <MenuContent align="end">
                  {owner ? <MenuItem onSelect={() => setSeeing(meta)}>Who sees it…</MenuItem> : null}
                  <MenuItem onSelect={() => void editPlace(team.id, f.id, (p) => (p.off ? { ...p, off: false, skip: [] } : { ...p, off: true }))}>{place.off ? "Keep it on my devices" : "Stop keeping it here"}</MenuItem>
                  {owner ? (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        onSelect={() => {
                          put(team.id, "folders", f.id, { ...meta, gone: true });
                          toast.show({ message: `“${f.name}” is no longer shared. The copies people have stay theirs.`, action: { label: "Undo", onClick: () => put(team.id, "folders", f.id, meta) } });
                        }}
                      >
                        Stop sharing this folder
                      </MenuItem>
                    </>
                  ) : null}
                </MenuContent>
              </Menu>
            </div>
            {rows.length ? (
              <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                {shown.map((r) => {
                  const link = place.links[r.key];
                  const file = link && snapshot.files.find((x) => x.id === link.fileId && x.trashedAt === null);
                  const part = moving[r.sha];
                  const old = Boolean(file && link.sha !== r.sha);
                  return (
                    <li key={r.key} className="flex items-center gap-3 px-4 py-2">
                      <FileTypeIcon family={detectFormat(r.name, new Uint8Array()).format.family} ext={splitName(r.name).ext} size={22} />
                      <span className="min-w-0 flex-1">
                        {file ? (
                          <Link href={fileHref(file.id)} className="block truncate text-sm text-ink outline-none hover:underline focus-visible:shadow-focus">
                            <NameText name={r.name} />
                          </Link>
                        ) : (
                          <span className="block truncate text-sm text-ink-2">{r.name}</span>
                        )}
                        <span className="block truncate text-xs text-ink-3">
                          {r.sha === "" ? "" : `${r.at === r.first ? "Added" : "Changed"} by ${r.by === me.id ? "you" : nameOf(team.data, r.by)}, ${niceTime(r.at)}`}
                        </span>
                      </span>
                      {file && !old ? null : place.off || place.skip.includes(r.key) ? (
                        <Button size="sm" onClick={() => void editPlace(team.id, f.id, (p) => ({ ...p, off: false, skip: p.skip.filter((k) => k !== r.key) }))}>
                          Get it
                        </Button>
                      ) : typeof part === "number" ? (
                        <span role="status" className="text-xs tabular-nums text-ink-2">{Math.round(part * 100)}%</span>
                      ) : (
                        <span className="text-right text-xs text-ink-3">{f.p.peers < 2 ? "Comes when someone who has it opens Crate" : old ? "A newer one is coming" : "On its way"}</span>
                      )}
                      <Menu>
                        <MenuTrigger asChild>
                          <IconButton label={`More for ${r.name}`}>
                            <MoreHorizontal size={14} aria-hidden />
                          </IconButton>
                        </MenuTrigger>
                        <MenuContent align="end">
                          <MenuItem
                            onSelect={() => {
                              putFile(team.id, f.id, { ...r, gone: true, by: me.id, at: Date.now() });
                              toast.show({ message: `“${r.name}” was taken out for everyone. Their copies go to Trash.`, duration: 8000 });
                            }}
                          >
                            Take it out for everyone
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </li>
                  );
                })}
                {rows.length > shown.length ? (
                  <li className="px-4 py-2">
                    <button type="button" onClick={() => setAll(f.id)} className="rounded-xs text-sm font-medium text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus">
                      Show all {rows.length}
                    </button>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="border-t border-line-subtle px-4 py-4 text-sm text-ink-3">Nothing in it yet.</p>
            )}
          </section>
        );
      })}
      <p className="text-xs text-ink-3">Files go from one device to another, sealed on the way, while both have Crate open. No copy is left on a server. Each file can be up to 50 MB.</p>

      {making || seeing ? (
        <FolderDialog
          {...props}
          folder={seeing}
          onClose={() => (setMaking(false), setSeeing(null))}
          onSave={async (name, ids) => {
            const see = ids === "all" ? ("all" as const) : here(team.data).filter((p) => p.id === me.id || ids.includes(p.id));
            try {
              if (seeing) await setSees(team.id, me, seeing, see);
              else await addFolder(team.id, me, name, see);
            } catch (e) {
              failed(e);
            }
          }}
        />
      ) : null}
      {adding ? (
        <PickFiles
          title={`Add to ${adding.name}`}
          many
          accept={(x) => x.size <= MOST}
          action="Add"
          into={() => placeOf(adding).catch(() => null)}
          onClose={() => setAdding(null)}
          onPick={(files) =>
            void (async () => {
              try {
                const into = await placeOf(adding);
                // A copy: the one you picked stays where it is, and yours alone.
                for (const x of files) {
                  if (x.folderId === into) continue;
                  const bytes = await getBytes(x);
                  if (bytes) await createFile(x.name, into, bytes);
                }
                toast.show({ message: files.length === 1 ? `“${files[0]!.name}” is in ${adding.name}.` : `${files.length} files are in ${adding.name}.` });
              } catch (e) {
                failed(e);
              }
            })()
          }
        />
      ) : null}
    </div>
  );
}

function FolderDialog({ team, me, folder, onSave, onClose }: TeamProps & { folder: TeamFolder | null; onSave: (name: string, see: string[] | "all") => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState("");
  const [all, setAll] = useState(folder ? folder.open !== null : true);
  const [ids, setIds] = useState<string[]>(folder ? Object.keys(folder.locked) : []);
  const [busy, setBusy] = useState(false);
  const people = here(team.data);
  const loses = folder && !all && (folder.open !== null || Object.keys(folder.locked).some((id) => id !== me.id && !ids.includes(id)));
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={folder ? "Who sees this folder" : "New team folder"}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy || (!folder && !name.trim())} onClick={() => (setBusy(true), void onSave(name.trim(), all ? "all" : ids).finally(onClose))}>
            {folder ? "Save" : "Make it"}
          </Button>
        </>
      }
    >
      {folder ? null : <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Folder name" placeholder="Clients, Bills, Designs…" className={cx(inputClass, "mb-4 w-full")} />}
      <div role="radiogroup" aria-label="Who sees it" className="space-y-2">
        {([[true, "Everyone in the team", "Also people who join later"], [false, "Only the people I choose", "The folder is locked with a key only they get"]] as const).map(([v, title, note]) => (
          <button key={title} type="button" role="radio" aria-checked={all === v} onClick={() => setAll(v)} className={cx("block w-full rounded-lg border px-3 py-2.5 text-left outline-none focus-visible:shadow-focus", all === v ? "border-accent bg-accent/5" : "border-line-subtle hover:bg-hover")}>
            <span className="block text-sm font-medium text-ink">{title}</span>
            <span className="block text-xs text-ink-2">{note}</span>
          </button>
        ))}
      </div>
      {all ? null : (
        <div className="mt-3">
          {people.length > 1 ? <PeoplePicks people={people} chosen={ids} fixed={me.id} onChange={setIds} /> : <p className="text-sm text-ink-2">Only you are in the team so far. Invite people first.</p>}
        </div>
      )}
      {loses ? <p className="mt-3 text-xs text-ink-2">Whoever you take out keeps the copies they have, but sees nothing new.</p> : null}
    </Dialog>
  );
}
