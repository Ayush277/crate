"use client";

import { Button, cx, Dialog, inputClass, Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { BookOpen, FileText, Headphones, ListPlus, Loader2, Play, Plus, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { describeError } from "@/lib/library/import";
import { addList, clock, putInList, withItem, type SavedFile, type SavedItem, type SavedKind } from "@/lib/saved/model";
import { episodesOf, itemOf, searchShows, type Episode, type Show } from "@/lib/saved/podcasts";

export type Change = (fn: (s: SavedFile) => SavedFile) => Promise<void>;
export const KIND_ICON: Record<SavedKind, ReactNode> = {
  video: <Play size={16} aria-hidden />,
  page: <BookOpen size={16} aria-hidden />,
  podcast: <Headphones size={16} aria-hidden />,
  paper: <FileText size={16} aria-hidden />,
};

/** The picture of a video or podcast, or an icon when there's none or no internet. */
export function Thumb({ item, className }: { item: Pick<SavedItem, "image" | "kind" | "length">; className?: string }) {
  const [gone, setGone] = useState(false);
  return (
    <span className={cx("relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-sunken text-ink-3", className)}>
      {item.image && !gone ? (
        // A picture from the video's or podcast's own site: the static build can't resize it.
        <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setGone(true)} className="size-full object-cover" />
      ) : (
        KIND_ICON[item.kind]
      )}
      {item.length ? <span className="absolute bottom-1 right-1 rounded-xs bg-black/75 px-1 text-2xs font-medium tabular-nums text-white">{clock(item.length)}</span> : null}
    </span>
  );
}

/** Ticks for the playlists something is in, and a way to start a new one with it. */
export function ListsMenu({ saved, item, change, trigger }: { saved: SavedFile; item: SavedItem; change: Change; trigger: ReactNode }) {
  const [naming, setNaming] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger asChild>{trigger}</MenuTrigger>
        <MenuContent align="end">
          {saved.lists.map((l) => (
            <MenuCheckboxItem key={l.id} checked={item.lists.includes(l.id)} onCheckedChange={(on) => void change((s) => putInList(s, item.id, l.id, on))}>
              {l.name}
            </MenuCheckboxItem>
          ))}
          {saved.lists.length ? <MenuSeparator /> : null}
          <MenuItem icon={<ListPlus size={14} aria-hidden />} onSelect={() => setNaming(true)}>
            New playlist…
          </MenuItem>
        </MenuContent>
      </Menu>
      {naming ? (
        <NameList
          onClose={() => setNaming(false)}
          onName={(name) => {
            const id = crypto.randomUUID();
            void change((s) => putInList(addList(s, name, id), item.id, id, true));
          }}
        />
      ) : null}
    </>
  );
}

export function NameList({ was = "", onName, onClose }: { was?: string; onName: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(was);
  const go = () => {
    if (!name.trim()) return;
    onName(name.trim());
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={was ? "Rename playlist" : "New playlist"}
      width={380}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!name.trim()} onClick={go}>
            {was ? "Rename" : "Make it"}
          </Button>
        </>
      }
    >
      <input autoFocus aria-label="Playlist name" placeholder="Physics chapter 4, Gym, Sunday cooking…" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} className={inputClass} />
    </Dialog>
  );
}

/** Finds a podcast by name and saves its episodes. Apple's public list is searched; nothing else is sent. */
export function PodcastFinder({ saved, change, onClose }: { saved: SavedFile; change: Change; onClose: () => void }) {
  const toast = useToast();
  const [words, setWords] = useState("");
  const [shows, setShows] = useState<Show[] | null>(null);
  const [show, setShow] = useState<Show | null>(null);
  const [episodes, setEpisodes] = useState<Episode[] | null>(null);
  const [state, setState] = useState<{ busy: boolean; problem: string }>({ busy: false, problem: "" });
  const [narrow, setNarrow] = useState("");
  const doing = async (work: () => Promise<void>) => {
    setState({ busy: true, problem: "" });
    try {
      await work();
      setState({ busy: false, problem: "" });
    } catch (e) {
      setState({ busy: false, problem: describeError(e) });
    }
  };
  const search = () => words.trim() && doing(async () => (setShow(null), setShows(await searchShows(words))));
  const open = (s: Show) => {
    setShow(s);
    setEpisodes(null);
    setNarrow("");
    void doing(async () => setEpisodes(await episodesOf(s.id)));
  };
  const followed = show ? saved.shows.some((x) => x.id === show.id) : false;
  const mine: Show[] = saved.shows.map((s) => ({ id: s.id, name: s.name, by: "", image: s.image }));
  const list = shows ?? mine;
  const has = (e: Episode) => saved.items.some((x) => x.audio === e.audio);
  const shown = (episodes ?? []).filter((e) => `${e.title} ${e.about}`.toLowerCase().includes(narrow.trim().toLowerCase()));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={show ? show.name : "Find a podcast"} description={show ? show.by : "Search by name. The search goes to Apple's public podcast list."} width={620} tall>
      <div className="flex min-h-[360px] flex-col gap-3">
        {show ? (
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setShow(null)}>
              Back
            </Button>
            <input type="search" aria-label="Find an episode" placeholder="Find an episode" value={narrow} onChange={(e) => setNarrow(e.target.value)} className={cx(inputClass, "h-8 flex-1")} />
            <Button size="sm" onClick={() => void change((s) => ({ ...s, shows: followed ? s.shows.filter((x) => x.id !== show.id) : [...s.shows, { id: show.id, name: show.name, feed: "", image: show.image }] }))}>
              {followed ? "Unfollow" : "Follow"}
            </Button>
          </div>
        ) : (
          <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void search())}>
            <input autoFocus type="search" aria-label="Podcast name" placeholder="Name of the podcast" value={words} onChange={(e) => setWords(e.target.value)} className={cx(inputClass, "flex-1")} />
            <Button type="submit" variant="primary" disabled={!words.trim() || state.busy} icon={<Search size={14} aria-hidden />}>
              Search
            </Button>
          </form>
        )}
        {state.problem ? <p role="alert" className="text-sm text-danger">{state.problem}</p> : null}
        {state.busy ? (
          <p role="status" className="flex items-center gap-2 py-8 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Looking…
          </p>
        ) : show ? (
          <ul className="divide-y divide-line-subtle">
            {shown.map((e) => (
              <li key={e.id} className="flex items-start gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{e.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{[e.day, e.length ? clock(e.length) : "", e.about].filter(Boolean).join(" · ")}</p>
                </div>
                <Button
                  size="sm"
                  disabled={has(e)}
                  icon={has(e) ? undefined : <Plus size={13} aria-hidden />}
                  onClick={() => void change((s) => withItem(s, itemOf(e))).catch((x: unknown) => toast.show({ message: describeError(x), tone: "danger" }))}
                >
                  {has(e) ? "Saved" : "Save"}
                </Button>
              </li>
            ))}
            {episodes && !shown.length ? <li className="py-8 text-center text-sm text-ink-2">No episodes found.</li> : null}
          </ul>
        ) : (
          <>
            {!shows && mine.length ? <h3 className="text-xs font-medium text-ink-3">Podcasts you follow</h3> : null}
            <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {list.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => open(s)} className="flex w-full flex-col gap-2 rounded-lg p-2 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
                    <Thumb item={{ image: s.image, kind: "podcast", length: 0 }} className="aspect-square w-full" />
                    <span className="line-clamp-2 text-sm font-medium text-ink">{s.name}</span>
                    {s.by ? <span className="-mt-1.5 truncate text-xs text-ink-2">{s.by}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
            {shows && !shows.length ? <p className="py-8 text-center text-sm text-ink-2">Nothing with that name. Try fewer words.</p> : null}
          </>
        )}
      </div>
    </Dialog>
  );
}
