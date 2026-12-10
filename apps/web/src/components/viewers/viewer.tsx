"use client";

import { getFormat, isAvailable, type FileRecord } from "@crate/file-core";
import dynamic from "next/dynamic";
import { useEffect, useState, type ComponentType } from "react";
import { useLibrary } from "@/components/library/library-context";
import { ViewerError, type ViewerProps } from "./frame";

const loading = () => (
  <p className="p-6 text-sm text-ink-3" role="status">
    Loading viewer…
  </p>
);

// Each viewer is its own chunk, fetched only when a file of that kind is opened.
const Pdf = dynamic(() => import("./pdf-viewer"), { ssr: false, loading });
const ImageView = dynamic(() => import("./image-viewer"), { ssr: false, loading });
const Text = dynamic(() => import("./text-viewer"), { ssr: false, loading });
const Markdown = dynamic(() => import("./text-viewer").then((m) => m.MarkdownViewer), { ssr: false, loading });
const Data = dynamic(() => import("./data-viewer"), { ssr: false, loading });
const Csv = dynamic(() => import("./csv-viewer"), { ssr: false, loading });

const viewers: Record<string, ComponentType<ViewerProps>> = {
  pdf: Pdf,
  png: ImageView,
  jpeg: ImageView,
  gif: ImageView,
  webp: ImageView,
  svg: ImageView,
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
};

/** True when this build has a tested viewer for the file's format. */
export function canView(file: FileRecord): boolean {
  return file.formatId in viewers && isAvailable(getFormat(file.formatId).support.view);
}

export function FileViewer({ file }: { file: FileRecord }) {
  const { getBytes } = useLibrary();
  const [blob, setBlob] = useState<Blob | null | "missing">(null);

  useEffect(() => {
    let cancelled = false;
    getBytes(file).then((b) => !cancelled && setBlob(b ?? "missing"));
    return () => {
      cancelled = true;
    };
    // Re-read only when the stored bytes could differ, not on renames or stars.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.storage, getBytes]);

  const View = viewers[file.formatId];
  if (!View) return null;
  if (blob === null) return loading();
  if (blob === "missing") {
    return (
      <ViewerError file={file} title="The file's contents are missing">
        Crate has its details but not its bytes. The browser may have cleared site storage.
      </ViewerError>
    );
  }
  return <View file={file} blob={blob} />;
}
