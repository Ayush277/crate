"use client";

import { useAccount } from "@/components/account/account-context";
import { SignUpPrompt } from "@/components/account/sign-up-wall";
import { guestMayOpen } from "@/lib/account/guest";
import { getFormat, isAvailable, type FileRecord } from "@crate/file-core";
import { Button, cx, EmptyState, IconButton, Kbd, Segmented, Tooltip } from "@crate/ui";
import { canAnnotate, canToggleEdit, canView, FileViewer, viewOnly } from "@/components/viewers/viewer";
import { ArrowRightLeft, ChevronDown, ChevronRight, ChevronUp, Columns2, Download, Expand, Eye, FileQuestion, Highlighter, Layers, Loader2, Maximize2, Link2, MessagesSquare, MessageSquareText, Minimize2, PanelRight, Pencil, RotateCcw, Star, Radio } from "lucide-react";
import { canFullscreen, isFullscreen, toggleFullscreen } from "@/lib/fullscreen";
import { extractable } from "@/lib/search/extract";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { fileLive, folderMap, folderPath } from "@/lib/library/ops";
import { folderHref, hrefParam, takeFresh } from "@/lib/places";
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
import { placeWords, useOnDesktop } from "@/lib/desktop/native";
import { ItemGlyph } from "./file-list";
import { LayoutToggle, parseWith, SplitPane, SplitPicker, splitHref } from "./split-view";

/** A file's own page: the viewer for formats that have one, otherwise an honest placeholder, plus details. */

/** Formats that open straight into their editor, like a writing app. */
const TYPE_FIRST = new Set(["txt", "md", "log", "canvas"]);

export function FileView() {
  const { href, prefs, setPrefs, mac, focus, setFocus, navigate } = useShell();
  const [picking, setPicking] = useState(false);
  const [layout, setLayout] = useState<"columns" | "rows">("columns");
  const [full, setFull] = useState(false);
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
  // Edit mode belongs to one file; opening another file starts in view mode.
  // Text and Markdown open ready to type; other files open to view until you choose Edit.
  const [modeFor, setModeFor] = useState<{ id: string; mode: "view" | "edit" } | null>(null);
  useEffect(() => {
    if (id && takeFresh(id)) setModeFor({ id, mode: "edit" }); // eslint-disable-line react-hooks/set-state-in-effect
  }, [id]);
  const editingId = file && (modeFor?.id === file.id ? modeFor.mode === "edit" : TYPE_FIRST.has(file.formatId)) ? file.id : null;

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
      <div className="mx-auto mt-10 max-w-[480px] rounded-lg border border-line-subtle bg-raised p-6 shadow-1">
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
  const header = (prefs.fileHeader && !focus) || !viewable;
  const modeToggle = (
    <Segmented
      label="Mode"
      value={editingId === file.id ? "edit" : "view"}
      onValueChange={(v) => setModeFor({ id: file.id, mode: v === "edit" ? "edit" : "view" })}
      options={[
        { value: "view", label: "View", icon: <Eye size={14} aria-hidden /> },
        canAnnotate(file) ? { value: "edit", label: "Annotate", icon: <Highlighter size={14} aria-hidden /> } : { value: "edit", label: "Edit", icon: <Pencil size={14} aria-hidden /> },
      ]}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col overflow-auto">
        {header ? null : (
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
            <div className="ml-auto flex items-center gap-1">
              {live && canToggleEdit(file) ? modeToggle : null}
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
                  <IconButton label="Focus" size="sm" onClick={() => setFocus(true)}>
                    <Maximize2 size={14} aria-hidden />
                  </IconButton>
                </Tooltip>
              )}
            </div>
          </div>
        )}
        {header ? (
          <div className={cx("w-full px-4 pt-6 md:px-8", viewable ? "pb-4" : "mx-auto max-w-[1080px] pb-6")}>
            <nav aria-label="File location" className={cx("mb-1", focus && "hidden")}>
              <ol className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
                {[{ label: "Library", href: "/app/library/" }, ...path.map((f) => ({ label: f.name, href: folderHref(f.id) }))].map((c) => (
                  <li key={c.href} className="flex items-center gap-1">
                    <Link href={c.href} className="rounded-xs hover:text-ink hover:underline focus-visible:shadow-focus focus-visible:outline-none">
                      {c.label}
                    </Link>
                    <ChevronRight size={12} aria-hidden />
                  </li>
                ))}
              </ol>
            </nav>
            <div className={cx("flex flex-wrap items-start justify-between gap-3", !viewable && "mb-6")}>
              <div className="flex min-w-0 items-center gap-3">
                <ItemGlyph item={item} />
                <h2 className="min-w-0 break-words text-xl font-semibold tracking-[-0.02em]">{file.name}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {live ? (
                  <>
                    {canToggleEdit(file) ? (
                      modeToggle
                    ) : viewOnly(file) ? (
                      <Tooltip content="Crate can show this kind of file but not change it. Download it to edit it in another app.">
                        <span tabIndex={0} className="inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs text-ink-3 outline-none focus-visible:shadow-focus">
                          <Eye size={14} aria-hidden /> View only
                        </span>
                      </Tooltip>
                    ) : null}
                    <Button size="sm" variant="ghost" aria-pressed={file.starred} icon={<Star size={14} aria-hidden className={file.starred ? "fill-current text-warn" : undefined} />} onClick={() => void setStarred([file], !file.starred)}>
                      {file.starred ? "Starred" : "Star"}
                    </Button>
                    {canConvert(file) ? (
                      <Button size="sm" variant="ghost" icon={<ArrowRightLeft size={14} aria-hidden />} onClick={() => ui.openConvert([file])}>
                        Convert…
                      </Button>
                    ) : null}
                    {file.formatId === "pdf" ? (
                      <Tooltip content="Fill in forms, make smaller, or rearrange, extract and split pages into a new PDF">
                        <Button size="sm" variant="ghost" icon={<Layers size={14} aria-hidden />} onClick={() => ui.openPdfTools(file)}>
                          PDF tools
                        </Button>
                      </Tooltip>
                    ) : null}
                    {liveKind(file) ? (
                      <Tooltip content="Edit together in real time. Changes are encrypted before they leave this device.">
                        <Button size="sm" variant="ghost" aria-pressed={Boolean(liveRec)} icon={<Radio size={14} aria-hidden />} onClick={() => ui.openLive(file)}>
                          Live
                        </Button>
                      </Tooltip>
                    ) : null}
                    <Tooltip content="Send a read-only copy as a link. The file travels inside the link; nothing is uploaded.">
                      <Button size="sm" variant="ghost" icon={<Link2 size={14} aria-hidden />} onClick={() => ui.openShare(file)}>
                        Share
                      </Button>
                    </Tooltip>
                    <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
                      Download
                    </Button>
                  </>
                ) : (
                  <Button size="sm" icon={<RotateCcw size={14} aria-hidden />} onClick={() => void restore([item])}>
                    Restore from Trash
                  </Button>
                )}
                {viewable ? (
                  <Tooltip content={focus ? "Leave focus mode" : "Focus: hide everything but this file"}>
                    <Button size="sm" variant="ghost" aria-pressed={focus} icon={focus ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />} onClick={() => setFocus(!focus)}>
                      Focus
                    </Button>
                  </Tooltip>
                ) : null}
                {viewable && live ? (
                  <Tooltip content="Open other files beside this one">
                    <Button size="sm" variant="ghost" aria-pressed={beside.length > 0} icon={<Columns2 size={14} aria-hidden />} onClick={() => setPicking(true)}>
                      {beside.length ? `Side by side (${beside.length + 1})` : "Side by side"}
                    </Button>
                  </Tooltip>
                ) : null}
                {beside.length ? <LayoutToggle value={layout} onChange={setLayout} /> : null}
                {extractable(file) ? (
                  <Tooltip content="Ask questions about this file and get answers that point to where they came from">
                    <Button size="sm" variant="ghost" icon={<MessageSquareText size={14} aria-hidden />} onClick={() => navigate(`/app/ask/?file=${encodeURIComponent(file.id)}`)}>
                      Ask
                    </Button>
                  </Tooltip>
                ) : null}
                {viewable ? (
                  <Tooltip content={prefs.assistant ? "Close the assistant" : "Work with an AI assistant beside this file (copy and paste; nothing is sent)"}>
                    <Button size="sm" variant="ghost" aria-pressed={prefs.assistant} icon={<MessagesSquare size={14} aria-hidden />} onClick={() => setPrefs({ assistant: !prefs.assistant, ...(prefs.assistant ? {} : { inspector: false }) })}>
                      Assistant
                    </Button>
                  </Tooltip>
                ) : null}
                {focus && canFullscreen() ? (
                  <Tooltip content={full ? "Leave full screen" : "Fill the screen"}>
                    <IconButton label="Full screen" size="sm" aria-pressed={full} onClick={() => void toggleFullscreen().catch(() => undefined)}>
                      <Expand size={14} aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : null}
                {focus ? null : (
                  <Tooltip content={prefs.inspector ? "Hide details" : "Show details"} shortcut={shortcutKeys(getShortcut("toggleInspector"), mac)}>
                    <Button size="sm" variant="ghost" className="max-lg:hidden" aria-pressed={prefs.inspector} icon={<PanelRight size={14} aria-hidden />} onClick={() => setPrefs({ inspector: !prefs.inspector, assistant: false })}>
                      {prefs.inspector ? "Hide details" : "Details"}
                    </Button>
                  </Tooltip>
                )}
                {viewable ? (
                  <Tooltip content="Hide this bar to give the file more room (for every file)">
                    <IconButton label="Hide file bar" size="sm" onClick={() => setPrefs({ fileHeader: false })}>
                      <ChevronUp size={14} aria-hidden />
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
          <div className={cx("flex min-h-0 flex-1", header ? "mx-4 mb-4 gap-3 md:mx-8" : "gap-px bg-line-subtle", layout === "rows" || beside.length === 0 ? "flex-col" : "max-md:flex-col")}>
            <section aria-label="Preview" className={cx("flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden bg-surface", header && "rounded-lg border border-line-subtle")}>
              {liveRec && room ? <LiveBar rec={liveRec} room={room} onInvite={() => ui.openLive(file)} /> : null}
              <FileViewer key={`${file.id}:${file.storage}`} file={file} editing={editingId === file.id} live={live} room={room} />
            </section>
            {beside.map((f, i) => (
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
      {prefs.assistant && viewable ? <AssistantPane file={file} onClose={() => setPrefs({ assistant: false })} /> : null}
      {prefs.inspector && !focus && !(prefs.assistant && viewable) ? (
        <div className="w-[300px] shrink-0 overflow-auto border-l border-line-subtle bg-app max-lg:hidden" data-testid="inspector">
          <Inspector items={[item]} context={live ? "other" : "trash"} />
        </div>
      ) : null}
    </div>
  );
}

/** Honest preview area: says which phase brings a viewer, or that the format is unsupported. */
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
            Previewing {format.kind} files <ComingLater phase={view.phase} />
          </h3>
          <p className="max-w-[52ch] text-sm text-ink-2">
            The file is stored and its details are on the right. Until the viewer ships you can download it to open it in another app.
          </p>
        </>
      )}
      <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
        Download {file.name.length > 40 ? "file" : file.name}
      </Button>
    </section>
  );
}
