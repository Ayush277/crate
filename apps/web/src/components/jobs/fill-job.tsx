"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, inputClass, Tooltip } from "@crate/ui";
import { FileCheck2, Loader2, PenLine, Plus, Quote, Square, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { readableByAi } from "@/lib/ai/readable";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { seesPictures } from "@/lib/ai/ai";
import { answersFor, askedOn, valuesOf, type Answer, type Asked } from "@/lib/ai/fill";
import { fillForm, readForm } from "@/lib/pdf/forms";
import { fileHref } from "@/lib/places";
import { spotLabel } from "@/lib/spot";
import { AiNote, DropFiles, FileChip, useProof, useStartFiles, useStopper } from "./parts";

/** A PDF form, filled from the person's own papers. Nothing is saved until they've looked at it. */
export default function FillJob() {
  const start = useStartFiles();
  const { snapshot, getBytes, createFile } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const ai = useAi();
  const read = useReadings();
  const { show, proof, pane } = useProof();
  const [picked, setPicked] = useState<string | null>(null);
  const [papers, setPapers] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ id: string; asked: Asked[]; problem?: string } | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { busy, run, stop } = useStopper();
  const file = snapshot.files.find((f) => f.id === (picked ?? start[0]?.id) && f.formatId === "pdf") ?? null;
  const from = papers.flatMap((id) => snapshot.files.find((f) => f.id === id) ?? []);

  useEffect(() => {
    if (!file) return;
    let live = true;
    void (async () => {
      try {
        const blob = await getBytes(file);
        if (!blob) throw new Error("Crate couldn't open this file.");
        const { fields } = await readForm(new Uint8Array(await blob.arrayBuffer()));
        const asked = fields.length ? await askedOn(blob, fields) : [];
        if (!live) return;
        setForm({ id: file.id, asked });
        setAnswers(Object.fromEntries(fields.flatMap((f): [string, Answer][] => (f.value ? [[f.name, { value: f.value, state: "form" }]] : []))));
      } catch (e) {
        if (live) setForm({ id: file.id, asked: [], problem: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => void (live = false);
  }, [file, getBytes]);

  const go = () =>
    run(async (signal) => {
      if (!form || !requireAccount("ask")) return;
      const settings = await ai.start();
      if (!settings) return;
      setProblem(null);
      try {
        const eyes = seesPictures(settings);
        const readings = (await Promise.all(papers.map(read))).map((r) => (eyes ? r : { ...r, picture: undefined }));
        const got = await answersFor(settings, form.asked, readings, signal);
        // What the person typed stays. What the form came with gives way to an answer from their papers, and says so.
        setAnswers((a) => {
          const next = { ...a };
          for (const [name, x] of Object.entries(got)) {
            const had = a[name];
            if (had?.state === "mine" || x.state === "none") continue;
            next[name] = had?.state === "form" && had.value !== x.value ? { ...x, state: "look", why: `The form had “${String(had.value)}”. Check it.` } : x;
          }
          return next;
        });
      } catch (e) {
        if (!signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
      }
    });

  const save = async () => {
    if (!file || !requireAccount("create")) return;
    setSaving(true);
    try {
      const blob = await getBytes(file);
      if (!blob) throw new Error("Crate couldn't open this file.");
      const bytes = await fillForm(new Uint8Array(await blob.arrayBuffer()), valuesOf(answers));
      const made = await createFile(`${file.name.replace(/\.pdf$/i, "")} (filled).pdf`, file.folderId, new Blob([bytes as BlobPart], { type: "application/pdf" }));
      navigate(fileHref(made.id));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const type = (name: string, value: string | boolean) => setAnswers((a) => ({ ...a, [name]: { value, state: "mine" } }));

  if (!file) return <DropFiles title="Which form do you need to fill?" note="A PDF with boxes to type in. Crate reads your own papers (ID, marksheet, old form, bank letter), fills what it can, and shows where each answer came from." accept={(f: FileRecord) => f.formatId === "pdf"} icon={<PenLine size={22} aria-hidden />} action="Choose the form" onFiles={([f]) => f && setPicked(f.id)} />;
  const ready = form?.id === file.id ? form : null;
  const filled = Object.values(answers).filter((a) => a.value !== "" && a.value !== false).length;
  const look = Object.values(answers).filter((a) => a.state === "look").length;
  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <FileChip
            file={file}
            onRemove={
              busy
                ? undefined
                : () => {
                    setPicked("");
                    setForm(null);
                    setAnswers({});
                    if (start[0]) navigate("/app/tools/?t=fill");
                  }
            }
          />
          {ready?.asked.length ? <span className="text-xs text-ink-3">{ready.asked.length} boxes</span> : null}
        </div>
        {!ready ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> Reading the form…
          </p>
        ) : !ready.asked.length ? (
          <div className="space-y-3 rounded-xl border border-line-subtle bg-surface p-4 text-sm text-ink">
            <p>{ready.problem ?? "This PDF has no boxes to type in; it's only the picture of a form. Open it and use Annotate to write on it."}</p>
            <Button size="sm" onClick={() => navigate(fileHref(file.id))}>
              Open it
            </Button>
          </div>
        ) : (
          <>
            <section aria-label="Your papers" className="space-y-2 rounded-xl border border-line-subtle bg-surface p-4">
              <h3 className="text-sm font-semibold text-ink">Take the answers from</h3>
              <div className="flex flex-wrap items-center gap-2">
                {from.map((f) => (
                  <FileChip key={f.id} file={f} onRemove={() => setPapers((p) => p.filter((x) => x !== f.id))} />
                ))}
                <Button size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => setAdding(true)}>
                  {from.length ? "Add more" : "Choose your papers"}
                </Button>
                {from.length ? (
                  busy ? (
                    <Button size="sm" icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
                      Stop
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" icon={<PenLine size={13} aria-hidden />} onClick={() => void go()}>
                      Fill what you can
                    </Button>
                  )
                ) : null}
              </div>
              {busy ? (
                <p role="status" className="flex items-center gap-2 text-xs text-ink-2">
                  <Loader2 size={13} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> Reading your papers…
                </p>
              ) : null}
              <AiNote without="Filling from your papers needs an AI. You can also type the answers below." />
            </section>
            {problem ? (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
                <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" /> {problem}
              </p>
            ) : null}
            <ul className="crate-solid divide-y divide-line-subtle rounded-xl border border-line-subtle bg-raised">
              {ready.asked.map(({ field: f, label }) => {
                const a = answers[f.name] ?? { value: f.kind === "checkbox" ? false : "", state: "none" as const };
                const where = a.spot ? spotLabel(a.spot) : "";
                const tone = a.state === "look" ? "border-warn/50 bg-warn/10" : "";
                return (
                  <li key={f.name} className="grid items-center gap-x-4 gap-y-1.5 px-4 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,150px)]">
                    <label htmlFor={`fill-${f.name}`} className="text-sm text-ink-2">
                      {label}
                    </label>
                    {f.kind === "checkbox" ? (
                      <input id={`fill-${f.name}`} type="checkbox" checked={a.value === true} onChange={(e) => type(f.name, e.target.checked)} className="size-4 accent-[var(--accent)]" />
                    ) : f.kind === "choice" || f.kind === "radio" ? (
                      <select id={`fill-${f.name}`} className={cx(inputClass, "h-8", tone)} value={String(a.value)} onChange={(e) => type(f.name, e.target.value)}>
                        <option value="">Not chosen</option>
                        {f.options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : f.multiline ? (
                      <textarea id={`fill-${f.name}`} rows={2} className={cx(inputClass, "py-1.5", tone)} value={String(a.value)} onChange={(e) => type(f.name, e.target.value)} />
                    ) : (
                      <input id={`fill-${f.name}`} className={cx(inputClass, "h-8", tone)} value={String(a.value)} maxLength={f.maxLength ?? undefined} onChange={(e) => type(f.name, e.target.value)} />
                    )}
                    {a.file && a.state !== "mine" && a.state !== "form" ? (
                      <Tooltip content={a.why ?? `“${a.quote ?? ""}”`}>
                        <button type="button" onClick={() => a.file && show({ id: a.file.id, name: a.file.name, ...(a.spot?.page ? { page: a.spot.page } : {}), ...(a.spot?.text ? { text: a.spot.text } : {}), quote: a.quote ?? String(a.value) })} className={cx("inline-flex w-fit max-w-full items-center gap-1 rounded-xs px-1.5 py-0.5 text-2xs font-medium outline-none focus-visible:shadow-focus", a.state === "ok" ? "bg-accent/10 text-accent hover:bg-accent/20" : "bg-warn/12 text-warn hover:bg-warn/20")}>
                          <Quote size={10} aria-hidden className="shrink-0" />
                          <span className="truncate">{[a.state === "look" ? "Check" : "", a.file.name.replace(/\.[^.]+$/, "").slice(0, 16), where].filter(Boolean).join(" · ")}</span>
                        </button>
                      </Tooltip>
                    ) : (
                      <span className="text-2xs text-ink-3">{a.state === "mine" ? "Typed by you" : a.state === "form" && a.value ? "In the form already" : ""}</span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-2">
                {filled} of {ready.asked.length} filled{look ? `, ${look} to check` : ""}. Sign it yourself after it opens.
              </p>
              <Button variant="primary" disabled={!filled || saving} icon={saving ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FileCheck2 size={14} aria-hidden />} onClick={() => void save()}>
                Save the filled form
              </Button>
            </div>
          </>
        )}
      </div>
      {proof ? pane : null}
      {adding ? <PickFiles title="Your papers" many action="Use" accept={(f) => f.id !== file.id && f.formatId !== "canvas" && readableByAi(f)} onPick={(fs) => setPapers((p) => [...new Set([...p, ...fs.map((f) => f.id)])].slice(0, 12))} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
