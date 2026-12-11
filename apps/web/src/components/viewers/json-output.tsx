"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button, cx, useToast } from "@crate/ui";
import { Copy, FilePlus2, Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { toCsv } from "@/lib/convert/convert";
import { query, sortKeys, typescript } from "@/lib/json/tools";
import { fileHref } from "@/lib/places";
import { CodeView, type CodeLanguage } from "./code-view";

type Output = "json" | "min" | "sorted" | "yaml" | "csv" | "ts";

const OUTPUTS: Array<{ id: Output; label: string; ext: string; type: string; language: CodeLanguage }> = [
  { id: "json", label: "JSON", ext: "json", type: "application/json", language: "json" },
  { id: "min", label: "Minified", ext: "json", type: "application/json", language: "json" },
  { id: "sorted", label: "Sorted keys", ext: "json", type: "application/json", language: "json" },
  { id: "yaml", label: "YAML", ext: "yaml", type: "application/yaml", language: "yaml" },
  { id: "csv", label: "CSV", ext: "csv", type: "text/csv", language: "plain" },
  { id: "ts", label: "TypeScript", ext: "ts", type: "text/plain", language: "typescript" },
];

const EXAMPLES = ["$.items[*].name", "$..id", "$.items[?(@.price > 10)]", "$.items[0:3]"];

/**
 * Query a JSON or YAML file and see the result in another form: pretty, minified, sorted, YAML, CSV
 * or TypeScript types. Copy it or save it as a new file next to the original; the file itself is unchanged.
 */
export function JsonOutput({ file, value, onClose }: { file: FileRecord; value: unknown; onClose: () => void }) {
  const { createFile } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [path, setPath] = useState("");
  const [kind, setKind] = useState<Output>("json");
  const q = useDeferredValue(path);
  const result = useMemo(() => query(value, q), [value, q]);
  /** One match is shown as itself; several as a list. */
  const picked = result.ok ? (q.trim() && result.values.length !== 1 ? result.values : result.values[0]) : undefined;

  const sync = useMemo((): { text: string } | { error: string } | null => {
    if (!result.ok || picked === undefined) return { text: "" };
    try {
      if (kind === "json") return { text: JSON.stringify(picked, null, 2) + "\n" };
      if (kind === "min") return { text: JSON.stringify(picked) };
      if (kind === "sorted") return { text: JSON.stringify(sortKeys(picked), null, 2) + "\n" };
      if (kind === "csv") return { text: toCsv(picked) };
      if (kind === "ts") return { text: typescript(picked) };
      return null;
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [picked, kind, result.ok]);
  // YAML's writer loads on first use.
  const [yaml, setYaml] = useState<{ of: unknown; text: string } | null>(null);
  useEffect(() => {
    if (kind !== "yaml" || picked === undefined) return;
    let live = true;
    void import("yaml").then((Y) => live && setYaml({ of: picked, text: Y.stringify(picked) }));
    return () => {
      live = false;
    };
  }, [kind, picked]);
  const text = sync ?? (yaml && yaml.of === picked ? { text: yaml.text } : { text: "" });

  const out = OUTPUTS.find((o) => o.id === kind)!;
  const body = "text" in text ? text.text : "";

  const save = async () => {
    const base = splitName(file.name).base;
    const name = `${base}${q.trim() ? " (query)" : ""}${kind === "min" ? ".min" : kind === "sorted" ? " (sorted)" : ""}.${out.ext}`;
    const made = await createFile(name, file.folderId, new Blob([body], { type: `${out.type};charset=utf-8` }));
    toast.show({ message: `Saved “${made.name}” next to this file.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
  };

  return (
    <section aria-label="Query and output" className="crate-slide-in flex min-h-0 w-[46%] min-w-[300px] shrink-0 flex-col border-l border-line-subtle bg-app max-md:w-full">
      <div className="flex items-center gap-2 border-b border-line-subtle px-3 py-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-sm border border-line bg-surface px-2 focus-within:shadow-focus">
          <Search size={13} aria-hidden className="shrink-0 text-ink-3" />
          <span className="sr-only">Query (JSONPath)</span>
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="Query, e.g. $.items[*].name"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent font-mono text-xs text-ink outline-none placeholder:font-sans placeholder:text-ink-3"
          />
        </label>
        <button type="button" aria-label="Close query and output" onClick={onClose} className="grid size-7 place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink">
          <X size={14} aria-hidden />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-b border-line-subtle px-3 py-1.5 text-xs">
        {result.ok ? (
          <span className="mr-auto text-ink-2" aria-live="polite">
            {q.trim() ? `${result.values.length.toLocaleString()} ${result.values.length === 1 ? "match" : "matches"}` : "Whole file"}
          </span>
        ) : (
          <span role="alert" className="mr-auto text-danger">
            {result.error}
          </span>
        )}
        <div role="radiogroup" aria-label="Output as" className="flex flex-wrap rounded-sm bg-sunken p-0.5">
          {OUTPUTS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={kind === o.id}
              onClick={() => setKind(o.id)}
              className={cx("rounded-[5px] px-2 py-0.5 text-2xs font-medium", kind === o.id ? "bg-surface text-ink shadow-1" : "text-ink-2 hover:text-ink")}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {!q.trim() ? (
        <p className="border-b border-line-subtle px-3 py-1.5 text-2xs text-ink-3">
          Try{" "}
          {EXAMPLES.map((ex, i) => (
            <span key={ex}>
              {i ? ", " : ""}
              <button type="button" onClick={() => setPath(ex)} className="font-mono text-accent hover:underline">
                {ex}
              </button>
            </span>
          ))}
          . A query picks parts of the file; the output shows them in the form you choose.
        </p>
      ) : null}
      <div className="min-h-0 flex-1">
        {"error" in text ? (
          <p role="alert" className="p-4 text-sm text-ink-2">
            {text.error}
          </p>
        ) : (
          <CodeView text={body} language={out.language} label={`Output as ${out.label}`} wrap={kind === "min"} />
        )}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-line-subtle px-3 py-2">
        <Button size="sm" variant="ghost" icon={<Copy size={14} aria-hidden />} disabled={!body} onClick={() => void navigator.clipboard.writeText(body).then(() => toast.show({ message: "Copied." }))}>
          Copy
        </Button>
        <Button size="sm" icon={<FilePlus2 size={14} aria-hidden />} disabled={!body} onClick={() => void save()}>
          Save as {out.ext.toUpperCase()} file
        </Button>
      </div>
    </section>
  );
}
