"use client";

import { Button, cx, Dialog, IconButton, TextField, useToast } from "@crate/ui";
import { Copy, Play, Plus, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import type { CellValue, Row } from "@/lib/sheets/book";
import { applyValues, checkResult, MACRO_TIMEOUT_MS, macroDocument, MACROS_KEY, readMacros, STARTER_MACROS, valuesOf, type Macro } from "@/lib/sheets/macro";
import { logActivity } from "@/lib/library/audit";

const listeners = new Set<() => void>();
let cache: { raw: string | null; list: Macro[] } | null = null;
function read(): Macro[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(MACROS_KEY);
  } catch {
    /* private mode */
  }
  if (!cache || cache.raw !== raw) cache = { raw, list: readMacros(raw) };
  return cache.list;
}
function save(list: Macro[]) {
  try {
    localStorage.setItem(MACROS_KEY, JSON.stringify(list));
  } catch {
    /* full */
  }
  listeners.forEach((l) => l());
}
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

/** Runs a macro in a throwaway sandboxed frame: no network, no storage, no access to Crate. */
export function runMacro(code: string, rows: CellValue[][], info: { column: number; row: number; sheet: string }): Promise<{ rows: unknown; logs: string[] }> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
    let started = false;
    const done = (fn: () => void) => {
      clearTimeout(timer);
      removeEventListener("message", onMessage);
      frame.remove();
      fn();
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || !e.data || e.data.crate !== id) return;
      const { type, payload } = e.data as { type: string; payload: { rows?: unknown; logs?: unknown; message?: unknown } };
      const logs = Array.isArray(payload?.logs) ? payload.logs.map(String).slice(0, 200) : [];
      if (type === "ready" && !started) {
        started = true;
        clearTimeout(timer);
        timer = setTimeout(() => done(() => reject(new Error(`The macro didn't finish within ${MACRO_TIMEOUT_MS / 1000} seconds, so it was stopped.`))), MACRO_TIMEOUT_MS);
        frame.contentWindow?.postMessage({ crate: id, rows, info }, "*");
      } else if (type === "done") done(() => resolve({ rows: payload.rows, logs }));
      else if (type === "error") done(() => reject(Object.assign(new Error(String(payload?.message ?? "The macro failed.")), { logs })));
    };
    // If the sandbox never starts, scripts in frames are blocked here (the Mac app allows none).
    let timer = setTimeout(() => done(() => reject(new Error("Macros can't run here: this app blocks scripts in sandboxed frames. Use Crate in a web browser."))), 4000);
    addEventListener("message", onMessage);
    frame.srcdoc = macroDocument(id, code);
    document.body.appendChild(frame);
  });
}

/** The Macros window: pick or write a macro, run it on this sheet, see what changed. */
export function MacroDialog({ rows, sheet, active, readOnly, onApply, onClose }: { rows: Row[]; sheet: string; active: { r: number; c: number }; readOnly: boolean; onApply: (rows: Row[], summary: string) => void; onClose: () => void }) {
  const macros = useSyncExternalStore(subscribe, read, () => STARTER_MACROS);
  const toast = useToast();
  const [selected, setSelected] = useState<string>(macros[0]?.id ?? "");
  const current = macros.find((m) => m.id === selected) ?? null;
  const [draft, setDraft] = useState<{ id: string; name: string; code: string } | null>(null);
  const edit = draft && draft.id === selected ? draft : current ? { id: current.id, name: current.name, code: current.code } : null;
  const [state, setState] = useState<{ kind: "idle" | "running" } | { kind: "error"; message: string; logs: string[] } | { kind: "done"; logs: string[] }>({ kind: "idle" });
  const dirty = !!(edit && current && (edit.name !== current.name || edit.code !== current.code));

  const persist = () => {
    if (!edit) return;
    save(macros.map((m) => (m.id === edit.id ? { ...m, name: edit.name.trim() || "Macro", code: edit.code, updatedAt: Date.now() } : m)));
    setDraft(null);
  };
  const add = (from?: Macro) => {
    const m: Macro = { id: crypto.randomUUID(), name: from ? `${from.name} copy` : "New macro", code: from?.code ?? "// rows is a list of rows; each row is a list of values.\n// Return the rows you want. info.column / info.row are the selected cell (0 = first).\nreturn rows;", updatedAt: Date.now() };
    save([...macros, m]);
    setSelected(m.id);
    setDraft(null);
  };
  const remove = (m: Macro) => {
    const before = macros;
    save(macros.filter((x) => x.id !== m.id));
    setSelected(macros.find((x) => x.id !== m.id)?.id ?? "");
    toast.show({ message: `Deleted “${m.name}”.`, action: { label: "Undo", onClick: () => save(before) } });
  };
  const run = async () => {
    if (!edit) return;
    setState({ kind: "running" });
    try {
      const out = await runMacro(edit.code, valuesOf(rows), { column: active.c, row: active.r, sheet });
      const checked = checkResult(out.rows);
      if (!checked.ok) return setState({ kind: "error", message: checked.message, logs: out.logs });
      const r = applyValues(rows, checked.rows);
      const parts = [`${r.changed.toLocaleString()} cell${r.changed === 1 ? "" : "s"} changed`, r.added ? `${r.added} row${r.added === 1 ? "" : "s"} added` : "", r.removed ? `${r.removed} row${r.removed === 1 ? "" : "s"} removed` : ""].filter(Boolean);
      const summary = `“${edit.name}”: ${parts.join(", ")}.`;
      if (r.changed || r.added || r.removed) {
        onApply(r.rows, summary);
        void logActivity("macro", sheet, summary);
      }
      setState({ kind: "done", logs: [...out.logs, r.changed || r.added || r.removed ? `${summary} Undo with ⌘Z / Ctrl+Z.` : "Nothing changed."] });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e), logs: (e as { logs?: string[] }).logs ?? [] });
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Macros"
      description="Small JavaScript programs that change this sheet's values. They run sandboxed, with no network or storage, see only this sheet, and every run is one undo step. Kept on this device. Macros inside Excel files (VBA) never run."
      width={820}
      footer={
        <>
          {dirty ? (
            <Button variant="ghost" className="mr-auto" onClick={persist}>
              Save changes
            </Button>
          ) : (
            <span className="mr-auto" />
          )}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" icon={<Play size={14} aria-hidden />} disabled={!edit || readOnly || state.kind === "running"} onClick={() => void run()}>
            {state.kind === "running" ? "Running…" : `Run on “${sheet}”`}
          </Button>
        </>
      }
    >
      <div className="grid min-h-[360px] grid-cols-1 gap-3 sm:grid-cols-[200px_1fr]">
        <div className="flex flex-col gap-1">
          <ul aria-label="Macros" className="max-h-[300px] flex-1 overflow-auto rounded-md border border-line-subtle py-1">
            {macros.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => (setSelected(m.id), setState({ kind: "idle" }))} aria-current={m.id === selected} className={cx("w-full truncate px-2.5 py-1 text-left text-sm outline-none focus-visible:shadow-focus", m.id === selected ? "bg-selected text-ink" : "text-ink-2 hover:bg-sunken")}>
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" icon={<Plus size={13} aria-hidden />} onClick={() => add()}>
            New macro
          </Button>
        </div>
        {edit ? (
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-end gap-1">
              <TextField label="Name" value={edit.name} maxLength={80} onChange={(e) => setDraft({ ...edit, name: e.target.value })} className="flex-1" />
              <IconButton label="Duplicate this macro" size="sm" onClick={() => current && add(current)}>
                <Copy size={13} aria-hidden />
              </IconButton>
              <IconButton label="Delete this macro" size="sm" onClick={() => current && remove(current)}>
                <Trash2 size={13} aria-hidden />
              </IconButton>
            </div>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              <span className="text-ink-2">Code</span>
              <textarea
                value={edit.code}
                spellCheck={false}
                onChange={(e) => setDraft({ ...edit, code: e.target.value.slice(0, 20_000) })}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    e.preventDefault();
                    const t = e.currentTarget;
                    const at = t.selectionStart;
                    setDraft({ ...edit, code: `${edit.code.slice(0, at)}  ${edit.code.slice(t.selectionEnd)}` });
                    requestAnimationFrame(() => t.setSelectionRange(at + 2, at + 2));
                  }
                }}
                className="min-h-[220px] flex-1 resize-y rounded-sm border border-line bg-surface px-2.5 py-2 font-mono text-xs text-ink outline-none focus-visible:shadow-focus"
              />
            </label>
            <p className="text-2xs text-ink-3">
              Gets <code>rows</code> (values only; formulas are kept where a value doesn&apos;t change) and <code>info</code> (selected <code>row</code>, <code>column</code>, <code>sheet</code>). Return the new rows. <code>console.log</code> output shows below. Stopped after {MACRO_TIMEOUT_MS / 1000} seconds.
            </p>
            {state.kind === "error" || state.kind === "done" ? (
              <div role="status" className={cx("max-h-32 overflow-auto rounded-md border px-2.5 py-1.5 font-mono text-2xs", state.kind === "error" ? "border-danger/40 text-danger" : "border-line-subtle text-ink-2")}>
                {state.logs.map((l, i) => (
                  <div key={i} className="whitespace-pre-wrap">
                    {l}
                  </div>
                ))}
                {state.kind === "error" ? <div className="whitespace-pre-wrap">{state.message}</div> : null}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-ink-3">No macros. Make one with New macro.</p>
        )}
      </div>
    </Dialog>
  );
}
