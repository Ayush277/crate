"use client";

import { getFormat } from "@crate/file-core";
import { cx, FileTypeIcon } from "@crate/ui";
import { AppWindowMac, Calendar, Check, ChevronLeft, CircleAlert, FilePlus2, FileSpreadsheet, FileText, Folder, Inbox, NotebookPen, Presentation, Scissors, Search, Settings, Workflow, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { deskNote, listenMini, mini, widgets, type Copied, type MiniAsk, type MiniView, type Parts, type Said } from "@/lib/desktop/desk";
import { call, commandError, useOnDesktop } from "@/lib/desktop/native";
import { applyFontVars, fontVars } from "@/lib/fonts";
import { translate, type T } from "@/lib/i18n";
import { findByName, recentFiles, type Found } from "@/lib/library/find";
import { glyphExt } from "@/lib/library/glyph";
import { validateRecords, type Snapshot } from "@/lib/library/store";
import { dayKey, isDone, tasksOn, toggleDone, type Task } from "@/lib/planner/model";
import { plannerStore } from "@/lib/planner/store";
import { defaultPrefs, loadPrefs, resolveTheme, type Prefs } from "@/lib/prefs";
import { applyThemeVars, themeVars } from "@/lib/themes";

const WIDTH = { panel: 344, find: 620, shelf: 236, copies: 480 } as const;
/** How long the shelf says what happened before it goes. */
const SAID_FOR = 2600;

const pad = (n: number) => String(n).padStart(2, "0");
/** "Snip 2026-12-24 at 18.05.09", the way macOS names screenshots, so they sort by time. */
const snipName = (d: Date) => `Snip ${dayKey(d)} at ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;

interface Data {
  snap: Snapshot;
  tasks: Task[];
  prefs: Prefs;
}

async function read(): Promise<Data> {
  const [raw, tasks] = await Promise.all([
    call<{ files: unknown[]; folders: unknown[] }>("lib_snapshot").catch(() => ({ files: [], folders: [] })),
    plannerStore.allTasks().catch(() => [] as Task[]),
  ]);
  const { files, folders } = validateRecords(raw.files, raw.folders);
  return { snap: { files, folders }, tasks, prefs: loadPrefs() };
}

export function MiniWindow() {
  if (!useOnDesktop()) return <OnlyInTheApp />;
  return getCurrentWindow().label === "widgets" ? <Widgets /> : <Mini />;
}

/** The look chosen in Settings. Read again whenever the window is, as it may have changed. */
function useLook(prefs: Prefs, turn: unknown) {
  useLayoutEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const mode = resolveTheme(prefs.theme, mq.matches);
      document.documentElement.dataset.theme = mode;
      applyThemeVars(mode, themeVars(prefs.themePreset, mode, prefs.accent));
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme, prefs.themePreset, prefs.accent, turn]);
  useEffect(() => applyFontVars(fontVars({ appFont: prefs.appFont, docFont: prefs.docFont, codeFont: prefs.codeFont, textSize: prefs.textSize })), [prefs.appFont, prefs.docFont, prefs.codeFont, prefs.textSize]);
}

/** Someone found the address in a browser. */
function OnlyInTheApp() {
  return (
    <main className="grid min-h-dvh place-items-center bg-app p-6 text-center text-sm text-ink-2">
      <p>
        This is a part of Crate for Mac.{" "}
        <Link href="/download/" className="text-accent hover:underline">
          Get the Mac app
        </Link>
      </p>
    </main>
  );
}

function Mini() {
  const [view, setView] = useState<MiniView | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef("");

  const refresh = useCallback(() => read().then(setData), []);

  useEffect(() => {
    const show = (v: MiniView | null) => {
      setOver(false);
      setAdding(false);
      setSaid(null);
      setView(v);
      if (v) void refresh(); // What's known from last time shows at once; this brings it up to date.
    };
    const off = listenMini({
      view: show,
      over: setOver,
      adding: () => {
        setOver(false);
        setAdding(true);
      },
      said: (s) => {
        setAdding(false);
        setSaid(s);
        void refresh();
      },
    });
    void refresh();
    void mini.state().then((v) => v && show(v), () => undefined); // Opened before this page was ready.
    return off;
  }, [refresh]);

  const prefs = data?.prefs ?? defaultPrefs;
  useLook(prefs, view?.turn);

  // The window is as tall as what's in it. Measured as soon as it's drawn, because macOS pauses the observer
  // while the window is hidden; the observer then follows typing and turning pages.
  const dark = prefs.theme === "system" ? null : prefs.theme === "dark";
  const known = data !== null;
  useLayoutEffect(() => {
    const el = box.current;
    if (!view || !known || !el) return;
    const fit = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      const want = `${view.turn} ${height} ${dark}`;
      if (asked.current === want) return;
      asked.current = want;
      void mini.show(view.turn, WIDTH[view.mode], height, dark);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [view, known, dark]);

  const done = view?.mode === "shelf" && !!view.said;
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => void mini.hide(), SAID_FOR);
    return () => window.clearTimeout(id);
  }, [done, view?.turn]);

  useEffect(() => {
    const close = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) void mini.hide();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  if (!view || !data) return null;
  const t: T = (text, vars) => translate(prefs.language, text, vars);
  return (
    <div ref={box} key={view.turn} data-mode={view.mode} style={{ width: WIDTH[view.mode] }} className="crate-mini crate-glass text-ink">
      {view.mode === "panel" ? <Panel data={data} t={t} said={adding ? { ok: true, text: t("Adding…") } : said} setSaid={setSaid} over={over} refresh={refresh} /> : null}
      {view.mode === "find" ? <Find data={data} t={t} /> : null}
      {view.mode === "copies" ? <Copies t={t} /> : null}
      {view.mode === "shelf" ? <Shelf said={adding ? { ok: true, text: t("Adding…") } : view.said} over={over} t={t} /> : null}
    </div>
  );
}

const ask = (a: MiniAsk) => void mini.ask(a);
const open = (f: Found) => ask(f.kind === "file" ? { kind: "open", id: f.file.id } : { kind: "folder", id: f.folder.id });
const idOf = (f: Found) => (f.kind === "file" ? f.file.id : f.folder.id);

// ---- Search ----------------------------------------------------------------------------------

/** The box and the arrow keys that move through whatever is listed under it. */
function useFinder(snap: Snapshot, limit: number, recent: number) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const typed = query.trim() !== "";
  const list = typed ? findByName(snap, query, limit) : recentFiles(snap, recent);
  const chosen = Math.min(at, Math.max(0, list.length - 1));
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.length) setAt((chosen + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length);
    } else if (e.key === "Enter" && list[chosen]) {
      e.preventDefault();
      open(list[chosen]);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      setQuery("");
      setAt(0);
    }
  };
  return { query, typed, list, chosen, setAt, onKeyDown, change: (v: string) => (setQuery(v), setAt(0)) };
}
type Finder = ReturnType<typeof useFinder>;

function Box({ f, t, big }: { f: Finder; t: T; big?: boolean }) {
  return (
    <label className={cx("flex items-center gap-2.5 text-ink-2", big ? "h-[60px] px-5" : "h-10 rounded-[13px] bg-surface px-3 shadow-1")}>
      <Search size={big ? 20 : 15} aria-hidden className="shrink-0" />
      <input
        autoFocus
        role="combobox"
        aria-expanded={f.list.length > 0}
        aria-controls="found"
        aria-activedescendant={f.list[f.chosen] ? `found-${f.chosen}` : undefined}
        aria-label={t("Search your files")}
        placeholder={t("Search your files")}
        value={f.query}
        onChange={(e) => f.change(e.target.value)}
        onKeyDown={f.onKeyDown}
        spellCheck={false}
        autoComplete="off"
        className={cx("min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3", big ? "text-lg" : "text-sm")}
      />
    </label>
  );
}

function Results({ f, t, big }: { f: Finder; t: T; big?: boolean }) {
  if (!f.list.length) return <p className={cx("text-sm text-ink-2", big ? "px-5 pb-5 pt-3" : "px-2 py-3")}>{f.typed ? t("No file has that name.") : t("Files you open in Crate show here.")}</p>;
  return (
    <ul id="found" role="listbox" aria-label={f.typed ? t("Files found") : t("Recent files")} className={big ? "p-2" : undefined}>
      {f.list.map((x, i) => {
        const on = i === f.chosen;
        const name = x.kind === "file" ? x.file.name : x.folder.name;
        return (
          <li
            key={idOf(x)}
            id={`found-${i}`}
            role="option"
            aria-selected={on}
            // Moving, not entering: a list that appears under a resting pointer shouldn't change the choice.
            onMouseMove={() => on || f.setAt(i)}
            onClick={() => open(x)}
            className={cx("flex cursor-default items-center gap-2.5 rounded-[11px] px-2", big ? "h-11" : "h-9", on && "bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]")}
          >
            <span className="grid w-6 shrink-0 place-items-center">
              {x.kind === "file" ? <FileTypeIcon ext={glyphExt(x.file.name, x.file.formatId)} family={getFormat(x.file.formatId).family} size={big ? 24 : 20} /> : <Folder size={18} aria-hidden className="crate-duo text-accent" />}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
            <span className="max-w-[38%] shrink-0 truncate text-xs text-ink-3">{x.where || (x.kind === "folder" ? t("Folder") : "")}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Find({ data, t }: { data: Data; t: T }) {
  const f = useFinder(data.snap, 8, 5);
  return (
    <>
      <Box f={f} t={t} big />
      <div className="border-t border-line-subtle">
        {f.typed ? null : f.list.length ? <Heading className="px-5 pt-3">{t("Recent files")}</Heading> : null}
        <Results f={f} t={t} big />
      </div>
    </>
  );
}

// ---- What was copied -------------------------------------------------------------------------

function Copies({ t }: { t: T }) {
  const [all, setAll] = useState<Copied[] | null>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const chosenRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    void mini.copies().then(setAll, () => setAll([]));
  }, []);
  const q = query.trim().toLowerCase();
  const list = (all ?? []).filter((c) => !q || c.text?.toLowerCase().includes(q));
  const chosen = Math.min(at, Math.max(0, list.length - 1));
  useEffect(() => chosenRow.current?.scrollIntoView({ block: "nearest" }), [chosen]);
  const use = (c: Copied | undefined) => {
    if (c) void mini.useCopy(c.id).catch(() => mini.copies().then(setAll, () => undefined));
  };
  if (!all) return <div className="h-[60px]" />;
  return (
    <>
      <label className="flex h-[52px] items-center gap-2.5 px-4 text-ink-2">
        <Search size={17} aria-hidden className="shrink-0" />
        <input
          autoFocus
          aria-label={t("Search what you copied")}
          placeholder={t("Search what you copied")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if ((e.key === "ArrowDown" || e.key === "ArrowUp") && list.length) {
              e.preventDefault();
              setAt((chosen + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              use(list[chosen]);
            }
          }}
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-md text-ink outline-none placeholder:text-ink-3"
        />
      </label>
      <div className="border-t border-line-subtle">
        {list.length ? (
          <ul role="listbox" aria-label={t("Copied lately")} className="max-h-[380px] overflow-y-auto p-2">
            {list.map((c, i) => (
              <li
                key={c.id}
                ref={i === chosen ? chosenRow : undefined}
                role="option"
                aria-selected={i === chosen}
                onMouseMove={() => i === chosen || setAt(i)}
                onClick={() => use(c)}
                className={cx("flex min-h-10 cursor-default items-center gap-3 rounded-[11px] px-3 py-2", i === chosen && "bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]")}
              >
                {c.text === null ? <Shot id={c.id} label={t("Picture")} /> : <span className="line-clamp-2 min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">{c.text}</span>}
                <span className="ml-auto shrink-0 text-xs tabular-nums text-ink-3">{new Date(c.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-ink-2">{q ? t("Nothing you copied has those words.") : t("Text and pictures you copy show here. If none do, allow Crate in System Settings, Privacy & Security, Paste from Other Apps.")}</p>
        )}
        {all.length ? (
          <div className="flex items-center justify-between border-t border-line-subtle px-4 py-2 text-xs text-ink-2">
            <span>{t("Press ↩, then ⌘V where you want it.")}</span>
            <button type="button" onClick={() => void mini.clearCopies().then(() => setAll([]))} className="rounded-[8px] px-2 py-1 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
              {t("Clear all")}
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}

function Shot({ id, label }: { id: number; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    void mini.picture(id).then((bytes) => {
      if (gone) return;
      url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
      setSrc(url);
    }, () => undefined);
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return src ? <img src={src} alt={label} className="h-16 max-w-[300px] rounded-[8px] object-contain" /> : <span className="h-16 text-sm">{label}</span>;
}

// ---- Widgets on the desktop ------------------------------------------------------------------

function Widgets() {
  const [data, setData] = useState<Data | null>(null);
  const [parts, setParts] = useState<Parts | null>(null);
  const [turn, setTurn] = useState(0);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const refresh = useCallback(
    () =>
      Promise.all([read(), widgets.parts()]).then(([d, p]) => {
        setData(d);
        setParts(p);
        setTurn((n) => n + 1);
      }),
    [],
  );
  useEffect(() => {
    void refresh();
    const off = widgets.onChange(() => void refresh());
    // A new day brings new tasks, even if nothing else happens.
    let day = dayKey(new Date());
    const id = window.setInterval(() => {
      if (dayKey(new Date()) === day) return;
      day = dayKey(new Date());
      void refresh();
    }, 60_000);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [refresh]);
  const prefs = data?.prefs ?? defaultPrefs;
  useLook(prefs, turn);
  const dark = prefs.theme === "system" ? null : prefs.theme === "dark";
  const known = data !== null && parts !== null;
  useLayoutEffect(() => {
    const el = box.current;
    if (!known || !el) return;
    let was = 0;
    const fit = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (height === was) return;
      was = height;
      void widgets.fit(height, dark);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [known, dark]);

  if (!data || !parts) return null;
  const t: T = (text, vars) => translate(prefs.language, text, vars);
  const today = dayKey(new Date());
  const note = parts.note ? deskNote() : null;
  const recent = parts.recent ? recentFiles(data.snap, 4) : [];
  return (
    <div ref={box} data-mode="widgets" className="crate-mini crate-glass w-full p-3 text-ink">
      <header data-tauri-drag-region className="flex cursor-grab items-baseline justify-between px-2 pb-1 pt-0.5">
        <h1 data-tauri-drag-region className="text-md font-semibold">
          {new Date().toLocaleDateString(undefined, { weekday: "long" })}
        </h1>
        <span data-tauri-drag-region className="text-xs text-ink-2">
          {new Date().toLocaleDateString(undefined, { day: "numeric", month: "long" })}
        </span>
      </header>
      {parts.today ? (
        tasksOn(data.tasks, today).length ? (
          <Today key={today} data={data} t={t} refresh={refresh} fail={() => setFailed(true)} />
        ) : (
          <p className="mt-2 border-t border-line-subtle px-2 pb-1 pt-3 text-sm text-ink-2">{t("Nothing planned for today.")}</p>
        )
      ) : null}
      {failed ? <SaidLine said={{ ok: false, text: t("That couldn't be saved on this device.") }} className="px-2 py-2" /> : null}
      {note ? (
        <section className="mt-2 border-t border-line-subtle pt-2">
          <button type="button" onClick={() => ask({ kind: "open", id: note.id })} className="block w-full rounded-[10px] px-2 py-1 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
            <span className="block truncate text-xs font-medium text-ink-2">{note.name}</span>
            <span className="mt-1 line-clamp-[8] whitespace-pre-wrap break-words text-sm leading-relaxed">{note.text || t("This note is empty.")}</span>
          </button>
        </section>
      ) : null}
      {recent.length ? (
        <section className="mt-2 border-t border-line-subtle pt-2">
          <Heading className="px-2 pb-1 pt-1">{t("Recent files")}</Heading>
          <ul>
            {recent.map((f) => (
              <li key={idOf(f)}>
                <button type="button" onClick={() => open(f)} className="flex h-9 w-full items-center gap-2.5 rounded-[10px] px-2 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
                  {f.kind === "file" ? <FileTypeIcon ext={glyphExt(f.file.name, f.file.formatId)} family={getFormat(f.file.formatId).family} size={20} /> : <Folder size={18} aria-hidden className="crate-duo text-accent" />}
                  <span className="min-w-0 flex-1 truncate text-sm">{f.kind === "file" ? f.file.name : f.folder.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

// ---- The menu bar panel ----------------------------------------------------------------------

const NEW: { what: string; label: string; icon: LucideIcon }[] = [
  { what: "document", label: "Document", icon: FileText },
  { what: "spreadsheet", label: "Spreadsheet", icon: FileSpreadsheet },
  { what: "presentation", label: "Presentation", icon: Presentation },
  { what: "organizer", label: "Organizer", icon: Calendar },
  { what: "canvas", label: "Canvas", icon: Workflow },
  { what: "markdown", label: "Markdown file", icon: NotebookPen },
];

function Heading({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx("text-xs font-medium text-ink-2", className)}>{children}</h2>;
}

function Tile({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex h-[62px] flex-1 flex-col items-center justify-center gap-1.5 rounded-[14px] bg-surface text-xs font-medium shadow-1 outline-none transition-colors hover:bg-hover focus-visible:shadow-focus">
      <Icon size={17} aria-hidden className="crate-duo text-ink-2 transition-colors group-hover:text-accent" />
      {label}
    </button>
  );
}

function Panel({ data, t, said, setSaid, over, refresh }: { data: Data; t: T; said: Said | null; setSaid: (s: Said | null) => void; over: boolean; refresh: () => Promise<void> }) {
  const f = useFinder(data.snap, 7, 4);
  const [page, setPage] = useState<"home" | "new" | "note">("home");
  const [note, setNote] = useState("");

  const snip = () =>
    void mini.snip(snipName(new Date())).catch((e: unknown) => {
      const why = commandError(e).message;
      setSaid({ ok: false, text: why === "permission" ? t("macOS needs your permission first: System Settings, Privacy & Security, Screen Recording. Turn on Crate, then open it again.") : why });
    });
  const keep = () => {
    if (!note.trim()) return;
    ask({ kind: "note", text: note });
    setNote("");
    setPage("home");
  };

  if (over) return <DropHere over t={t} className="m-3 h-40 flex-col text-center" />;
  if (page !== "home")
    return (
      <div className="p-3">
        <div className="mb-2 flex items-center gap-1">
          <button type="button" aria-label={t("Back")} onClick={() => setPage("home")} className="grid size-8 place-items-center rounded-[10px] text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
            <ChevronLeft size={17} aria-hidden />
          </button>
          <h2 className="text-sm font-semibold">{page === "new" ? t("New file") : t("Quick note")}</h2>
        </div>
        {page === "new" ? (
          <div className="grid grid-cols-3 gap-2">
            {NEW.map((n) => (
              <Tile key={n.what} icon={n.icon} label={t(n.label)} onClick={() => ask({ kind: "new", what: n.what })} />
            ))}
          </div>
        ) : (
          <>
            <textarea
              autoFocus
              aria-label={t("Quick note")}
              placeholder={t("Write something. The first line becomes its name.")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.metaKey) keep();
                else if (e.key === "Escape") {
                  e.preventDefault();
                  setPage("home"); // Still there on coming back to it.
                }
              }}
              className="block h-36 w-full resize-none rounded-[13px] bg-surface p-3 text-sm leading-relaxed shadow-1 outline-none placeholder:text-ink-3"
            />
            <button type="button" disabled={!note.trim()} onClick={keep} className="mt-2 h-9 w-full rounded-[13px] bg-accent text-sm font-medium text-accent-ink outline-none transition-opacity focus-visible:shadow-focus disabled:opacity-50">
              {t("Save to Crate")} <span aria-hidden className="ml-1 opacity-70">⌘↩</span>
            </button>
          </>
        )}
      </div>
    );

  return (
    <div className="p-3">
      <Box f={f} t={t} />
      {said ? <SaidLine said={said} className="mt-2 rounded-[13px] bg-surface px-3 py-2.5 shadow-1" /> : null}
      <div className="mt-2">
        {!f.typed && f.list.length ? <Heading className="px-2 pb-1 pt-1.5">{t("Recent files")}</Heading> : null}
        <Results f={f} t={t} />
      </div>
      {f.typed ? null : (
        <>
          <Today data={data} t={t} refresh={refresh} fail={() => setSaid({ ok: false, text: t("That couldn't be saved on this device.") })} />
          <div className="mt-3 flex gap-2">
            <Tile icon={FilePlus2} label={t("New")} onClick={() => setPage("new")} />
            <Tile icon={NotebookPen} label={t("Note")} onClick={() => setPage("note")} />
            <Tile icon={Scissors} label={t("Snip")} onClick={snip} />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <Foot icon={AppWindowMac} label={t("Open Crate")} onClick={() => ask({ kind: "go", place: "home" })} />
            <Foot icon={Settings} label={t("Settings")} onClick={() => ask({ kind: "go", place: "menubar" })} />
          </div>
        </>
      )}
    </div>
  );
}

function Foot({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-xs text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
      <Icon size={14} aria-hidden />
      {label}
    </button>
  );
}

const TODAY = 4;

function Today({ data, t, refresh, fail }: { data: Data; t: T; refresh: () => Promise<void>; fail: () => void }) {
  const today = dayKey(new Date());
  // Ticked ones stay where they are until the panel is opened again.
  const [order] = useState(() => tasksOn(data.tasks, today).map((x) => x.id));
  const all = tasksOn(data.tasks, today).sort((a, b) => place(order, a.id) - place(order, b.id));
  if (!all.length) return null;
  const tick = async (task: Task) => {
    try {
      await plannerStore.putTask(toggleDone(task, today));
      ask({ kind: "planner" });
    } catch {
      fail();
    }
    await refresh();
  };
  const more = all.length - TODAY;
  return (
    <section className="mt-2 border-t border-line-subtle pt-2">
      <Heading className="px-2 pb-1 pt-1">{t("Today")}</Heading>
      <ul>
        {all.slice(0, TODAY).map((task) => {
          const done = isDone(task, today);
          return (
            <li key={task.id}>
              <button type="button" role="checkbox" aria-checked={done} onClick={() => void tick(task)} className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
                <span className={cx("grid size-[17px] shrink-0 place-items-center rounded-[6px] border transition-colors", done ? "border-accent bg-accent text-accent-ink" : "border-line-strong")}>{done ? <Check size={12} strokeWidth={3} aria-hidden /> : null}</span>
                <span className={cx("min-w-0 flex-1 truncate text-sm", done && "text-ink-3 line-through")}>{task.title}</span>
                {task.time ? <span className="shrink-0 text-xs tabular-nums text-ink-3">{task.time}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <button type="button" onClick={() => ask({ kind: "go", place: "planner" })} className="h-7 rounded-[10px] px-2 text-xs text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus">
          {t("{n} more in the Planner", { n: more })}
        </button>
      ) : null}
    </section>
  );
}
const place = (order: string[], id: string) => (order.includes(id) ? order.indexOf(id) : order.length);

// ---- The drop shelf --------------------------------------------------------------------------

function SaidLine({ said, className }: { said: Said; className?: string }) {
  const Icon = said.ok ? Check : CircleAlert;
  return (
    <p role="status" className={cx("flex items-start gap-2 text-sm", className)}>
      <Icon size={16} aria-hidden className={cx("mt-0.5 shrink-0", said.ok ? "text-ok" : "text-warn")} />
      <span className="min-w-0 break-words">{said.text}</span>
    </p>
  );
}

function DropHere({ over, t, className }: { over: boolean; t: T; className?: string }) {
  return (
    <div className={cx("flex items-center justify-center gap-3 rounded-[13px] border border-dashed transition-colors", over ? "border-accent bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]" : "border-line-strong", className)}>
      <Inbox size={22} aria-hidden className={cx("crate-duo shrink-0 transition-colors", over ? "text-accent" : "text-ink-2")} />
      <span className="text-sm font-medium leading-snug">{over ? t("Let go to keep it") : t("Drop here to keep in Crate")}</span>
    </div>
  );
}

function Shelf({ said, over, t }: { said: Said | null; over: boolean; t: T }) {
  return said ? <SaidLine said={said} className="p-4" /> : <DropHere over={over} t={t} className="m-2 h-[92px] px-4" />;
}
