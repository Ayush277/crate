"use client";

import { Button, cx, Dialog, IconButton, Segmented, TextField, useToast } from "@crate/ui";
import { ChevronDown, Copy, Download, Loader2, Pencil, Plus, Search, Sparkles, Square, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { chooseAi } from "@/components/ai/use-ai";
import { aiReady, chat, providerLabel } from "@/lib/ai/ai";
import { fillInstructions, makeSkill, MAX_INSTRUCTIONS, placeholders, readSkills, searchSkills, skillPrompt, type Skill } from "@/lib/ai/skills";
import { downloadBlob } from "@/lib/download";
import { saveSkills, useSkills } from "./skills-store";

const area = "w-full rounded-sm border border-line bg-surface px-2.5 py-2 text-sm text-ink outline-none focus-visible:shadow-focus";

/** List, search, create, edit, duplicate, delete, import and export skills. */
export function SkillsManager({ onClose }: { onClose: () => void }) {
  const skills = useSkills();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Skill | "new" | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const shown = q.trim() ? searchSkills(skills, q.trim().replace(/^@/, "")) : skills;

  const remove = (s: Skill) => {
    const before = skills;
    saveSkills(skills.filter((x) => x.id !== s.id));
    toast.show({ message: `Deleted @${s.name}.`, action: { label: "Undo", onClick: () => saveSkills(before) } });
  };
  const duplicate = (s: Skill) => saveSkills([...skills, makeSkill({ title: `${s.title} copy`, description: s.description, instructions: s.instructions }, skills)]);
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    const incoming = readSkills(await f.text().catch(() => "{"));
    const fresh = incoming.filter((s) => !skills.some((x) => x.id === s.id));
    if (!fresh.length) return toast.show({ message: "No new skills found in that file." });
    let all = skills;
    for (const s of fresh) all = [...all, makeSkill({ title: s.title, description: s.description, instructions: s.instructions, name: s.name }, all)];
    saveSkills(all);
    toast.show({ message: `Added ${fresh.length} skill${fresh.length === 1 ? "" : "s"}.` });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Skills"
      description="Saved AI instructions. Type @name in Ask or in a document to run one; nothing runs until you press Run. Skills are kept on this device and are private to you."
      width={640}
      footer={
        <>
          <Button variant="ghost" icon={<Upload size={14} aria-hidden />} onClick={() => file.current?.click()}>
            Import
          </Button>
          <Button variant="ghost" className="mr-auto" icon={<Download size={14} aria-hidden />} disabled={!skills.length} onClick={() => downloadBlob("Crate skills.json", new Blob([JSON.stringify(skills, null, 2)], { type: "application/json" }))}>
            Export
          </Button>
          <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => setEditing("new")}>
            New skill
          </Button>
        </>
      }
    >
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => (void importFile(e.target.files?.[0]), (e.target.value = ""))} />
      <label className="mb-2 flex items-center gap-2 rounded-sm border border-line bg-surface px-2">
        <Search size={14} aria-hidden className="text-ink-3" />
        <span className="sr-only">Search skills</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search skills" className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
      {shown.length ? (
        <ul className="max-h-[50vh] divide-y divide-line-subtle overflow-auto">
          {shown.map((s) => (
            <li key={s.id} className="flex items-start gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">
                  {s.title} <span className="font-mono text-xs font-normal text-ink-3">@{s.name}</span>
                </span>
                <span className="block truncate text-xs text-ink-2">{s.description || s.instructions}</span>
              </span>
              <IconButton label={`Edit @${s.name}`} size="sm" onClick={() => setEditing(s)}>
                <Pencil size={13} aria-hidden />
              </IconButton>
              <IconButton label={`Duplicate @${s.name}`} size="sm" onClick={() => duplicate(s)}>
                <Copy size={13} aria-hidden />
              </IconButton>
              <IconButton label={`Delete @${s.name}`} size="sm" onClick={() => remove(s)}>
                <Trash2 size={13} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-sm text-ink-3">{skills.length ? "No skills match." : "No skills yet. Make one with New skill."}</p>
      )}
      {editing ? (
        <SkillEditor
          skill={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(fields) => {
            const existing = editing === "new" ? undefined : editing;
            const next = makeSkill(fields, skills, existing);
            saveSkills(existing ? skills.map((x) => (x.id === existing.id ? next : x)) : [...skills, next]);
            setEditing(null);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function SkillEditor({ skill, onClose, onSave }: { skill: Skill | null; onClose: () => void; onSave: (f: { title: string; name: string; description: string; instructions: string }) => void }) {
  const [title, setTitle] = useState(skill?.title ?? "");
  const [name, setName] = useState(skill?.name ?? "");
  const [description, setDescription] = useState(skill?.description ?? "");
  const [instructions, setInstructions] = useState(skill?.instructions ?? "");
  const fields = placeholders(instructions);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={skill ? `Edit @${skill.name}` : "New skill"}
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!title.trim() || !instructions.trim()} onClick={() => onSave({ title, name, description, instructions })}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Meeting summary" />
          <TextField label="Name after @ (optional)" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="made from the title" hint="Letters, numbers and dashes" />
        </div>
        <TextField label="Description (optional)" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Instructions</span>
          <textarea value={instructions} maxLength={MAX_INSTRUCTIONS} rows={7} onChange={(e) => setInstructions(e.target.value)} className={area} placeholder="Summarise the text for {{audience}} in five bullet points." />
          <span className="text-xs text-ink-3">Write {"{{something}}"} for a value to fill in each time you run it{fields.length ? `: ${fields.join(", ")}` : ""}.</span>
        </label>
      </div>
    </Dialog>
  );
}

export type SkillContext = { selection: string; document: string };

/**
 * Runs one skill, explicitly: it shows the instructions and asks for any inputs first, then
 * streams the result. Nothing changes in the document until Insert or Replace is pressed.
 */
export function SkillRunDialog({ skill, context, onClose, onUse }: { skill: Skill; context: SkillContext; onClose: () => void; onUse?: (text: string, mode: "insert" | "replace") => void }) {
  const { prefs, navigate } = useShell();
  const ready = aiReady(prefs);
  const [values, setValues] = useState<Record<string, string>>({});
  const [source, setSource] = useState<"selection" | "document">(context.selection.trim() ? "selection" : "document");
  const [output, setOutput] = useState("");
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [showInstr, setShowInstr] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const text = source === "selection" ? context.selection : context.document;
  const prompt = useMemo(() => skillPrompt(skill, values, text), [skill, values, text]);

  const run = async () => {
    const ctrl = new AbortController();
    stop.current = ctrl;
    setState("running");
    setOutput("");
    setError("");
    try {
      const all = await chat(prefs, prompt.system, [{ role: "user", content: prompt.prompt }], setOutput, ctrl.signal);
      setOutput(all.trim());
      setState("done");
    } catch (e) {
      if (ctrl.signal.aborted) return setState(output ? "done" : "idle");
      setError(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (o) return;
        stop.current?.abort();
        onClose();
      }}
      title={`Run @${skill.name}`}
      description={ready.ok ? `${skill.title}, with ${providerLabel(prefs)}. ${prompt.cut ? "The text is long, so only the first part is sent." : ""}` : undefined}
      width={640}
      footer={
        !ready.ok ? (
          <Button variant="primary" onClick={() => (onClose(), navigate("/app/settings/ai/"))}>
            Set up AI
          </Button>
        ) : state === "running" ? (
          <Button icon={<Square size={13} aria-hidden />} onClick={() => stop.current?.abort()}>
            Stop
          </Button>
        ) : state === "done" && output ? (
          <>
            <Button variant="ghost" className="mr-auto" onClick={() => void run()}>
              Run again
            </Button>
            <Button variant="ghost" icon={<Copy size={13} aria-hidden />} onClick={() => void navigator.clipboard.writeText(output).catch(() => {})}>
              Copy
            </Button>
            {onUse ? (
              <>
                {source === "selection" ? <Button onClick={() => onUse(output, "replace")}>Replace selection</Button> : null}
                <Button variant="primary" onClick={() => onUse(output, "insert")}>
                  Insert
                </Button>
              </>
            ) : null}
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" icon={<Sparkles size={14} aria-hidden />} disabled={!text.trim() || skill.inputs.some((i) => !values[i.key]?.trim())} onClick={() => void run()}>
              Run
            </Button>
          </>
        )
      }
    >
      {!ready.ok ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-ink-2">Skills use the AI you choose. Free ones work without a card.</p>
          <Button size="sm" variant="primary" onClick={() => void chooseAi()}>
            Choose your AI
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="rounded-md border border-line-subtle bg-sunken/50 px-3 py-2">
            <button type="button" onClick={() => setShowInstr((s) => !s)} aria-expanded={showInstr} className="flex w-full items-center gap-1 text-left text-xs font-medium text-ink-2 outline-none focus-visible:shadow-focus">
              <ChevronDown size={13} aria-hidden className={cx("transition-transform", !showInstr && "-rotate-90")} />
              What this skill tells the AI
            </button>
            {showInstr ? <p className="mt-1.5 whitespace-pre-wrap text-xs text-ink">{fillInstructions(skill.instructions, values)}</p> : null}
          </div>
          {skill.inputs.map((i) => (
            <TextField key={i.key} label={i.label} value={values[i.key] ?? ""} placeholder={i.placeholder} onChange={(e) => setValues((v) => ({ ...v, [i.key]: e.target.value }))} />
          ))}
          <Segmented
            label="Run on"
            value={source}
            onValueChange={(v) => setSource(v as "selection" | "document")}
            options={[
              ...(context.selection.trim() ? [{ value: "selection", label: `Selected text (${context.selection.trim().split(/\s+/).length} words)` }] : []),
              { value: "document", label: "Whole document" },
            ]}
          />
          {state === "running" || output ? (
            <div aria-live="polite" className="max-h-[40vh] overflow-auto whitespace-pre-wrap rounded-md border border-line-subtle bg-surface p-3 text-sm text-ink">
              {output || (
                <span className="flex items-center gap-2 text-ink-3">
                  <Loader2 size={14} aria-hidden className="animate-spin" /> Working…
                </span>
              )}
            </div>
          ) : null}
          {state === "done" && onUse ? <p className="text-xs text-ink-3">Inserted text is marked as written by AI until you accept it, and Crate keeps a restore point from just before.</p> : null}
          {state === "error" ? <p className="text-sm text-[#c2410c]">{error}</p> : null}
        </div>
      )}
    </Dialog>
  );
}

/** The @ picker shown while typing a skill name. */
export function SkillSuggestions({ items, active, onPick, style, className }: { items: Skill[]; active: number; onPick: (s: Skill) => void; style?: React.CSSProperties; className?: string }) {
  if (!items.length) return null;
  return (
    <ul role="listbox" aria-label="Skills" style={style} className={cx("z-[var(--z-dropdown)] w-72 overflow-hidden rounded-md bg-surface py-1 shadow-3", className)}>
      {items.map((s, i) => (
        <li
          key={s.id}
          role="option"
          aria-selected={i === active}
          onMouseDown={(e) => (e.preventDefault(), onPick(s))}
          className={cx("cursor-pointer px-3 py-1.5", i === active ? "bg-selected" : "hover:bg-sunken")}
        >
          <span className="block text-sm text-ink">
            <span className="font-mono text-xs text-accent">@{s.name}</span> {s.title}
          </span>
          {s.description ? <span className="block truncate text-xs text-ink-3">{s.description}</span> : null}
        </li>
      ))}
    </ul>
  );
}
