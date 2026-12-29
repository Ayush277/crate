"use client";

import { getFormat } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, NameText, Tooltip, useToast } from "@crate/ui";
import { ArrowLeft, Check, ExternalLink, FileText, Link2, ListPlus, Loader2, NotebookPen, Pause, Play, RotateCcw, RotateCw, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { chooseAi, useAi } from "@/components/ai/use-ai";
import { PickFiles } from "@/components/library/pick-files";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { canView } from "@/components/viewers/viewer";
import { askVideo, momentWords, watchesVideos, type Told } from "@/lib/ai/video";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { changeItem, clock, inList, notesOf, pageAt, withMark, youtube, type SavedFile, type SavedItem } from "@/lib/saved/model";
import { onSoundEnd, playing, playSound, seekSound, soundSpeed, toggleSound } from "@/lib/saved/now-playing";
import { LinkedPage } from "./linked-page";
import { PageReader } from "./page-reader";
import { ListsMenu, Thumb, type Change } from "./saved-parts";
import { rememberStop, stoppedAt } from "./use-saved";
import { YouTubePlayer, type PlayerHandle } from "./youtube-player";

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

/** One saved thing: a video or episode with its notes and linked pages, or a page to read. */
export function SavedOpen({ item, saved, listId, from, auto, change }: { item: SavedItem; saved: SavedFile; /** The playlist it was opened from. */ listId: string | null; /** A moment asked for in the address. */ from: number | null; auto: boolean; change: Change }) {
  const { navigate } = useShell();
  const { snapshot, createFile } = useLibrary();
  const toast = useToast();
  const video = youtube(item.url);
  const plays = !!video || !!item.audio;
  const player = useRef<PlayerHandle>(null);
  const [start] = useState(() => from ?? (stoppedAt(item.id) || item.at));
  const [pane, setPane] = useState<{ fileId: string; n: number; ask: number } | null>(() => ((m) => m && { fileId: m.fileId, n: m.page, ask: 0 })(pageAt(item.marks, start)));
  const [follow, setFollow] = useState(true);
  const [picking, setPicking] = useState(false);
  const failed = useCallback((e: unknown) => toast.show({ message: describeError(e), tone: "danger" }), [toast]);
  const back = listId ? `/app/saved/?list=${listId}` : "/app/saved/";

  const list = listId ? inList(saved, listId) : [];
  const next = list[list.findIndex((x) => x.id === item.id) + 1];
  const nextHref = next && list.some((x) => x.id === item.id) ? `/app/saved/?id=${next.id}&list=${listId}&auto=1` : null;
  const ended = useCallback(() => {
    void change((s) => changeItem(s, item.id, { doneAt: Date.now() })).catch(() => undefined);
    if (nextHref) navigate(nextHref);
  }, [change, item.id, navigate, nextHref]);

  const seek = (at: number) => {
    if (video) player.current?.seek(at);
    else playSound(item, at);
  };
  const show = (fileId: string, n: number) => setPane((p) => ({ fileId, n, ask: (p?.ask ?? 0) + 1 }));

  // An episode goes on playing when the person looks at something else, so it isn't stopped on leaving.
  useEffect(() => {
    if (video || !item.audio) return;
    if (playing.get().id !== item.id || from !== null) playSound(item, start, auto || from !== null);
    // Only when it's opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, from]);
  useEffect(() => {
    if (video) return;
    onSoundEnd(ended);
    return () => onSoundEnd(null);
  }, [video, ended]);

  const file = pane ? snapshot.files.find((f) => f.id === pane.fileId && f.trashedAt === null) : undefined;
  const nameOf = (id: string) => snapshot.files.find((f) => f.id === id)?.name ?? "a file that's gone";
  const saveNotes = async () => {
    try {
      const name = `${item.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 90)} notes.md`;
      const rec = await createFile(name, null, new Blob([notesOf(item, nameOf)], { type: "text/markdown" }));
      toast.show({ message: `Saved as ${rec.name}.`, action: { label: "Open", onClick: () => navigate(fileHref(rec.id)) } });
    } catch (e) {
      failed(e);
    }
  };

  return (
    <div data-page="" className={cx("mx-auto w-full px-4 py-6 md:px-8", plays ? "max-w-[1500px]" : "max-w-[1180px]")}>
      <header className="mb-4 flex items-start gap-2">
        <IconButton label="Back" onClick={() => navigate(back)}>
          <ArrowLeft size={16} aria-hidden />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h2 data-ui="title" className="line-clamp-2 text-lg font-semibold tracking-[-0.018em] text-ink">
            {item.title}
          </h2>
          <p className="truncate text-sm text-ink-2">{item.by}</p>
        </div>
        <Button size="sm" variant={item.doneAt === null ? "secondary" : "ghost"} icon={<Check size={14} aria-hidden />} aria-pressed={item.doneAt !== null} onClick={() => void change((s) => changeItem(s, item.id, { doneAt: item.doneAt === null ? Date.now() : null })).catch(failed)}>
          {item.doneAt === null ? "Mark done" : "Done"}
        </Button>
        <ListsMenu
          saved={saved}
          item={item}
          change={change}
          trigger={
            <IconButton label="Playlists">
              <ListPlus size={16} aria-hidden />
            </IconButton>
          }
        />
        <Tooltip content="Open on its own site">
          <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label="Open on its own site" className="grid size-8 place-items-center rounded-md text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
            <ExternalLink size={15} aria-hidden />
          </a>
        </Tooltip>
      </header>

      {plays ? (
        <div className={cx("grid items-start gap-5", file && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
          <div className={cx("min-w-0", !file && "mx-auto w-full max-w-[900px]")}>
            {video ? <YouTubePlayer key={item.id} ref={player} video={video.id} id={item.id} title={item.title} start={start} auto={auto || from !== null} onEnd={ended} /> : <Sound item={item} start={start} />}
            <Problem />
            <Watch item={item} follow={follow} onPage={(m) => show(m.fileId, m.page)} />
            <AddMoment onAdd={(text, at) => change((s) => withMark(s, item.id, { at, text, fileId: "", page: 1 })).catch(failed)} onLink={() => setPicking(true)} />
            <Moments
              item={item}
              nameOf={nameOf}
              onPlay={(m) => {
                seek(Math.max(0, m.at - (m.fileId ? 2 : 0)));
                if (m.fileId) show(m.fileId, m.page);
              }}
              onRemove={(id) => void change((s) => ({ ...s, items: s.items.map((x) => (x.id === item.id ? { ...x, marks: x.marks.filter((m) => m.id !== id) } : x)) })).catch(failed)}
            />
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {item.marks.some((m) => m.fileId) ? (
                <label className="flex items-center gap-2 text-sm text-ink-2">
                  <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="size-3.5 accent-[var(--accent)]" />
                  Turn the linked pages as it plays
                </label>
              ) : null}
              {item.marks.length ? (
                <Button size="sm" variant="ghost" className="ml-auto" icon={<NotebookPen size={13} aria-hidden />} onClick={() => void saveNotes()}>
                  Save the notes as a file
                </Button>
              ) : null}
            </div>
            {video ? <VideoAi item={item} onKeep={(m) => void change((s) => m.reduce((n, x) => withMark(n, item.id, { at: x.at, text: x.text, fileId: "", page: 1 }), s)).catch(failed)} onPlay={seek} /> : null}
            {next && nextHref ? (
              <button type="button" onClick={() => navigate(nextHref)} className="mt-5 flex w-full items-center gap-3 rounded-xl bg-surface p-2 text-left shadow-1 outline-none hover:bg-hover focus-visible:shadow-focus">
                <Thumb item={next} className="aspect-video w-24" />
                <span className="min-w-0">
                  <span className="block text-xs text-ink-3">Next</span>
                  <span className="line-clamp-1 text-sm font-medium text-ink">{next.title}</span>
                </span>
              </button>
            ) : null}
          </div>
          {file && pane ? (
            <LinkedPage
              key={file.id}
              file={file}
              page={pane}
              marks={item.marks}
              onClose={() => setPane(null)}
              onPlay={(at) => seek(Math.max(0, at - 2))}
              onLink={(n) => void change((s) => withMark(s, item.id, { at: Math.floor(playing.get().at), text: "", fileId: file.id, page: n })).then(() => toast.show({ message: `Linked to ${clock(playing.get().at)}.` }), failed)}
            />
          ) : null}
        </div>
      ) : item.kind === "podcast" ? (
        <p className="rounded-xl bg-surface p-6 text-sm text-ink-2 shadow-1">This link opens a podcast&apos;s own page. To play it here, find it by name with “Find a podcast” in Saved.</p>
      ) : (
        <PageReader item={item} change={change} />
      )}
      {picking ? (
        <PickFiles
          title="Open a file beside it"
          accept={(f) => canView(f) && !getFormat(f.formatId).mimes.some((m) => /^(?:audio|video)\//.test(m))}
          action="Open it here"
          onPick={([f]) => f && show(f.id, 1)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </div>
  );
}

/** Follows the time: remembers where it stopped, and turns the linked file to the right page. */
function Watch({ item, follow, onPage }: { item: SavedItem; follow: boolean; onPage: (m: { fileId: string; page: number }) => void }) {
  const p = playing.use();
  const here = p.id === item.id;
  const shown = useRef<string | null>(null);
  const due = here && follow ? pageAt(item.marks, p.at) : null;
  const key = due?.id ?? null;
  const go = useRef(onPage);
  useEffect(() => {
    go.current = onPage;
  });
  useEffect(() => {
    // A page linked just now is showing already; one that was passed is turned to.
    if (key === shown.current) return;
    shown.current = key;
    if (due && playing.get().on) go.current(due);
  }, [key, due]);
  const at = Math.floor(p.at / 5);
  useEffect(() => {
    if (here && at > 0) rememberStop(item.id, playing.get().at, playing.get().length);
  }, [here, at, item.id]);
  return null;
}
function Problem() {
  const p = playing.use();
  return p.problem ? (
    <p role="alert" className="mt-2 text-sm text-warn">
      {p.problem}
    </p>
  ) : null;
}

/** An episode's own controls. */
function Sound({ item, start }: { item: SavedItem; start: number }) {
  const p = playing.use();
  const mine = p.id === item.id;
  const at = mine ? p.at : start;
  const length = (mine && p.length) || item.length;
  const [speed, setSpeed] = useState(1);
  return (
    <div className="flex items-center gap-4 rounded-xl bg-surface p-4 shadow-1 max-sm:flex-col">
      <Thumb item={{ ...item, length: 0 }} className="size-36" />
      <div className="w-full min-w-0 flex-1">
        <input type="range" aria-label="Place in the episode" min={0} max={Math.max(1, Math.floor(length))} value={Math.floor(at)} onChange={(e) => seekSound(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
        <div className="flex justify-between text-xs tabular-nums text-ink-2">
          <span>{clock(at)}</span>
          <span>{length ? clock(length) : ""}</span>
        </div>
        <div className="mt-2 flex items-center justify-center gap-2">
          <IconButton label="Back 15 seconds" onClick={() => seekSound(at - 15)}>
            <RotateCcw size={16} aria-hidden />
          </IconButton>
          <Button variant="primary" size="lg" className="min-w-24" icon={mine && p.on ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />} onClick={() => (mine ? toggleSound() : playSound(item, start))}>
            {mine && p.on ? "Pause" : "Play"}
          </Button>
          <IconButton label="On 30 seconds" onClick={() => seekSound(at + 30)}>
            <RotateCw size={16} aria-hidden />
          </IconButton>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Speed ${speed}`}
            className="w-14 tabular-nums"
            onClick={() => {
              const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
              setSpeed(n);
              soundSpeed(n);
            }}
          >
            {speed}×
          </Button>
        </div>
      </div>
    </div>
  );
}

/** One line to write a note at this second. The second is taken when typing starts, not when it ends. */
function AddMoment({ onAdd, onLink }: { onAdd: (text: string, at: number) => Promise<void>; onLink: () => void }) {
  const p = playing.use();
  const [text, setText] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const second = at ?? Math.floor(p.at);
  return (
    <form
      className="mt-4 flex gap-2 max-sm:flex-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        void onAdd(text.trim(), second);
        setText("");
        setAt(null);
      }}
    >
      <span className="relative min-w-0 flex-1 max-sm:basis-full">
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 rounded-xs bg-accent/10 px-1.5 py-0.5 text-xs font-medium tabular-nums text-accent">{clock(second)}</span>
        <input
          aria-label={`Note at ${clock(second)}`}
          placeholder="Write a note at this moment"
          value={text}
          onChange={(e) => {
            if (!text && e.target.value) setAt(Math.floor(p.at));
            if (!e.target.value) setAt(null);
            setText(e.target.value);
          }}
          className={cx(inputClass, "h-9 pl-[74px]")}
        />
      </span>
      <Button type="submit" size="lg" className="h-9" disabled={!text.trim()}>
        Add
      </Button>
      <Button size="lg" className="h-9" icon={<Link2 size={14} aria-hidden />} onClick={onLink}>
        Link a PDF or file
      </Button>
    </form>
  );
}

function Moments({ item, nameOf, onPlay, onRemove }: { item: SavedItem; nameOf: (id: string) => string; onPlay: (m: SavedItem["marks"][number]) => void; onRemove: (id: string) => void }) {
  const p = playing.use();
  const now = p.id === item.id ? item.marks.findLast((m) => m.at <= p.at + 0.4)?.id : undefined;
  if (!item.marks.length) return <p className="mt-3 text-sm text-ink-2">Notes land on the second you write them. Link a file and its page opens by itself when the {item.kind === "podcast" ? "episode" : "video"} gets there.</p>;
  return (
    <ol className="mt-3 divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
      {item.marks.map((m) => (
        <li key={m.id} className={cx("group flex items-center gap-1 pr-2 first:rounded-t-xl last:rounded-b-xl", now === m.id && "bg-selected")}>
          <button type="button" onClick={() => onPlay(m)} className="flex min-w-0 flex-1 items-start gap-3 px-3 py-2 text-left outline-none focus-visible:shadow-focus">
            <span className="mt-px w-12 shrink-0 text-sm font-medium tabular-nums text-accent">{clock(m.at)}</span>
            <span className="min-w-0 flex-1 text-sm text-ink">
              {m.text}
              {m.fileId ? (
                <span className={cx("flex min-w-0 items-center gap-1.5 text-ink-2", m.text && "mt-0.5 text-xs")}>
                  <FileText size={13} aria-hidden className="shrink-0" />
                  <NameText name={nameOf(m.fileId)} className="min-w-0" />
                  <span className="shrink-0">page {m.page}</span>
                </span>
              ) : null}
            </span>
          </button>
          <IconButton label="Remove" size="xs" onClick={() => onRemove(m.id)}>
            <Trash2 size={12} aria-hidden />
          </IconButton>
        </li>
      ))}
    </ol>
  );
}

/** Notes and answers from the video itself. Only Google Gemini can watch a YouTube video, so it's offered with that alone. */
function VideoAi({ item, onKeep, onPlay }: { item: SavedItem; onKeep: (m: Told["moments"]) => void; onPlay: (at: number) => void }) {
  const { settings, ready } = useAi();
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<{ told: Told | null; problem: string; stop: AbortController | null }>({ told: null, problem: "", stop: null });
  const can = ready && watchesVideos(settings);
  const go = async () => {
    const stop = new AbortController();
    setState({ told: null, problem: "", stop });
    try {
      const told = await askVideo(settings, item.url, question, playing.get().length, stop.signal);
      setState({ told, problem: "", stop: null });
    } catch (e) {
      setState({ told: null, problem: stop.signal.aborted ? "" : describeError(e), stop: null });
    }
  };
  if (!can)
    return (
      <p className="mt-5 text-xs text-ink-3">
        Google Gemini can watch a public YouTube video and write notes with the seconds.{" "}
        <button type="button" className="text-accent hover:underline" onClick={chooseAi}>
          Connect it with your own free key
        </button>
      </p>
    );
  return (
    <section aria-label="Ask about this video" className="mt-5 rounded-xl bg-surface p-3 shadow-1">
      <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void go())}>
        <input aria-label="Ask about this video" placeholder="Ask about this video, or leave empty for notes" value={question} onChange={(e) => setQuestion(e.target.value)} className={cx(inputClass, "h-9 flex-1")} />
        {state.stop ? (
          <Button size="lg" className="h-9" onClick={() => state.stop?.abort()} icon={<Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />}>
            Stop
          </Button>
        ) : (
          <Button type="submit" size="lg" className="h-9" icon={<Sparkles size={14} aria-hidden />}>
            {question.trim() ? "Ask" : "Write notes"}
          </Button>
        )}
      </form>
      <p className="mt-1.5 text-xs text-ink-3">Google gets the video&apos;s address and your question. The seconds come from the AI, so press one to check it.</p>
      {state.problem ? <p role="alert" className="mt-2 text-sm text-danger">{state.problem}</p> : null}
      {state.told ? (
        <div className="mt-3">
          <p className="text-sm text-ink">{state.told.answer}</p>
          <ul className="mt-2 space-y-0.5">
            {state.told.moments.map((m) => (
              <li key={momentWords(m)}>
                <button type="button" onClick={() => onPlay(m.at)} className="flex w-full gap-3 rounded-md px-2 py-1 text-left text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
                  <span className="w-12 shrink-0 font-medium tabular-nums text-accent">{clock(m.at)}</span>
                  {m.text}
                </button>
              </li>
            ))}
          </ul>
          {state.told.moments.length ? (
            <Button size="sm" className="mt-2" onClick={() => (onKeep(state.told!.moments), setState({ told: null, problem: "", stop: null }))}>
              Add them to my notes
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
