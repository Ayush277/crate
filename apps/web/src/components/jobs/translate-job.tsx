"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, inputClass } from "@crate/ui";
import { ArrowRight, Languages, Loader2, Square, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { readableByAi } from "@/lib/ai/readable";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { groupsOf, keeps, LANGUAGES, piecesOf, putBack, roomForLines, translateGroup, type Piece } from "@/lib/ai/translate";
import { fileHref } from "@/lib/places";
import { AiNote, DropFiles, FileChip, Progress, useStartFiles, useStopper } from "./parts";

const LAST = "crate.translate-to";
const lastLanguage = () => {
  try {
    return LANGUAGES.find((l) => l.id === localStorage.getItem(LAST))?.id ?? "Hindi";
  } catch {
    return "Hindi";
  }
};
const canUse = (f: FileRecord) => f.formatId !== "canvas" && readableByAi(f);

export default function TranslateJob() {
  const start = useStartFiles();
  const { snapshot, getBytes, createFile } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const ai = useAi();
  const read = useReadings();
  const [picked, setPicked] = useState<string | null>(null);
  const [to, setTo] = useState(lastLanguage);
  const [at, setAt] = useState<{ done: number; of: number } | null>(null);
  const [shown, setShown] = useState<{ text: string; to: string; odd: boolean }[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: string; name: string; odd: number; left: number } | null>(null);
  // What's translated so far, so stopping or a free limit loses nothing.
  const [kept, setKept] = useState<{ key: string; map: Map<string, { to: string; odd: boolean }> }>({ key: "", map: new Map() });
  const { busy, run, stop } = useStopper();
  const file = snapshot.files.find((f) => f.id === (picked ?? start[0]?.id)) ?? null;
  const language = LANGUAGES.find((l) => l.id === to)!;

  const go = () =>
    run(async (signal) => {
      if (!file || !requireAccount("ask")) return;
      const settings = await ai.start();
      if (!settings) return;
      setProblem(null);
      setMade(null);
      const key = `${file.id}:${file.modifiedAt}:${to}`;
      const map = kept.key === key ? kept.map : new Map<string, { to: string; odd: boolean }>();
      setKept({ key, map });
      try {
        const r = await read(file.id);
        const blob = await getBytes(file);
        if (!blob) throw new Error("Crate couldn't open this file.");
        const pieces: Piece[] = await piecesOf(r, blob);
        if (!pieces.length) throw new Error("There are no words to translate in this file.");
        const groups = groupsOf(pieces.filter((p) => !map.has(p.text)), roomForLines(settings));
        setShown([]);
        setAt({ done: 0, of: groups.length });
        for (const [i, g] of groups.entries()) {
          signal.throwIfAborted();
          const got = await translateGroup(settings, g, to, signal);
          got.forEach((v, k) => map.set(k, v));
          setAt({ done: i + 1, of: groups.length });
          setShown((x) => [...x, ...g.flatMap((p) => (got.has(p.text) ? [{ text: p.text, ...got.get(p.text)! }] : []))].slice(-60));
        }
        const base = file.name.replace(/\.[^.]+$/, "");
        const out = await putBack(r, blob, pieces, map, `${base} (${to})`);
        const rec = await createFile(`${base} (${to}).${out.ext}`, file.folderId, out.blob);
        setMade({ id: rec.id, name: rec.name, odd: pieces.filter((p) => map.get(p.text)?.odd).length, left: pieces.filter((p) => !map.has(p.text)).length });
      } catch (e) {
        if (!signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
      }
    });

  if (!file) return <DropFiles title="What should Crate translate?" note="Word, PowerPoint, Excel and text files keep their layout, tables and pictures. A PDF or a scan comes out as a Word file." accept={canUse} icon={<Languages size={22} aria-hidden />} action="Choose a file" onFiles={([f]) => f && setPicked(f.id)} />;
  return (
    <div className="max-w-[760px] space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <FileChip
          file={file}
          onRemove={
            busy
              ? undefined
              : () => {
                  setPicked("");
                  setMade(null);
                  if (start[0]) navigate("/app/tools/?t=translate");
                }
          }
        />
        <ArrowRight size={15} aria-hidden className="text-ink-3" />
        <span className="w-[210px]">
        <select
          aria-label="Language"
          className={cx(inputClass, "h-8")}
          value={to}
          disabled={busy}
          onChange={(e) => {
            setTo(e.target.value);
            setMade(null);
            try {
              localStorage.setItem(LAST, e.target.value);
            } catch {
              /* not remembered */
            }
          }}
        >
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.own === l.label ? l.label : `${l.label} · ${l.own}`}
            </option>
          ))}
        </select>
        </span>
        {busy ? (
          <Button icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
            Stop
          </Button>
        ) : (
          <Button variant="primary" icon={<Languages size={14} aria-hidden />} onClick={() => void go()}>
            {kept.map.size && !made && kept.key === `${file.id}:${file.modifiedAt}:${to}` ? "Carry on" : `Translate to ${language.label}`}
          </Button>
        )}
      </div>
      {keeps(file) === "words" ? <p className="text-xs text-ink-2">This kind of file can&apos;t be written back as it was, so you get a Word file with the same words in order.</p> : null}
      {busy ? (
        <div className="space-y-2">
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" />
            {at ? `Part ${Math.min(at.done + 1, at.of)} of ${at.of}` : "Reading the file…"}
          </p>
          <Progress done={at?.done ?? 0} of={at?.of ?? 1} label="Translated" />
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5 text-sm text-ink">
          <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" />
          {problem} {kept.map.size ? "What's translated so far is kept: press Carry on." : ""}
        </p>
      ) : null}
      {made ? (
        <div className="space-y-2 rounded-xl border border-line bg-raised p-4">
          <p className="text-sm font-semibold text-ink">{made.name} is ready</p>
          <p className="text-xs text-ink-2">
            {made.odd ? `${made.odd} ${made.odd === 1 ? "line has" : "lines have"} a number that changed. They're marked below; check them. ` : "Crate checked that every number is still there. "}
            {made.left ? `${made.left} ${made.left === 1 ? "line" : "lines"} couldn't be translated and stay as they were. ` : ""}
            Your own file wasn&apos;t touched.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" onClick={() => navigate(fileHref(made.id))}>
              Open it
            </Button>
            <Button size="sm" onClick={() => navigate(`${fileHref(file.id)}&with=${made.id}`)}>
              See both side by side
            </Button>
          </div>
        </div>
      ) : null}
      {shown.length ? (
        <ul className="crate-solid max-h-[420px] divide-y divide-line-subtle overflow-y-auto rounded-xl border border-line-subtle bg-raised">
          {(made ? [...shown].sort((a, b) => Number(b.odd) - Number(a.odd)) : [...shown].reverse()).map((x, i) => (
            <li key={i} className={cx("grid gap-x-5 gap-y-1 px-3.5 py-2.5 text-sm leading-[1.55] sm:grid-cols-2", x.odd && "bg-warn/8")}>
              <span className="text-ink-3 [overflow-wrap:anywhere]">{x.text}</span>
              <span lang={undefined} dir="auto" className="text-ink [overflow-wrap:anywhere]">
                {x.to}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <AiNote without="Translating needs an AI." />
    </div>
  );
}
