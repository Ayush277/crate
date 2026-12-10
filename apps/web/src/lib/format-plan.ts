import type { FileFamily } from "@crate/design-system";

/**
 * Planned format support, shown on /formats and in Settings → Formats.
 * Nothing here is implemented yet: every capability is labelled with the phase that delivers it.
 * In Phase 2 this moves into packages/file-core as the live format registry.
 */

export type Capability = "view" | "edit" | "import" | "export";
export type SupportStatus = { phase: number } | "unsupported";

export interface FormatPlan {
  name: string;
  extensions: readonly string[];
  family: FileFamily;
  capabilities: Readonly<Record<Capability, SupportStatus>>;
  note: string;
}

const no: SupportStatus = "unsupported";
const p = (phase: number): SupportStatus => ({ phase });

export const formatPlan: readonly FormatPlan[] = [
  { name: "PDF", extensions: ["pdf"], family: "pdf", capabilities: { view: p(3), edit: no, import: p(2), export: no }, note: "Annotations are a later phase." },
  { name: "Images", extensions: ["png", "jpg", "gif", "webp"], family: "media", capabilities: { view: p(3), edit: no, import: p(2), export: no }, note: "Browser-supported formats only." },
  { name: "SVG", extensions: ["svg"], family: "media", capabilities: { view: p(3), edit: no, import: p(2), export: no }, note: "Rendered as an image from a sanitised copy; scripts never run." },
  { name: "Plain text & logs", extensions: ["txt", "log"], family: "code", capabilities: { view: p(3), edit: p(4), import: p(2), export: p(4) }, note: "Large logs open in a paged view." },
  { name: "Markdown", extensions: ["md"], family: "doc", capabilities: { view: p(3), edit: p(4), import: p(2), export: p(4) }, note: "Embedded HTML is sanitised." },
  { name: "JSON, YAML, XML", extensions: ["json", "yaml", "yml", "xml"], family: "code", capabilities: { view: p(3), edit: p(4), import: p(2), export: p(4) }, note: "Tree and raw views; validation with line numbers." },
  { name: "CSV", extensions: ["csv", "tsv"], family: "sheet", capabilities: { view: p(3), edit: p(4), import: p(2), export: p(4) }, note: "Delimiter and encoding detection." },
  { name: "Excel workbook", extensions: ["xlsx", "xls"], family: "sheet", capabilities: { view: p(4), edit: p(4), import: p(2), export: p(4) }, note: "Values and basic formats. Charts, pivots and macros are listed and not kept." },
  { name: "OpenDocument spreadsheet", extensions: ["ods"], family: "sheet", capabilities: { view: p(4), edit: p(4), import: p(2), export: p(4) }, note: "Same limits as Excel workbooks." },
  { name: "Word document", extensions: ["docx"], family: "doc", capabilities: { view: p(4), edit: no, import: p(4), export: p(4) }, note: "Opens as a preview; converts to an editable Crate document. Not edited in place." },
  { name: "PowerPoint", extensions: ["pptx"], family: "slide", capabilities: { view: p(5), edit: no, import: p(2), export: no }, note: "Slide preview plus an exact text outline." },
  { name: "ZIP archive", extensions: ["zip"], family: "archive", capabilities: { view: p(5), edit: no, import: p(2), export: no }, note: "Listing and safe extraction with size limits." },
  { name: "Audio & video", extensions: ["mp3", "wav", "mp4", "webm"], family: "media", capabilities: { view: p(5), edit: no, import: p(2), export: no }, note: "Codecs your browser supports." },
  { name: "OpenDocument text & slides", extensions: ["odt", "odp"], family: "doc", capabilities: { view: no, edit: no, import: no, export: no }, note: "Unsupported until a library spike proves reliable support." },
];

export const capabilityLabels: Record<Capability, string> = { view: "View", edit: "Edit", import: "Import", export: "Export" };

export function statusLabel(s: SupportStatus, currentPhase: number): string {
  if (s === "unsupported") return "Unsupported";
  return s.phase <= currentPhase ? "Available" : `Coming later · Phase ${s.phase}`;
}

/** The milestone this build represents. Update when a phase ships. */
export const CURRENT_PHASE = 1;
