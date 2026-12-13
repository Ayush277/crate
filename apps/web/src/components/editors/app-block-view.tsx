"use client";

import { logActivity } from "@/lib/library/audit";
import { Button, cx, Dialog, IconButton } from "@crate/ui";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Code2, RotateCw, ShieldCheck, Shapes, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { APP_STARTERS, appDocument, checkData, docTables, MAX_CODE, type AppAccess } from "@/lib/docs/app-block";

const isDark = () => document.documentElement.classList.contains("dark") || document.documentElement.dataset.theme === "dark";

/** The live view of an interactive block inside the editor. */
export function AppBlockView({ node, updateAttributes, deleteNode, editor, selected }: NodeViewProps) {
  const { name, code, data, access, granted } = node.attrs as { name: string; code: string; data: unknown; access: AppAccess; granted: boolean };
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(80);
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [run, setRun] = useState(0);
  const id = useId();
  const editable = editor.isEditable;
  const allowed = access === "tables" && granted;
  // The page is built once per run, from the data saved so far, so typing in the block doesn't reload it.
  const srcDoc = useMemo(
    () => appDocument({ id, code, data, tables: allowed ? docTables(editor.getJSON()) : null, dark: isDark() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `data` is read when the block (re)starts only
    [id, code, allowed, run],
  );

  useEffect(() => {
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data as { crate?: unknown; type?: unknown; payload?: unknown } | null;
      if (!m || m.crate !== id) return;
      if (m.type === "ready") setState("ready");
      else if (m.type === "size" && typeof m.payload === "number") setHeight(Math.max(48, Math.min(800, m.payload)));
      else if (m.type === "error") setProblem(`The block hit an error: ${String(m.payload).slice(0, 200)}`);
      else if (m.type === "save") {
        if (!editable) return setProblem("This document is read-only, so the block's changes aren't kept.");
        const checked = checkData(m.payload);
        if (!checked.ok) return setProblem(checked.reason);
        setProblem(null);
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => updateAttributes({ data: checked.value }), 300);
      }
    };
    window.addEventListener("message", onMessage);
    // Inline scripts are blocked where the page's own security policy forbids them (the Mac app).
    const timer = setTimeout(() => setState((s) => (s === "loading" ? "blocked" : s)), 4000);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(timer);
      clearTimeout(saveTimer);
    };
  }, [id, editable, updateAttributes, srcDoc]);

  return (
    <NodeViewWrapper className={cx("crate-app-block my-3 overflow-hidden rounded-lg border bg-surface", selected ? "border-accent shadow-focus" : "border-line-subtle")} data-drag-handle="">
      <div className="flex items-center gap-1 border-b border-line-subtle bg-sunken/60 px-2 py-1" contentEditable={false}>
        <Shapes size={13} aria-hidden className="text-ink-3" />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-2">{name}</span>
        <span className="hidden items-center gap-1 text-[11px] text-ink-3 sm:flex" title="Runs in a sandbox: no network, no access to your files or the rest of Crate.">
          <ShieldCheck size={12} aria-hidden /> Sandboxed
        </span>
        <IconButton label="Restart block" size="sm" onClick={() => (setState("loading"), setRun((r) => r + 1))}>
          <RotateCw size={13} aria-hidden />
        </IconButton>
        {editable ? (
          <>
            <IconButton label="Edit block code" size="sm" onClick={() => setEditing(true)}>
              <Code2 size={13} aria-hidden />
            </IconButton>
            <IconButton label="Remove block" size="sm" onClick={() => deleteNode()}>
              <Trash2 size={13} aria-hidden />
            </IconButton>
          </>
        ) : null}
      </div>
      {access === "tables" && !granted ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-line-subtle bg-selected/50 px-3 py-2 text-xs text-ink" contentEditable={false}>
          <span className="flex-1">This block asks to read the tables in this document (a read-only copy). It can&apos;t change them, reach the internet or see anything else.</span>
          {editable ? (
            <Button size="sm" onClick={() => (updateAttributes({ granted: true }), void logActivity("block-access", name || "Interactive block", "read the document's tables"))}>
              Allow
            </Button>
          ) : null}
        </div>
      ) : null}
      {state === "blocked" ? (
        <p className="px-3 py-3 text-sm text-ink-2" contentEditable={false}>
          This block can&apos;t run here: this app&apos;s security settings don&apos;t allow scripts inside documents. Open the document in Crate in a web browser to use it. Its saved data is kept.
        </p>
      ) : null}
      <iframe
        ref={frame}
        title={`Interactive block: ${name}`}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        referrerPolicy="no-referrer"
        className={cx("block w-full border-0", state === "blocked" && "hidden")}
        style={{ height }}
      />
      {problem ? (
        <p role="status" className="border-t border-line-subtle px-3 py-1.5 text-xs text-[#c2410c]" contentEditable={false}>
          {problem}
        </p>
      ) : null}
      {editing ? <CodeDialog name={name} code={code} access={access} onClose={() => setEditing(false)} onSave={(a) => (updateAttributes({ ...a, granted: a.access === "tables" ? granted : false }), setEditing(false), setState("loading"))} /> : null}
    </NodeViewWrapper>
  );
}

function CodeDialog({ name, code, access, onClose, onSave }: { name: string; code: string; access: AppAccess; onClose: () => void; onSave: (a: { name: string; code: string; access: AppAccess }) => void }) {
  const [n, setN] = useState(name);
  const [c, setC] = useState(code);
  const [a, setA] = useState(access);
  const tooBig = c.length > MAX_CODE;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Edit interactive block"
      description="HTML, CSS and JavaScript. It runs sandboxed: no network, no access to your files, and it can only keep its own data in this document."
      width={760}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={tooBig || !n.trim()} onClick={() => onSave({ name: n.trim().slice(0, 80), code: c, access: a })}>
            Save and run
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Name</span>
          <input value={n} maxLength={80} onChange={(e) => setN(e.target.value)} className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus:shadow-focus" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Code</span>
          <textarea value={c} onChange={(e) => setC(e.target.value)} spellCheck={false} rows={16} className="min-h-[240px] rounded-sm border border-line bg-surface p-2 font-mono text-xs text-ink outline-none focus:shadow-focus" />
          {tooBig ? <span className="text-xs text-[#c2410c]">The code is over {MAX_CODE / 1000} KB.</span> : null}
        </label>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={a === "tables"} onChange={(e) => setA(e.target.checked ? "tables" : "none")} className="size-4 accent-[var(--accent)]" />
          Ask to read this document&apos;s tables (as <code className="font-mono text-xs">crate.tables</code>)
        </label>
      </div>
    </Dialog>
  );
}

/** Picks a starter block to insert. */
export function AppBlockPicker({ onClose, onPick }: { onClose: () => void; onPick: (a: { name: string; code: string; access: AppAccess }) => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Add an interactive block" description="Small apps that live in the document. They run sandboxed, with no network and no access to your files." width={560}>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {APP_STARTERS.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onPick({ name: s.name, code: s.code, access: s.access })} className="flex h-full w-full flex-col items-start gap-1 rounded-md border border-line-subtle bg-surface p-3 text-left outline-none transition-shadow hover:shadow-2 focus-visible:shadow-focus">
              <span className="text-sm font-medium text-ink">{s.name}</span>
              <span className="text-xs text-ink-2">{s.description}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
