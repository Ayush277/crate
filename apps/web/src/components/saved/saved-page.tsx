"use client";

import { Button, cx, Dialog, EmptyState, IconButton, inputClass, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Segmented, useToast } from "@crate/ui";
import { Bookmark, Check, ChevronDown, ChevronUp, Headphones, ListPlus, MoreHorizontal, Pencil, Play, Plus, Trash2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { hrefParam } from "@/lib/places";
import { addList, changeItem, dropList, inList, moveInList, newItem, putInList, withItem, type SavedFile, type SavedItem } from "@/lib/saved/model";
import { appleLink, episodesOf, itemOf } from "@/lib/saved/podcasts";
import { toUrl } from "@/lib/tools/links";
import { MarksView } from "./marks-view";
import { SavedOpen } from "./saved-open";
import { ListsMenu, NameList, PodcastFinder, Thumb, type Change } from "./saved-parts";
import { stoppedAt, useOldLinks, useSaved, videoCard } from "./use-saved";

const VIEWS = [
  { value: "watch", label: "Watch later" },
  { value: "read", label: "Read later" },
  { value: "listen", label: "Listen later" },
  { value: "marks", label: "Highlights" },
  { value: "done", label: "Done" },
] as const;
type View = (typeof VIEWS)[number]["value"];
const viewOf = (it: SavedItem): View => (it.doneAt !== null ? "done" : it.kind === "video" ? "watch" : it.kind === "podcast" ? "listen" : "read");
const EMPTY: Record<Exclude<View, "marks">, string> = {
  watch: "Paste a YouTube link above. The video plays here, with your notes and PDF pages beside it.",
  read: "Paste the address of an article. Crate can keep its words, so you can read and highlight it without internet.",
  listen: "Find a podcast by name and save the episodes you want.",
  done: "What you finish comes here.",
};

export function SavedPage() {
  const { saved, change, problem } = useSaved();
  useOldLinks({ saved, change });
  const { href } = useShell();
  const id = hrefParam(href, "id");
  const listId = hrefParam(href, "list");
  const at = Number(hrefParam(href, "at") ?? NaN);
  const open = id ? saved?.items.find((x) => x.id === id) : undefined;
  if (problem) return <AppPage title="Saved"><p role="alert" className="text-sm text-danger">{problem}</p></AppPage>;
  if (saved && open) return <SavedOpen key={`${open.id}:${Number.isFinite(at) ? at : ""}`} item={open} saved={saved} listId={listId} from={Number.isFinite(at) ? at : null} auto={hrefParam(href, "auto") === "1"} change={change} />;
  return <SavedList saved={saved} change={change} listId={listId} />;
}

function SavedList({ saved, change, listId }: { saved: SavedFile | null; change: Change; listId: string | null }) {
  const toast = useToast();
  const { href, navigate } = useShell();
  const [url, setUrl] = useState("");
  const [finding, setFinding] = useState(false);
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const [dropping, setDropping] = useState(false);
  const list = saved?.lists.find((l) => l.id === listId);
  const asked = hrefParam(href, "view") as View | null;
  // It opens on whatever there is most reason to look at: the first kind that has something waiting.
  const view: View = VIEWS.some((v) => v.value === asked) ? asked! : ((["watch", "read", "listen"] as const).find((v) => saved?.items.some((x) => viewOf(x) === v)) ?? "watch");
  const failed = (e: unknown) => toast.show({ message: describeError(e), tone: "danger" });

  const add = async (raw: string, title = "") => {
    const whole = toUrl(raw);
    if (!whole) return toast.show({ message: "Paste a web address, such as https://example.com/article.", tone: "danger" });
    try {
      const apple = appleLink(whole);
      const episode = apple?.episode ? (await episodesOf(apple.show).catch(() => [])).find((e) => e.id === apple.episode) : undefined;
      const it = episode ? itemOf(episode) : newItem(whole, title ? { title } : {});
      const whole2 = list ? { ...it, lists: [list.id] } : it;
      await change((s) => ((n) => (list ? putInList(n, n.items[0]!.id, list.id, true) : n))(withItem(s, whole2)));
      setUrl("");
      if (!list) navigate(`/app/saved/?view=${viewOf(it)}`);
      if (it.kind === "video") {
        const card = await videoCard(it.url);
        if (card) await change((s) => ({ ...s, items: s.items.map((x) => (x.url === it.url ? { ...x, ...card } : x)) }));
      }
    } catch (e) {
      failed(e);
    }
  };
  const came = hrefParam(href, "add");
  const took = useRef("");
  useEffect(() => {
    if (!came || !saved || took.current === came) return;
    took.current = came;
    void add(came, hrefParam(href, "title") ?? "");
  });

  const items = !saved ? [] : list ? inList(saved, list.id) : saved.items.filter((x) => viewOf(x) === view);
  const openHref = (x: SavedItem) => `/app/saved/?id=${x.id}${list ? `&list=${list.id}` : ""}`;
  const line = (x: SavedItem) => [x.by, x.marks.length + x.lines.length ? `${x.marks.length + x.lines.length} notes` : "", stoppedAt(x.id) ? "Started" : ""].filter(Boolean).join(" · ");
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const menu = (x: SavedItem, i: number) => (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label={`More for ${x.title}`} size="sm">
          <MoreHorizontal size={15} aria-hidden />
        </IconButton>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem icon={x.doneAt === null ? <Check size={14} aria-hidden /> : <Undo2 size={14} aria-hidden />} onSelect={() => void change((s) => changeItem(s, x.id, { doneAt: x.doneAt === null ? Date.now() : null })).catch(failed)}>
          {x.doneAt === null ? "Mark done" : "Not done yet"}
        </MenuItem>
        {list && i > 0 ? (
          <MenuItem icon={<ChevronUp size={14} aria-hidden />} onSelect={() => void change((s) => moveInList(s, list.id, x.id, i - 1)).catch(failed)}>
            Move up
          </MenuItem>
        ) : null}
        {list && i < items.length - 1 ? (
          <MenuItem icon={<ChevronDown size={14} aria-hidden />} onSelect={() => void change((s) => moveInList(s, list.id, x.id, i + 1)).catch(failed)}>
            Move down
          </MenuItem>
        ) : null}
        <MenuSeparator />
        {list ? (
          <MenuItem icon={<Trash2 size={14} aria-hidden />} onSelect={() => void change((s) => putInList(s, x.id, list.id, false)).catch(failed)}>
            Take out of this playlist
          </MenuItem>
        ) : null}
        <MenuItem
          danger
          icon={<Trash2 size={14} aria-hidden />}
          onSelect={() =>
            void change((s) => ({ ...s, items: s.items.filter((y) => y.id !== x.id) })).then(
              () => toast.show({ message: "Removed from Saved.", action: { label: "Undo", onClick: () => void change((s) => ({ ...s, items: [...s.items, x].sort((a, b) => b.addedAt - a.addedAt) })).catch(failed) } }),
              failed,
            )
          }
        >
          Remove from Saved
        </MenuItem>
      </MenuContent>
    </Menu>
  );

  return (
    <AppPage title="Saved" description="Videos to watch, pages to read and podcasts to hear, whenever you have the time.">
      <form
        className="flex max-w-[720px] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add(url);
        }}
      >
        <input aria-label="Link to save" placeholder={list ? `Paste a link to add to ${list.name}` : "Paste a link to a video, article or podcast"} value={url} onChange={(e) => setUrl(e.target.value)} className={cx(inputClass, "h-10")} />
        <Button type="submit" variant="primary" size="lg" disabled={!url.trim() || !saved} icon={<Bookmark size={14} aria-hidden />}>
          Save
        </Button>
        <Button size="lg" className="max-sm:hidden" disabled={!saved} icon={<Headphones size={14} aria-hidden />} onClick={() => setFinding(true)}>
          Find a podcast
        </Button>
      </form>

      <div className="mt-5 grid items-start gap-6 md:grid-cols-[190px_minmax(0,1fr)]">
        <nav aria-label="Playlists" className="max-md:order-first max-md:-mx-4 max-md:overflow-x-auto max-md:px-4">
          <h3 className="mb-1 px-2 text-2xs font-medium text-ink-3 max-md:hidden">Playlists</h3>
          <ul className="flex gap-1 md:flex-col">
            <li className="shrink-0">
              <button type="button" aria-current={!list || undefined} onClick={() => navigate("/app/saved/")} className={cx("h-8 w-full rounded-md px-2 text-left text-sm outline-none focus-visible:shadow-focus", list ? "text-ink-2 hover:bg-hover hover:text-ink" : "bg-selected font-medium text-ink")}>
                Everything
              </button>
            </li>
            {saved?.lists.map((l) => (
              <li key={l.id} className="shrink-0">
                <button type="button" aria-current={l.id === listId || undefined} onClick={() => navigate(`/app/saved/?list=${l.id}`)} className={cx("flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none focus-visible:shadow-focus", l.id === listId ? "bg-selected font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}>
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  <span className="text-xs tabular-nums text-ink-3">{saved.items.filter((x) => x.lists.includes(l.id)).length}</span>
                </button>
              </li>
            ))}
            <li className="shrink-0">
              <button type="button" disabled={!saved} onClick={() => setNaming("new")} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                <Plus size={13} aria-hidden /> New playlist
              </button>
            </li>
          </ul>
        </nav>

        <div className="min-w-0">
          {list ? (
            <div className="mb-3 flex items-center gap-2">
              <h3 className="min-w-0 flex-1 truncate text-md font-semibold text-ink">{list.name}</h3>
              {items.length ? (
                <Button size="sm" variant="primary" icon={<Play size={13} aria-hidden />} onClick={() => navigate(`${openHref(items.find((x) => x.doneAt === null) ?? items[0]!)}&auto=1`)}>
                  Play
                </Button>
              ) : null}
              <IconButton label="Rename playlist" size="sm" onClick={() => setNaming("rename")}>
                <Pencil size={14} aria-hidden />
              </IconButton>
              <IconButton label="Delete playlist" size="sm" onClick={() => setDropping(true)}>
                <Trash2 size={14} aria-hidden />
              </IconButton>
            </div>
          ) : (
            <div className="mb-4 flex items-center gap-2 max-md:overflow-x-auto">
              <Segmented label="What to show" value={view} onValueChange={(v) => navigate(`/app/saved/?view=${v}`)} options={VIEWS} />
              {view === "listen" ? (
                <Button size="sm" className="sm:hidden" icon={<Headphones size={13} aria-hidden />} onClick={() => setFinding(true)}>
                  Find
                </Button>
              ) : null}
            </div>
          )}

          {!saved ? null : view === "marks" && !list ? (
            <MarksView saved={saved} />
          ) : !items.length ? (
            <EmptyState
              icon={list ? <ListPlus size={20} aria-hidden /> : <Bookmark size={20} aria-hidden />}
              title={list ? "Nothing in this playlist yet" : "Nothing here yet"}
              actions={view === "listen" && !list ? <Button onClick={() => setFinding(true)}>Find a podcast</Button> : undefined}
            >
              {list ? "Paste a link above to add it here, or choose this playlist from the menu of anything you saved." : EMPTY[view as Exclude<View, "marks">]}
            </EmptyState>
          ) : view === "watch" && !list ? (
            <ul className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((x, i) => (
                <li key={x.id} className="min-w-0">
                  <button type="button" onClick={() => navigate(openHref(x))} aria-label={`Watch ${x.title}`} className="group relative block w-full rounded-lg outline-none focus-visible:shadow-focus">
                    <Thumb item={x} className="aspect-video w-full transition-transform duration-200 group-hover:scale-[1.012] motion-reduce:transform-none" />
                  </button>
                  <div className="mt-2 flex items-start gap-1">
                    <button type="button" tabIndex={-1} onClick={() => navigate(openHref(x))} className="min-w-0 flex-1 text-left">
                      <span className="line-clamp-2 text-sm font-medium leading-snug text-ink">{x.title}</span>
                      <span className="mt-0.5 block truncate text-xs text-ink-2">{line(x)}</span>
                    </button>
                    <ListsMenu saved={saved} item={x} change={change} trigger={<IconButton label={`Add ${x.title} to a playlist`} size="sm"><ListPlus size={15} aria-hidden /></IconButton>} />
                    {menu(x, i)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
              {items.map((x, i) => (
                <li
                  key={x.id}
                  draggable={!!list}
                  onDragStart={(e) => {
                    drag.current = x.id;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", x.title);
                  }}
                  onDragOver={(e) => {
                    if (!list || !drag.current) return;
                    e.preventDefault();
                    setOver(i);
                  }}
                  onDragEnd={() => {
                    drag.current = null;
                    setOver(null);
                  }}
                  onDrop={(e) => {
                    const moved = drag.current;
                    if (!list || !moved) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setOver(null);
                    drag.current = null;
                    void change((s) => moveInList(s, list.id, moved, i)).catch(failed);
                  }}
                  className={cx("flex items-center gap-3 px-3 py-2 first:rounded-t-xl last:rounded-b-xl", over === i && "bg-selected")}
                >
                  {list ? <span className="w-5 shrink-0 text-center text-xs tabular-nums text-ink-3">{i + 1}</span> : null}
                  <button type="button" onClick={() => navigate(openHref(x))} className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:shadow-focus">
                    <Thumb item={x} className={x.kind === "video" ? "aspect-video w-24" : "size-12"} />
                    <span className="min-w-0">
                      <span className={cx("line-clamp-2 text-sm font-medium", x.doneAt === null ? "text-ink" : "text-ink-2")}>{x.title}</span>
                      <span className="block truncate text-xs text-ink-2">{[line(x), x.doneAt !== null && list ? "Done" : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                  </button>
                  <ListsMenu saved={saved} item={x} change={change} trigger={<IconButton label={`Add ${x.title} to a playlist`} size="sm"><ListPlus size={15} aria-hidden /></IconButton>} />
                  {menu(x, i)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {finding && saved ? <PodcastFinder saved={saved} change={change} onClose={() => (setFinding(false), saved.items.some((x) => viewOf(x) === "listen") && !list && navigate("/app/saved/?view=listen"))} /> : null}
      {naming ? (
        <NameList
          was={naming === "rename" ? (list?.name ?? "") : ""}
          onClose={() => setNaming(null)}
          onName={(name) => {
            if (naming === "rename" && list) return void change((s) => ({ ...s, lists: s.lists.map((l) => (l.id === list.id ? { ...l, name } : l)) })).catch(failed);
            const id = crypto.randomUUID();
            void change((s) => addList(s, name, id)).then(() => navigate(`/app/saved/?list=${id}`), failed);
          }}
        />
      ) : null}
      {dropping && list ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setDropping(false)}
          title={`Delete ${list.name}?`}
          description="What's in it stays in Saved."
          width={380}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDropping(false)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => (setDropping(false), void change((s) => dropList(s, list.id)).then(() => navigate("/app/saved/"), failed))}>
                Delete playlist
              </Button>
            </>
          }
        >
          {null}
        </Dialog>
      ) : null}
    </AppPage>
  );
}
