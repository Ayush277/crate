"use client";

import { getFormat, isAvailable, type FileRecord } from "@crate/file-core";
import dynamic from "next/dynamic";
import { useEffect, useState, type ComponentType } from "react";
import { useLibrary } from "@/components/library/library-context";
import { ViewerError, type ViewerProps } from "./frame";
import { ViewerSkeleton } from "./skeleton";
import { useReload } from "@/lib/editing/bus";
import type { LiveProvider } from "@/lib/live/provider";

const loading = () => <ViewerSkeleton label="Loading…" />;

// Each viewer and editor is its own chunk, fetched only when a file of that kind is opened.
const Pdf = dynamic(() => import("./pdf-viewer"), { ssr: false, loading });
const ImageView = dynamic(() => import("./image-viewer"), { ssr: false, loading });
const Text = dynamic(() => import("./text-viewer"), { ssr: false, loading });
const Markdown = dynamic(() => import("./text-viewer").then((m) => m.MarkdownViewer), { ssr: false, loading });
const Data = dynamic(() => import("./data-viewer"), { ssr: false, loading });
const Csv = dynamic(() => import("./csv-viewer"), { ssr: false, loading });
const TextEditor = dynamic(() => import("@/components/editors/text-editor"), { ssr: false, loading });
const MarkdownEditor = dynamic(() => import("@/components/editors/markdown-editor"), { ssr: false, loading });
const PlanEditor = dynamic(() => import("@/components/editors/plan-editor"), { ssr: false, loading });
const BoardViewer = dynamic(() => import("@/components/boards/board-viewer"), { ssr: false, loading });
const CanvasEditor = dynamic(() => import("@/components/editors/canvas-editor"), { ssr: false, loading });
const SheetEditor = dynamic(() => import("@/components/editors/sheet-editor"), { ssr: false, loading });
const DocEditor = dynamic(() => import("@/components/editors/doc-editor"), { ssr: false, loading });
const Docx = dynamic(() => import("@/components/editors/docx-viewer"), { ssr: false, loading });
const Slides = dynamic(() => import("./slides-viewer"), { ssr: false, loading });
const Odp = dynamic(() => import("./odp-viewer"), { ssr: false, loading });
const Archive = dynamic(() => import("./archive-viewer"), { ssr: false, loading });
const Epub = dynamic(() => import("./epub-viewer"), { ssr: false, loading });
const Database = dynamic(() => import("./database-viewer"), { ssr: false, loading });
const Locked = dynamic(() => import("./locked-viewer"), { ssr: false, loading });
const Media = dynamic(() => import("./media-viewer"), { ssr: false, loading });

const viewers: Record<string, ComponentType<ViewerProps>> = {
  pdf: Pdf,
  png: ImageView,
  jpeg: ImageView,
  gif: ImageView,
  webp: ImageView,
  svg: ImageView,
  heic: ImageView,
  txt: Text,
  log: Text,
  source: Text,
  sql: Text,
  md: Markdown,
  json: Data,
  yaml: Data,
  xml: Data,
  csv: Csv,
  tsv: Csv,
  pptx: Slides,
  odp: Odp,
  ppt: Odp,
  epub: Epub,
  sqlite: Database,
  cratelock: Locked,
  zip: Archive,
  mp3: Media,
  wav: Media,
  ogg: Media,
  m4a: Media,
  weba: Media,
  mp4: Media,
  webm: Media,
};

const TEXT_EDIT = new Set(["txt", "log", "source", "sql", "md", "json", "yaml", "xml"]);
const TABLE_EDIT = new Set(["csv", "tsv"]);
const WORKBOOKS = new Set(["xlsx", "xls", "ods"]);

const has = (file: FileRecord, c: "view" | "edit") => isAvailable(getFormat(file.formatId).support[c]);

/** True when this build has a tested viewer or editor for the file's format. */
export function canView(file: FileRecord): boolean {
  return has(file, "view") && (file.formatId in viewers || WORKBOOKS.has(file.formatId) || file.formatId === "cratedoc" || file.formatId === "docx" || file.formatId === "odt" || file.formatId === "doc" || file.formatId === "plan" || file.formatId === "canvas");
}

/** Formats with a separate Edit mode (the page shows Edit / Done). For PDFs that mode is Annotate. */
export function canToggleEdit(file: FileRecord): boolean {
  return (has(file, "edit") && (TEXT_EDIT.has(file.formatId) || TABLE_EDIT.has(file.formatId))) || canAnnotate(file);
}

/** Shown by a viewer with no editing at all (documents and workbooks edit in place, so they don't count). */
export function viewOnly(file: FileRecord): boolean {
  return canView(file) && !canToggleEdit(file) && !["cratedoc", "docx", "pptx", "plan", "canvas", "cratelock"].includes(file.formatId) && !WORKBOOKS.has(file.formatId);
}

/** PDFs get annotations kept beside them until the person saves them into the PDF. */
export function canAnnotate(file: FileRecord): boolean {
  return file.formatId === "pdf";
}

export function FileViewer({ file, editing, live, room = null }: { file: FileRecord; editing: boolean; live: boolean; room?: LiveProvider | null }) {
  const { getBytes } = useLibrary();
  const [read, setRead] = useState<{ blob: Blob | "missing"; live: boolean } | null>(null);
  const [generation, setGeneration] = useState(0);
  const reload = () => {
    setRead(null);
    setGeneration((g) => g + 1);
  };
  useReload(file.id, reload);

  // Editors own their content once open; viewers re-read after a save so they show the latest.
  // Annotating a PDF doesn't touch its bytes, so it doesn't count: re-reading would reload the PDF.
  // Going live or back re-reads the bytes: the copy read earlier is stale once the file has been saved since.
  const isLive = room !== null;
  // Until then nothing is shown: an editor opened on the old bytes would save them over the new ones.
  const blob = read?.live === isLive ? read.blob : null;
  const inEditor = isLive || file.formatId === "cratedoc" || file.formatId === "cratelock" || WORKBOOKS.has(file.formatId) || (editing && live && !canAnnotate(file));
  const version = inEditor ? -1 : file.modifiedAt;

  useEffect(() => {
    let cancelled = false;
    getBytes(file).then((b) => !cancelled && setRead({ blob: b ?? "missing", live: isLive }));
    return () => {
      cancelled = true;
    };
    // Re-read only when the stored bytes could differ, not on renames or stars.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.storage, getBytes, generation, version, isLive]);

  if (blob === null) return loading();
  if (blob === "missing") {
    return (
      <ViewerError file={file} title="The file's contents are missing">
        Crate has its details but not its bytes. The browser may have cleared site storage.
      </ViewerError>
    );
  }
  const props = { file, blob };
  const id = file.formatId;
  // A live file opens straight into its editor, joined to the shared document.
  if (room && id === "cratedoc") return <DocEditor key={`live${generation}`} {...props} onReload={reload} readOnly={!live} room={room} />;
  if (room && id === "md") return <MarkdownEditor key={`live${generation}`} {...props} onReload={reload} room={room} />;
  if (room && TEXT_EDIT.has(id)) return <TextEditor key={`live${generation}`} {...props} onReload={reload} room={room} />;
  if (room && id === "docx") return <DocEditor key={`live${generation}`} {...props} onReload={reload} readOnly={!live} format="docx" room={room} />;
  if (room && (WORKBOOKS.has(id) || TABLE_EDIT.has(id))) return <SheetEditor key={`live${generation}`} {...props} onReload={reload} editable={live && room.canEdit} live={live} room={room} />;
  if (id === "cratedoc") return <DocEditor key={generation} {...props} onReload={reload} readOnly={!live} />;
  if (id === "pptx") return <Slides key={generation} {...props} editable={live} />;
  if (id === "odt" || id === "doc") return <Docx key={generation} {...props} />;
  if (id === "docx") return <Docx key={generation} {...props} onReload={reload} editable={live} />;
  if (WORKBOOKS.has(id)) return <SheetEditor key={generation} {...props} onReload={reload} editable={live && file.origin === "crate"} live={live} />;
  if (editing && live && TABLE_EDIT.has(id)) return <SheetEditor key={generation} {...props} onReload={reload} editable />;
  if (id === "plan") return <PlanEditor key={generation} {...props} onReload={reload} editable={live} />;
  if (id === "canvas") return live ? <CanvasEditor key={generation} {...props} onReload={reload} /> : <BoardViewer {...props} />;
  if (editing && live && id === "md") return <MarkdownEditor key={generation} {...props} onReload={reload} />;
  if (editing && live && TEXT_EDIT.has(id)) return <TextEditor key={generation} {...props} onReload={reload} />;
  const View = viewers[id];
  return View ? <View key={generation} {...props} editing={editing && live && canAnnotate(file) && (!room || room.canEdit)} room={room} /> : null;
}

/** A file that isn't in the library (opened from a share link): shown read-only, nothing is saved. */
export function ReadOnlyViewer({ file, blob }: { file: FileRecord; blob: Blob }) {
  const props = { file, blob };
  const id = file.formatId;
  const none = () => undefined;
  if (id === "cratedoc") return <DocEditor {...props} onReload={none} readOnly />;
  if (id === "pptx") return <Slides {...props} editable={false} />;
  if (id === "odt" || id === "doc") return <Docx {...props} />;
  if (id === "docx") return <Docx {...props} onReload={none} editable={false} />;
  if (WORKBOOKS.has(id)) return <SheetEditor {...props} onReload={none} editable={false} live={false} />;
  if (id === "plan") return <PlanEditor {...props} onReload={none} editable={false} />;
  const View = viewers[id];
  return View ? <View {...props} editing={false} /> : null;
}
