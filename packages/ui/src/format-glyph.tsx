import type { FileFamily } from "@crate/design-system";
import { cx } from "./cx.ts";

export interface FormatGlyphProps {
  family: FileFamily;
  /** Extension label, e.g. "xlsx". Shown as text so colour is never the only signal. */
  ext: string;
  className?: string;
  /** "lg" stacks a larger icon above the label, for tiles and headers. */
  size?: "sm" | "lg";
}

export type FileKind = "doc" | "text" | "markdown" | "sheet" | "csv" | "slide" | "pdf" | "image" | "audio" | "video" | "code" | "data" | "archive" | "canvas" | "other";

const KINDS: Record<string, FileKind> = {
  docx: "doc", doc: "doc", odt: "doc", rtf: "doc", cratedoc: "doc", crate: "doc", pages: "doc",
  txt: "text", text: "text", log: "text",
  md: "markdown", markdown: "markdown",
  xlsx: "sheet", xls: "sheet", ods: "sheet", numbers: "sheet",
  csv: "csv", tsv: "csv",
  pptx: "slide", ppt: "slide", odp: "slide", key: "slide",
  pdf: "pdf",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", svg: "image", avif: "image", heic: "image",
  mp3: "audio", wav: "audio", ogg: "audio", m4a: "audio", flac: "audio", aac: "audio",
  mp4: "video", webm: "video", mov: "video", mkv: "video",
  json: "data", yaml: "data", yml: "data", xml: "data", toml: "data",
  sql: "code", js: "code", ts: "code", jsx: "code", tsx: "code", py: "code", css: "code", html: "code", sh: "code", rb: "code", go: "code", rs: "code", java: "code", c: "code", cpp: "code", swift: "code",
  zip: "archive", gz: "archive", tar: "archive", "7z": "archive", rar: "archive",
  canvas: "canvas",
};

/** The icon kind for an extension, falling back to the format family. */
export function fileKind(ext: string, family: FileFamily): FileKind {
  const k = KINDS[ext.toLowerCase().replace(/^\./, "")];
  if (k) return k;
  return family === "sheet" ? "sheet" : family === "doc" ? "doc" : family === "slide" ? "slide" : family === "pdf" ? "pdf" : family === "code" ? "code" : family === "archive" ? "archive" : family === "media" ? "image" : "other";
}

/** Solid colours, the same in light and dark themes: the mark on them is always white (4.5:1 or better). */
const COLOUR: Record<FileKind, string> = {
  doc: "#2460D8",
  text: "#56657A",
  markdown: "#3F4C63",
  sheet: "#15803D",
  csv: "#0B7A6B",
  slide: "#C2410C",
  pdf: "#D32F2F",
  image: "#7C4DDB",
  audio: "#BE2470",
  video: "#6D32C9",
  code: "#0E7490",
  data: "#8F5F0A",
  archive: "#7A5C1E",
  canvas: "#2747D9",
  other: "#6B6862",
};

/** The mark drawn on the page for each kind, in a 20×24 box (the page sits at x 2–18, y 1–23). */
function Mark({ kind }: { kind: FileKind }) {
  const s = { stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  switch (kind) {
    case "doc":
      return <path {...s} d="M6 11h8M6 14h8M6 17h5" />;
    case "text":
      return <path {...s} d="M6 11h7M6 14h8M6 17h6" strokeDasharray="0" />;
    case "markdown":
      return <path {...s} d="M5.5 17v-5l2 2.4 2-2.4v5M12.5 12v5m-1.8-1.8 1.8 1.8 1.8-1.8" />;
    case "sheet":
      return (
        <g {...s}>
          <rect x="5.5" y="10.5" width="9" height="8" rx="1" />
          <path d="M5.5 13.2h9M5.5 15.8h9M9 10.5v8" />
        </g>
      );
    case "csv":
      return <path {...s} d="M6 11.5h8M6 14.5h8M6 17.5h8M9.5 10.5v8" />;
    case "slide":
      return (
        <g {...s}>
          <rect x="5" y="10.5" width="10" height="6.5" rx="1" />
          <path d="M10 17v2.2M8 19.2h4" />
        </g>
      );
    case "pdf":
      return <path {...s} d="M6.5 18.5c2.5-1.6 4.6-5 4.1-7.4-.3-1.4-1.9-1.1-1.6.6.4 2.6 3.2 5.3 5.4 5.6 1.2.2 1.2-1.1 0-1.2-2.4-.3-5.6.8-7.9 2.4Z" />;
    case "image":
      return (
        <g {...s}>
          <rect x="5" y="10.5" width="10" height="8" rx="1" />
          <path d="m5.5 17.5 3-3 2.2 2.2 1.3-1.3 2.5 2.4" />
          <circle cx="12.2" cy="12.8" r=".9" fill="currentColor" stroke="none" />
        </g>
      );
    case "audio":
      return <path {...s} d="M8.5 17.5v-6.3l5-1.2v6.2M8.5 17.5a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0Zm5-1.3a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0Z" />;
    case "video":
      return <path {...s} d="M8.2 11.2v6.6l5.4-3.3-5.4-3.3Z" />;
    case "code":
      return <path {...s} d="m8 11.5-2.5 3 2.5 3M12 11.5l2.5 3-2.5 3" />;
    case "data":
      return <path {...s} d="M8.5 11c-1.4 0-1.4.6-1.4 1.6s-.2 1.8-1.4 1.9c1.2.1 1.4.9 1.4 1.9s0 1.6 1.4 1.6M11.5 11c1.4 0 1.4.6 1.4 1.6s.2 1.8 1.4 1.9c-1.2.1-1.4.9-1.4 1.9s0 1.6-1.4 1.6" />;
    case "archive":
      return <path {...s} d="M10 3v2m0 1.5v2m0 1.5v2M8.5 13h3v3.5a1.5 1.5 0 0 1-3 0V13Z" />;
    case "canvas":
      return (
        <g {...s}>
          <rect x="5" y="10.5" width="4" height="3.2" rx=".8" />
          <rect x="11" y="15.3" width="4" height="3.2" rx=".8" />
          <path d="M9 12.1h1.5a.5.5 0 0 1 .5.5v2.7" />
        </g>
      );
    default:
      return <path {...s} d="M8.3 12.3a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.8-.9 1.4v.3M10 17.8v.1" />;
  }
}

/**
 * The file-type icon: a solid page in the colour of its kind, with a folded corner and a white mark.
 * One drawing for every surface, crisp from 14px up. From 40px it also wears its extension, like the
 * badge on a full logo.
 */
export function FileTypeIcon({ ext, family, size = 16, className, title }: { ext: string; family: FileFamily; size?: number; className?: string; title?: string }) {
  const kind = fileKind(ext, family);
  const label = ext.replace(/^\./, "").toUpperCase();
  const badge = size >= 40 && label.length > 0 && label.length <= 5;
  return (
    <svg viewBox="0 0 20 24" width={size * (20 / 24)} height={size} className={cx("crate-file-icon shrink-0", className)} style={{ color: COLOUR[kind] }} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M4 1h8.5L18 6.5V21a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Z" fill="currentColor" />
      <path d="M4 1h8.5L18 6.5v2L2 19V3a2 2 0 0 1 2-2Z" fill="#fff" fillOpacity={0.14} />
      <path d="M2 20.2V21a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-.8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" fill="#000" fillOpacity={0.18} />
      <path d="M12.5 1v3.5a2 2 0 0 0 2 2H18Z" fill="#fff" fillOpacity={0.62} />
      <g style={{ color: "#fff" }} transform={badge ? "translate(1.6 -3.4) scale(.84)" : "translate(0 -.8)"}>
        <Mark kind={kind} />
      </g>
      {badge ? (
        <>
          <rect x="3.6" y="15.4" width="12.8" height="5" rx="1.3" fill="#fff" />
          <text x="10" y="19.2" textAnchor="middle" fill="currentColor" fontSize={label.length > 4 ? 3 : 3.6} fontWeight={800} letterSpacing=".12" fontFamily="ui-sans-serif, system-ui, sans-serif">
            {label}
          </text>
        </>
      ) : null}
    </svg>
  );
}

/** File-type icon followed by the extension in mono. */
export function FormatGlyph({ family, ext, className, size = "sm" }: FormatGlyphProps) {
  if (size === "lg") {
    return (
      <span className={cx("inline-flex flex-col items-center gap-1", className)}>
        <FileTypeIcon ext={ext} family={family} size={32} />
        <span className="font-mono text-2xs uppercase leading-none text-ink-2">{ext}</span>
      </span>
    );
  }
  return (
    <span className={cx("inline-flex items-center gap-1.5", className)}>
      <FileTypeIcon ext={ext} family={family} size={20} />
      <span className="font-mono text-2xs uppercase text-ink-2">{ext}</span>
    </span>
  );
}
