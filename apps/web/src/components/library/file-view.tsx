"use client";

import { useAccount } from "@/components/account/account-context";
import { SignUpPrompt } from "@/components/account/sign-up-wall";
import { guestMayOpen } from "@/lib/account/guest";
import { formatBytes, getFormat, isAvailable, type FileRecord } from "@crate/file-core";
import { Button, cx, EmptyState, FileTypeIcon, IconButton, Kbd, Menu, MenuContent, MenuItem, MenuTrigger, Segmented, Tooltip } from "@crate/ui";
import { canAnnotate, canToggleEdit, canView, FileViewer, viewOnly } from "@/components/viewers/viewer";
import { QuietView, Reader, readerKind, type Neighbours } from "@/components/reader/reader";
import { ArrowRightLeft, BookOpen, ChevronDown, ChevronRight, ChevronUp, Columns2, Download, Expand, Eye, FileQuestion, Highlighter, Layers, Loader2, Maximize2, Link2, MessagesSquare, MessageSquareText, Minimize2, MoreHorizontal, PanelRight, Pencil, RotateCcw, Star, Radio, Waypoints } from "lucide-react";
import { useHandheld } from "@/lib/handheld";
import { canFullscreen, isFullscreen, leaveFullscreen, toggleFullscreen } from "@/lib/fullscreen";
import { extractable } from "@/lib/search/extract";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SaveSlot } from "@/components/editors/save-spot";
import { fileActive, fileLive, folderMap, folderPath } from "@/lib/library/ops";
import { startFocus } from "@/lib/focus";
import { fileHref, folderHref, hrefParam, takeFresh } from "@/lib/places";
import { readLeft, saveLeft } from "@/lib/left-at";
import { useShell } from "@/components/shell/shell-context";
import { ComingLater } from "@/components/shell/page";
import { Inspector } from "./inspector";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";
import { LiveBar } from "@/components/live/live-bar";
import { liveKind } from "@/components/live/live-kind";
import { useRoom } from "@/components/live/use-room";
import { useLiveFiles } from "@/lib/live/rooms";
import { AssistantPane } from "@/components/assistant/assistant-pane";
import { canConvert } from "@/lib/convert/convert";
import { OriginalButton } from "@/components/desktop/original-button";
import { placeWords, useOnDesktop } from "@/lib/desktop/native";
import { glyphExt } from "@/lib/library/glyph";
import { LayoutToggle, parseWith, SplitPane, SplitPicker, splitHref } from "./split-view";

/** A file's own page: the viewer for formats that have one, otherwise an honest placeholder, plus details. */

/** Formats that open straight into their editor, like a writing app. */
const TYPE_FIRST = new Set(["txt", "md", "log", "canvas"]);

/** Files you work in rather than read, and sound: on a phone these open with their tools as usual. */
const HANDS_ON = new Set(["canvas", "plan", "cratelock", "zip", "mp3", "wav", "ogg", "m4a", "weba"]);

/** Files whose tools were brought back on this visit; they stay that way until Full screen is pressed. */
const withTools = new Set<string>();

const wideQuery = "(min-width: 768px)";
const onWide = (fn: () => void) => {
  const mq = window.matchMedia(wideQuery);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
};

export function FileView() {
  const { href, prefs, setPrefs, mac, focus, setFocus, reading, setReading, navigate } = useShell();
  const [picking, setPicking] = useState(false);
  const [layout, setLayout] = useState<"columns" | "rows">("columns");
  const [full, setFull] = useState(false);
  // Where the editor puts “Saved”: beside the name, which a phone doesn't show here.
  const [saveSlot, setSaveSlot] = useState<HTMLElement | null>(null);
  const wide = useSyncExternalStore(onWide, () => window.matchMedia(wideQuery).matches, () => true);
  useEffect(() => {
    const sync = () => setFull(isFullscreen());
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const { snapshot, status, download, setStarred, restore, markOpened } = useLibrary();
  const ui = useLibraryUI();
  const { guest } = useAccount();
  const id = hrefParam(href, "id");
  const file = snapshot.files.find((f) => f.id === id);
  const liveRec = useLiveFiles().find((r) => r.fileId === id && file?.trashedAt === null);
  const room = useRoom(liveRec);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  // Edit mode belongs to one file. Text and Markdown open ready to type; other files open to view until
  // you choose Edit, and then open in Edit again next time.
  const [modeFor, setModeFor] = useState<{ id: string; mode: "view" | "edit" } | null>(null);
  const startsEditing = useRef<string | null>(null);
  useEffect(() => {
    if (!id) return;
    // A new file opens to type in; any other opens the way it was left.
    const fresh = takeFresh(id);
    const before = readLeft(id);
    const left = fresh ? true : before.edit;
    startsEditing.current = fresh || before.edit || before.editor ? id : null;
    if (left !== undefined) setModeFor({ id, mode: left ? "edit" : "view" }); // eslint-disable-line react-hooks/set-state-in-effect
  }, [id]);
  const editingId = file && (modeFor?.id === file.id ? modeFor.mode === "edit" : TYPE_FIRST.has(file.formatId)) ? file.id : null;

  // On a phone a file opens as just the file, filling the screen; its button brings the tools back.
  const handheld = useHandheld();
  const settled = useRef<string | null>(null);
  const read = useRef<string | null>(null);
  useEffect(() => {
    if (!file || status.state === "loading" || settled.current === file.id) return;
    settled.current = file.id;
    if (!handheld || !prefs.phoneRead) return;
    const tools = withTools.has(file.id) || startsEditing.current === file.id || HANDS_ON.has(file.formatId) || !canView(file) || file.trashedAt !== null || !!liveRec || parseWith(hrefParam(href, "with")).length > 0 || (guest && !guestMayOpen(file.id));
    setReading(!tools);
  }, [file, status.state, handheld, prefs.phoneRead, liveRec, href, guest, setReading]);
  useEffect(() => {
    if (id && reading) withTools.delete(id);
    else if (id && read.current === id) withTools.add(id);
    read.current = reading ? (id ?? null) : null;
  }, [reading, id]);

  // Files beside this one that read mode can show, for "next" and "previous".
  const neighbours = useMemo<Neighbours>(() => {
    const kind = file ? readerKind(file) : null;
    const open = (f: FileRecord) => navigate(fileHref(f.id));
    if (!file || !kind) return { prev: null, next: null, open };
    const near = snapshot.files
      .filter((f) => f.folderId === file.folderId && fileActive(fm, f) && canView(f) && (kind === "image") === (readerKind(f) === "image") && readerKind(f) !== null)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const at = near.findIndex((f) => f.id === file.id);
    return { prev: near[at - 1] ?? null, next: at < 0 ? null : (near[at + 1] ?? null), open };
  }, [file, snapshot.files, fm, navigate]);

  // Files read mode can't show (sheets, slides, sound) fill the screen with their own tools instead.
  const plainRead = reading && !!file && readerKind(file) === null;
  const quiet = plainRead && handheld;
  useEffect(() => {
    if (!plainRead || handheld) return;
    setReading(false);
    setFocus(true);
    if (canFullscreen() && !isFullscreen()) void toggleFullscreen().catch(() => undefined);
  }, [plainRead, handheld, setReading, setFocus]);
  // Leaving focus gives the browser window back.
  const wasFocus = useRef(false);
  useEffect(() => {
    if (wasFocus.current && !focus && !reading && isFullscreen()) void leaveFullscreen();
    wasFocus.current = focus;
  }, [focus, reading]);

  // Opening the page counts as opening the file (once per visit).
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (file && marked.current !== file.id && file.trashedAt === null) {
      marked.current = file.id;
      if (!file.openedAt || Date.now() - file.openedAt > 2000) void markOpened(file);
    }
  }, [file, markOpened]);

  if (status.state === "loading") {
    return (
      <p className="flex items-center gap-2 p-8 text-sm text-ink-3" role="status">
        <Loader2 size={16} aria-hidden className="animate-spin motion-reduce:animate-none" />
        Opening…
      </p>
    );
  }

  if (!file) {
    return (
      <div className="mx-auto max-w-[1080px] px-4 py-8 md:px-8">
        <EmptyState
          icon={<FileQuestion size={18} aria-hidden />}
          title="This file isn't in your library"
          actions={
            <Link href="/app/library/" className="text-sm font-medium text-accent hover:underline">
              Go to Library
            </Link>
          }
        >
          It may have been deleted forever, or it was added in another browser. Crate keeps files on the device where you added them.
        </EmptyState>
      </div>
    );
  }

  // Guests open two files; the next one asks them to sign up (decision 0073).
  if (guest && file.trashedAt === null && !guestMayOpen(file.id)) {
    return (
      <div className="mx-auto mt-10 max-w-[480px] rounded-lg bg-raised p-6 shadow-1">
        <p className="mb-4 truncate text-sm text-ink-3">{file.name}</p>
        <SignUpPrompt feature="files" />
      </div>
    );
  }

  const live = fileLive(fm, file);
  const path = folderPath(fm, file.folderId);
  const item = { type: "file" as const, file };
  const viewable = canView(file);
  const withIds = parseWith(hrefParam(href, "with"));
  const beside = withIds.map((wid) => snapshot.files.find((f) => f.id === wid)).filter((f): f is NonNullable<typeof f> => !!f && canView(f));
  const setBeside = (ids: string[]) => navigate(splitHref(file.id, ids));
  // The top section can be folded away for every file; a slim bar keeps the name and a way back.
  // Focus mode and a hidden file bar both leave one slim line, and the file runs edge to edge.
  const inReader = reading && viewable && readerKind(file) !== null;
  const bare = inReader || (quiet && viewable);
  const header = !bare && ((prefs.fileHeader && !focus) || !viewable);
  const readButton = !viewable ? null : readerKind(file) ? (
    <Tooltip content="Fill the screen with just the page: read aloud, page colour, text size" shortcut={shortcutKeys(getShortcut("readMode"), mac)}>
      <Button size="sm" variant="ghost" icon={<BookOpen size={14} aria-hidden />} onClick={() => setReading(true)}>
        {readerKind(file) === "image" || handheld ? "Full screen" : "Read"}
      </Button>
    </Tooltip>
  ) : (canFullscreen() || handheld) && !focus ? (
    <Tooltip content="Fill the screen with this file" shortcut={shortcutKeys(getShortcut("readMode"), mac)}>
      <Button size="sm" variant="ghost" icon={<Expand size={14} aria-hidden />} onClick={() => setReading(true)}>
        Full screen
      </Button>
    </Tooltip>
  ) : null;
  const setMode = (mode: "view" | "edit") => {
    setModeFor({ id: file.id, mode });
    saveLeft(file.id, { edit: mode === "edit" });
  };
  const modeToggle = (
    <Segmented
      label="Mode"
      tone="accent"
      value={editingId === file.id ? "edit" : "view"}
      onValueChange={(v) => setMode(v === "edit" ? "edit" : "view")}
      options={[
        { value: "view", label: "View", icon: <Eye size={14} aria-hidden /> },
        canAnnotate(file) ? { value: "edit", label: "Annotate", icon: <Highlighter size={14} aria-hidden /> } : { value: "edit", label: "Edit", icon: <Pencil size={14} aria-hidden /> },
      ]}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col overflow-auto">
        {header || bare ? null : (
          <div className="flex min-h-10 shrink-0 items-center gap-2 border-b border-line-subtle bg-app px-2 py-1">
            <Tooltip content={focus ? "Leave focus and show the file bar" : "Show the file bar (name, location and actions)"}>
              <button
                type="button"
                onClick={() => {
                  if (focus) setFocus(false);
                  setPrefs({ fileHeader: true });
                }}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-1 text-xs text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus"
              >
                <ChevronDown size={14} aria-hidden className="shrink-0" />
                <span className="truncate font-medium">{file.name}</span>
              </button>
            </Tooltip>
            <span ref={setSaveSlot} className="flex shrink-0 items-center empty:hidden max-md:hidden" />
            <div className="ml-auto flex items-center gap-1">
              {live && canToggleEdit(file) ? modeToggle : null}
              {readButton}
              {focus ? (
                <>
                  {canFullscreen() ? (
                    <IconButton label={full ? "Leave full screen" : "Fill the screen"} size="sm" aria-pressed={full} onClick={() => void toggleFullscreen().catch(() => undefined)}>
                      <Expand size={14} aria-hidden />
                    </IconButton>
                  ) : null}
                  <Button size="sm" variant="ghost" icon={<Minimize2 size={14} aria-hidden />} onClick={() => setFocus(false)}>
                    Exit focus <Kbd keys={["Esc"]} />
                  </Button>
                </>
              ) : (
                <Tooltip content="Focus: hide everything but this file">
                  <IconButton label="Focus" size="sm" onClick={() => startFocus(file, null)}>
                    <Maximize2 size={14} aria-hidden />
                  </IconButton>
                </Tooltip>
              )}
            </div>
          </div>
        )}
        {header ? (
          <div className={cx("w-full", viewable ? "px-3 py-2 md:px-4" : "mx-auto max-w-[1080px] px-4 pb-6 pt-5 md:px-8")}>
            <div className={cx("flex items-center justify-between gap-x-4 gap-y-3", viewable ? "min-w-0" : "mb-6 flex-wrap")}>
              {/* On a phone the name is already in the top bar and the tab. */}
              <div className={cx("flex min-w-0 items-center", viewable ? "gap-2.5 max-md:hidden" : "gap-3")}>
                <span className={cx("grid shrink-0 place-items-center", viewable ? "size-8" : "size-12")}>
                  <FileTypeIcon ext={glyphExt(file.name, file.formatId)} family={getFormat(file.formatId).family} size={viewable ? 30 : 46} />
                </span>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <h2 className={cx("min-w-0 truncate font-semibold text-ink", viewable ? "text-sm leading-[1.25] tracking-[-0.01em]" : "text-lg tracking-[-0.02em]")} title={file.name}>
                      {file.name}
                    </h2>
                    <span ref={setSaveSlot} className="flex h-4 shrink-0 items-center empty:hidden" />
                  </div>
                  <p className={cx("flex min-w-0 items-center gap-x-1.5 text-xs text-ink-3", viewable ? "overflow-hidden whitespace-nowrap leading-[1.35]" : "mt-0.5 flex-wrap")}>
                    <span className={cx("flex items-center gap-1", focus && "hidden")}>
                      {[{ label: "Library", href: "/app/library/" }, ...path.map((f) => ({ label: f.name, href: folderHref(f.id) }))].map((c, i) => (
                        <span key={c.href} className="flex items-center gap-1">
                          {i > 0 ? <ChevronRight size={11} aria-hidden /> : null}
                          <Link href={c.href} className="rounded-xs hover:text-ink hover:underline focus-visible:shadow-focus focus-visible:outline-none">
                            {c.label}
                          </Link>
                        </span>
                      ))}
                    </span>
                    <span aria-hidden>·</span>
                    <span className="font-mono uppercase">{glyphExt(file.name, file.formatId)}</span>
                    <span aria-hidden>·</span>
                    <span>{formatBytes(file.size)}</span>
                    <span aria-hidden>·</span>
                    <span>Edited {ago(file.modifiedAt)}</span>
                  </p>
                </div>
              </div>
              <div className="crate-actions flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto [scrollbar-width:none] max-md:w-full [&>*]:shrink-0">
                {live ? (
                  <>
                    {canToggleEdit(file) ? (
                      modeToggle
                    ) : viewOnly(file) ? (
                      <Tooltip content="Crate can show this kind of file but not change it. Download it to edit it in another app.">
                        <span tabIndex={0} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sunken px-2.5 text-xs text-ink-3 outline-none focus-visible:shadow-focus">
                          <Eye size={14} aria-hidden /> View only
                        </span>
                      </Tooltip>
                    ) : null}
                    {readButton}
                    {liveRec ? (
                      <Button size="sm" variant="ghost" aria-pressed className="!bg-accent/10 !text-accent" icon={<Radio size={14} aria-hidden />} onClick={() => ui.openLive(file)}>
                        Live
                      </Button>
                    ) : null}
                    {beside.length ? (
                      <>
                        <Button size="sm" variant="ghost" aria-pressed icon={<Columns2 size={14} aria-hidden />} onClick={() => setPicking(true)}>
                          Side by side ({beside.length + 1})
                        </Button>
                        <LayoutToggle value={layout} onChange={setLayout} />
                      </>
                    ) : null}
                    <span aria-hidden className="mx-1 h-5 w-px bg-line-subtle" />
                    <Tooltip content={file.starred ? "Starred" : "Star"}>
                      <IconButton label={file.starred ? "Starred" : "Star"} size="sm" className="max-md:hidden" aria-pressed={file.starred} onClick={() => void setStarred([file], !file.starred)}>
                        <Star size={15} aria-hidden className={file.starred ? "fill-current text-warn" : undefined} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip content="Make a link to this file: view or edit together, with an end date and a password if you like">
                      <Button size="sm" variant="ghost" icon={<Link2 size={14} aria-hidden />} onClick={() => ui.openShare(file)}>
                        <span className="max-md:sr-only">Share</span>
                      </Button>
                    </Tooltip>
                    <OriginalButton key={file.id} file={file} />
                    <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
                      <span className="max-md:sr-only">Download</span>
                    </Button>
                  </>
                ) : (
                  <Button size="sm" icon={<RotateCcw size={14} aria-hidden />} onClick={() => void restore([item])}>
                    Restore from Trash
                  </Button>
                )}
                {viewable ? <span aria-hidden className="mx-1 h-5 w-px bg-line-subtle" /> : null}
                {viewable ? (
                  <Tooltip content={focus ? "Leave focus mode" : "Focus: hide everything but this file"}>
                    <IconButton label="Focus" size="sm" className="max-md:hidden" aria-pressed={focus} onClick={() => (focus ? setFocus(false) : startFocus(file, null))}>
                      {focus ? <Minimize2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />}
                    </IconButton>
                  </Tooltip>
                ) : null}
                {viewable ? (
                  <Tooltip content={prefs.assistant ? "Close the assistant" : "Work with an AI assistant beside this file (copy and paste; nothing is sent)"}>
                    <IconButton label="Assistant" size="sm" className="max-md:hidden" aria-pressed={prefs.assistant} onClick={() => setPrefs({ assistant: !prefs.assistant, ...(prefs.assistant ? {} : { inspector: false }) })}>
                      <MessagesSquare size={15} aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : null}
                {focus ? null : (
                  <Tooltip content={prefs.inspector ? "Hide details" : "Show details"} shortcut={shortcutKeys(getShortcut("toggleInspector"), mac)}>
                    <IconButton label={prefs.inspector ? "Hide details" : "Details"} size="sm" className="max-lg:hidden" aria-pressed={prefs.inspector} onClick={() => setPrefs({ inspector: !prefs.inspector, assistant: false })}>
                      <PanelRight size={15} aria-hidden />
                    </IconButton>
                  </Tooltip>
                )}
                {focus && canFullscreen() ? (
                  <Tooltip content={full ? "Leave full screen" : "Fill the screen"}>
                    <IconButton label="Full screen" size="sm" aria-pressed={full} onClick={() => void toggleFullscreen().catch(() => undefined)}>
                      <Expand size={15} aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : null}
                {live ? (
                  <Menu>
                    <Tooltip content="More: convert, edit together, side by side, ask">
                      <MenuTrigger asChild>
                        <IconButton label="More actions" size="sm">
                          <MoreHorizontal size={15} aria-hidden />
                        </IconButton>
                      </MenuTrigger>
                    </Tooltip>
                    <MenuContent align="end">
                      {/* On a phone these leave the bar for this menu. */}
                      <MenuItem className="md:hidden" icon={<Star size={14} />} onSelect={() => void setStarred([file], !file.starred)}>
                        {file.starred ? "Remove star" : "Star"}
                      </MenuItem>
                      {viewable ? (
                        <MenuItem className="md:hidden" icon={<Maximize2 size={14} />} onSelect={() => (focus ? setFocus(false) : startFocus(file, null))}>
                          {focus ? "Leave focus" : "Focus on this file"}
                        </MenuItem>
                      ) : null}
                      {canConvert(file) ? (
                        <MenuItem icon={<ArrowRightLeft size={14} />} onSelect={() => ui.openConvert([file])}>
                          Convert…
                        </MenuItem>
                      ) : null}
                      {file.formatId === "pdf" ? (
                        <MenuItem icon={<Layers size={14} />} onSelect={() => ui.openPdfTools(file)}>
                          PDF tools…
                        </MenuItem>
                      ) : null}
                      {liveKind(file) ? (
                        <MenuItem icon={<Radio size={14} />} onSelect={() => ui.openLive(file)}>
                          {liveRec ? "Live session…" : "Edit together live…"}
                        </MenuItem>
                      ) : null}
                      {viewable ? (
                        <MenuItem icon={<Columns2 size={14} />} onSelect={() => setPicking(true)}>
                          Side by side…
                        </MenuItem>
                      ) : null}
                      {extractable(file) ? (
                        <MenuItem icon={<MessageSquareText size={14} />} onSelect={() => navigate(`/app/ask/?file=${encodeURIComponent(file.id)}`)}>
                          Ask about this file
                        </MenuItem>
                      ) : null}
                      <MenuItem icon={<Waypoints size={14} />} onSelect={() => navigate(`/app/graph/?file=${encodeURIComponent(file.id)}`)}>
                        Show in graph
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                ) : null}
                {viewable ? (
                  <Tooltip content="Hide this bar to give the file more room (for every file)">
                    <IconButton label="Hide file bar" size="sm" className="max-md:hidden" onClick={() => setPrefs({ fileHeader: false })}>
                      <ChevronUp size={15} aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : null}
              </div>
            </div>
            {!live ? (
              <p role="note" className={cx("rounded-sm border border-line bg-sunken px-3 py-2 text-sm text-ink-2", viewable ? "mt-3" : "mb-4")}>
                This file is in the Trash.
              </p>
            ) : null}
            {viewable ? null : <PreviewPlaceholder file={file} />}
          </div>
        ) : null}
        {viewable ? (
          <div className={cx("crate-solid flex min-h-0 flex-1", beside.length > 0 && !bare && "gap-px bg-line-subtle", header && viewable && "border-t border-line-subtle", layout === "rows" || beside.length === 0 || bare ? "flex-col" : "max-md:flex-col")}>
            <section aria-label="Preview" data-quiet={bare && handheld ? "" : undefined} className={cx("crate-viewer relative flex min-w-0 flex-1 flex-col overflow-hidden bg-surface", bare ? "min-h-0" : "min-h-[420px]")}>
              {liveRec && room && !bare ? <LiveBar rec={liveRec} room={room} onInvite={() => ui.openLive(file)} /> : null}
              <SaveSlot.Provider value={wide ? saveSlot : null}>
                <Reader file={file} kind={readerKind(file)} neighbours={neighbours} onEdit={live && canToggleEdit(file) ? () => (setMode("edit"), setReading(false)) : undefined}>
                  <FileViewer key={`${file.id}:${file.storage}`} file={file} editing={editingId === file.id && !bare} live={live && !inReader} room={room} />
                </Reader>
                {quiet ? <QuietView /> : null}
              </SaveSlot.Provider>
            </section>
            {(bare ? [] : beside).map((f, i) => (
              <SplitPane
                key={f.id}
                index={i}
                file={f}
                live={live}
                onClose={() => setBeside(withIds.filter((x) => x !== f.id))}
                onMakeMain={() => navigate(splitHref(f.id, [file.id, ...withIds.filter((x) => x !== f.id)]))}
              />
            ))}
          </div>
        ) : null}
        <SplitPicker open={picking} onOpenChange={setPicking} main={file} files={snapshot.files} chosen={withIds} onApply={setBeside} />
      </div>
      {prefs.assistant && viewable && !bare ? <AssistantPane file={file} onClose={() => setPrefs({ assistant: false })} /> : null}
      {prefs.inspector && !focus && !bare && !(prefs.assistant && viewable) ? (
        <div className="w-[300px] shrink-0 overflow-auto border-l border-line-subtle bg-surface max-lg:hidden" data-testid="inspector">
          <Inspector items={[item]} context={live ? "other" : "trash"} />
        </div>
      ) : null}
    </div>
  );
}

/** Honest preview area: says whether a viewer is coming, or that the format is unsupported. */
function PreviewPlaceholder({ file }: { file: FileRecord }) {
  const format = getFormat(file.formatId);
  const view = format.support.view;
  const { download } = useLibrary();
  const where = placeWords(useOnDesktop());
  return (
    <section aria-label="Preview" className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-app p-8 text-center">
      <div className="grid size-10 place-items-center rounded-md bg-sunken text-ink-2">
        <Eye size={18} aria-hidden />
      </div>
      {view === "unsupported" ? (
        <>
          <h3 className="text-md font-semibold">Crate can't show this kind of file</h3>
          <p className="max-w-[52ch] text-sm text-ink-2">It&apos;s stored safely in {where.place}. Download it to open it in another app.</p>
        </>
      ) : isAvailable(view) ? null : (
        <>
          <h3 className="flex flex-wrap items-center justify-center gap-2 text-md font-semibold">
            Previewing {format.kind} files <ComingLater />
          </h3>
          <p className="max-w-[52ch] text-sm text-ink-2">
            The file is stored and its details are on the right. Until Crate can show it, you can download it to open it in another app.
          </p>
        </>
      )}
      <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
        Download {file.name.length > 40 ? "file" : file.name}
      </Button>
    </section>
  );
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
