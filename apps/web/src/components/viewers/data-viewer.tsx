"use client";

import { AlertTriangle, CheckCircle2, TextSearch } from "lucide-react";
import { summary } from "@/lib/json/tools";
import { JsonOutput } from "./json-output";
import { useMemo, useState } from "react";
import { parseJson, parseXml, parseYaml, type ParseError } from "@/lib/viewers/parse";
import { valueNode, xmlNode, type TreeNode } from "@/lib/viewers/tree";
import { CodeView, type CodeLanguage } from "./code-view";
import { TextMeta, TextNotices, useDecoded } from "./text-viewer";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewSwitch, type ViewerProps } from "./frame";
import { TreeView } from "./tree-view";

const config = {
  json: { language: "json", name: "JSON" },
  yaml: { language: "yaml", name: "YAML" },
  xml: { language: "xml", name: "XML" },
} as const satisfies Record<string, { language: CodeLanguage; name: string }>;

type DataFormat = keyof typeof config;

function parse(format: DataFormat, text: string): { root: TreeNode; value?: unknown } | { error: ParseError } {
  if (format === "xml") {
    const r = parseXml(text);
    return r.ok ? { root: xmlNode(r.value.documentElement) } : { error: r.error };
  }
  const r = format === "json" ? parseJson(text) : parseYaml(text);
  return r.ok ? { root: valueNode(format === "json" ? "JSON" : "YAML", r.value), value: r.value } : { error: r.error };
}

/** JSON, YAML and XML: a collapsible tree and the raw text. Invalid files open on the raw view at the error. */
export default function DataViewer({ file, blob }: ViewerProps) {
  const format: DataFormat = file.formatId === "yaml" ? "yaml" : file.formatId === "xml" ? "xml" : "json";
  const d = useDecoded(blob);
  const text = d && !("error" in d) ? d.text : null;
  const parsed = useMemo(() => (text === null ? null : d && !("error" in d) && d.truncated ? { error: { message: "The file is too large to check in full." } as ParseError } : parse(format, text)), [text, format, d]);
  const [mode, setMode] = useState<"tree" | "raw" | null>(null);
  const [find, setFind] = useState(0);
  const [tools, setTools] = useState(false);
  const value = parsed && "value" in parsed ? parsed.value : undefined;
  const shape = useMemo(() => (value === undefined ? null : summary(value)), [value]);

  if (d === null || parsed === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;

  const { language, name } = config[format];
  const err = "error" in parsed ? parsed.error : null;
  const view = mode ?? (err ? "raw" : "tree");
  const where = err?.line ? `Line ${err.line}${err.column ? `, column ${err.column}` : ""}: ` : "";

  return (
    <ViewerFrame
      // A closed branch of the tree would hide its matches, so searching happens in the full text.
      onFind={() => (setMode("raw"), setFind(find + 1))}
      toolbar={
        <>
          <ViewSwitch label={`${name} view`} value={view} onChange={setMode} options={err ? [["raw", "Raw"]] : [["tree", "Tree"], ["raw", "Raw"]]} />
          <Sep />
          <TextMeta d={d} />
          <Sep />
          {err ? (
            <span className="inline-flex items-center gap-1 font-medium text-danger">
              <AlertTriangle size={13} aria-hidden /> Not valid {name}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-ok">
              <CheckCircle2 size={13} aria-hidden /> Valid {name}
            </span>
          )}
          {shape ? (
            <>
              <Sep />
              <Meta>
                {shape.objects.toLocaleString()} {shape.objects === 1 ? "object" : "objects"} · {shape.arrays.toLocaleString()} {shape.arrays === 1 ? "list" : "lists"} · {shape.depth} deep
              </Meta>
            </>
          ) : null}
          <span className="flex-1" />
          {value !== undefined ? (
            <ToolbarToggle pressed={tools} onClick={() => setTools(!tools)}>
              <TextSearch size={14} aria-hidden /> Query &amp; output
            </ToolbarToggle>
          ) : null}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <TextNotices d={d} size={file.size} />
        {err ? (
          <p role="alert" className="flex shrink-0 items-start gap-2 border-b border-danger/30 bg-danger/10 px-3 py-2 text-xs text-ink">
            <AlertTriangle size={14} aria-hidden className="mt-px shrink-0 text-danger" />
            <span>
              <span className="font-medium">
                {where}
                {err.message}
              </span>
              {err.line ? " The line is highlighted below." : ""}
            </span>
          </p>
        ) : null}
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          {view === "tree" && "root" in parsed ? (
            <div className="min-h-0 min-w-0 flex-1 overflow-auto">
              <TreeView root={parsed.root} label={`${name} structure of ${file.name}`} />
            </div>
          ) : (
            <div className="min-h-0 min-w-0 flex-1">
              <CodeView text={d.text} language={language} label={`Contents of ${file.name}`} errorLine={err?.line} find={find} />
            </div>
          )}
          {tools && value !== undefined ? <JsonOutput file={file} value={value} onClose={() => setTools(false)} /> : null}
        </div>
      </div>
    </ViewerFrame>
  );
}
