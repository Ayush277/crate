"use client";

import { useAccount } from "@/components/account/account-context";
import SignUpWall from "@/components/account/sign-up-wall";
import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, Segmented, TextField, useToast } from "@crate/ui";
import { Circle, Loader2, Pause, Play, Sparkles, Square, ListTodo } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import { chooseAi } from "@/components/ai/use-ai";
import { aiReady, chat, providerLabel } from "@/lib/ai/ai";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { toolHref } from "@/lib/tools/list";
import { isMeetingFile, MEETING_FOLDER_KEY, meetingFileName, meetingMarkdown, PLATFORMS, stamp, STRUCTURE_SYSTEM, structurePrompt, type Meeting, type Platform, type TranscriptLine } from "@/lib/meetings";
import { fileHref } from "@/lib/places";
import { applyVoiceCommands, ERRORS, recognitionCtor, voiceLang, type Recognition } from "@/lib/voice";

// A tiny store so any command or button can open the meeting notes window.
let openState = false;
const subs = new Set<() => void>();
export function openMeetingNotes() {
  openState = true;
  subs.forEach((f) => f());
}
function closeMeetingNotes() {
  openState = false;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** Mounted once in the app shell. */
export function MeetingNotesHost() {
  const open = useSyncExternalStore(subscribe, () => openState, () => false);
  const { guest } = useAccount();
  if (!open) return null;
  return guest ? <SignUpWall feature="create" onClose={closeMeetingNotes} /> : <MeetingNotes onClose={closeMeetingNotes} />;
}

type Capture = "off" | "listening" | "paused";

function MeetingNotes({ onClose }: { onClose: () => void }) {
  const { prefs, navigate } = useShell();
  const { snapshot, createFile, saveContent } = useLibrary();
  const toast = useToast();
  const [startedAt] = useState(() => Date.now());
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<Platform>("Google Meet");
  const [attendees, setAttendees] = useState("");
  const [notes, setNotes] = useState("");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [interim, setInterim] = useState("");
  const [capture, setCapture] = useState<Capture>("off");
  const [consent, setConsent] = useState(false);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [structured, setStructured] = useState("");
  const [structuring, setStructuring] = useState(false);
  const [keepTranscript, setKeepTranscript] = useState(true);
  const [folderId, setFolderId] = useState<string>(() => {
    try {
      return localStorage.getItem(MEETING_FOLDER_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [saved, setSaved] = useState<FileRecord | null>(null);
  const [tab, setTab] = useState<"capture" | "notes" | "history">("capture");
  const rec = useRef<Recognition | null>(null);
  const want = useRef<Capture>("off");
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const stopAi = useRef<AbortController | null>(null);
  const Ctor = useSyncExternalStore(subscribe, () => recognitionCtor(), () => null);

  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const folders = useMemo(() => snapshot.folders.filter((f) => !f.trashedAt).map((f) => ({ id: f.id, label: [...folderPath(fm, f.id).map((x) => x.name)].join(" / ") || f.name })).sort((a, b) => a.label.localeCompare(b.label)), [snapshot.folders, fm]);
  const history = useMemo(() => snapshot.files.filter((f) => isMeetingFile(f.name) && fileActive(fm, f)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 50), [snapshot.files, fm]);
  const meeting: Meeting = { title, platform, attendees, startedAt, endedAt, notes, transcript };

  const listen = () => {
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = voiceLang();
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        const text = res[0]?.transcript.trim() ?? "";
        if (res.isFinal && text) setTranscript((t) => [...t, { t: Date.now() - startedAt, text: applyVoiceCommands(text) }]);
        else live += res[0]?.transcript ?? "";
      }
      setInterim(live.trim());
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      want.current = "off";
      setCapture("off");
      toast.show({ message: ERRORS[e.error] ?? `Transcription stopped (${e.error}).`, tone: "danger" });
    };
    // Browsers end recognition after a pause in speech; keep going until you stop or pause.
    r.onend = () => {
      setInterim("");
      rec.current = null;
      if (want.current === "listening") listen();
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      /* already started */
    }
  };
  const start = () => {
    want.current = "listening";
    setCapture("listening");
    setEndedAt(null);
    listen();
  };
  const pause = () => {
    want.current = "paused";
    setCapture("paused");
    rec.current?.stop();
  };
  const stop = () => {
    want.current = "off";
    setCapture("off");
    setEndedAt(Date.now());
    rec.current?.stop();
  };
  useEffect(
    () => () => {
      want.current = "off";
      rec.current?.abort();
      stopAi.current?.abort();
    },
    [],
  );

  const ready = aiReady(prefs);
  const structure = async () => {
    const ctrl = new AbortController();
    stopAi.current = ctrl;
    setStructuring(true);
    setTab("notes");
    try {
      const out = await chat(prefs, STRUCTURE_SYSTEM, [{ role: "user", content: structurePrompt(meeting) }], setStructured, ctrl.signal);
      setStructured(out.trim());
    } catch (e) {
      if (!ctrl.signal.aborted) toast.show({ message: `Couldn't structure the notes. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setStructuring(false);
    }
  };

  const save = async () => {
    if (capture !== "off") stop();
    const final = { ...meeting, endedAt: endedAt ?? Date.now() };
    const blob = new Blob([meetingMarkdown(final, structured, keepTranscript)], { type: "text/markdown" });
    const folder = folderId && snapshot.folders.some((f) => f.id === folderId && !f.trashedAt) ? folderId : null;
    try {
      localStorage.setItem(MEETING_FOLDER_KEY, folder ?? "");
    } catch {
      /* private mode */
    }
    const name = meetingFileName(title, startedAt);
    try {
      // The same meeting saved again updates its note instead of making another.
      const existing = saved ? (snapshot.files.find((f) => f.id === saved.id) ?? null) : (snapshot.files.find((f) => f.name === name && f.folderId === folder && !f.trashedAt) ?? null);
      const rec = existing ? await saveContent(existing, blob, existing.modifiedAt) : await createFile(name, folder, blob);
      setSaved(rec);
      toast.show({ message: existing ? `Updated “${rec.name}”.` : `Saved “${rec.name}”.`, action: { label: "Open", onClick: () => (onClose(), navigate(fileHref(rec.id))) } });
    } catch (e) {
      toast.show({ message: `Couldn't save the notes. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };

  const hasContent = notes.trim() || transcript.length || structured.trim();

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (o) return;
        if (capture !== "off") stop();
        onClose();
      }}
      title="Meeting notes"
      description="Take notes, and if everyone agrees, transcribe what your microphone hears. Crate can't see or join calls in other tabs, so you start and stop it here."
      width={860}
      footer={
        <>
          <label className="mr-auto flex items-center gap-2 text-xs text-ink-2">
            Save to
            <select value={folderId} onChange={(e) => setFolderId(e.target.value)} className="h-8 max-w-56 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus" aria-label="Folder for meeting notes">
              <option value="">Library (top level)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" onClick={() => (capture !== "off" && stop(), onClose())}>
            Close
          </Button>
          {saved ? (
            <Button icon={<ListTodo size={13} aria-hidden />} onClick={() => (capture !== "off" && stop(), onClose(), navigate(`${toolHref("meeting")}&f=${saved.id}`))}>
              Find the tasks
            </Button>
          ) : null}
          <Button variant="primary" disabled={!hasContent} onClick={() => void save()}>
            {saved ? "Save again" : "Save notes"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {capture !== "off" ? (
          <div role="status" className={cx("flex items-center gap-2 rounded-md px-3 py-2 text-sm", capture === "listening" ? "bg-danger/10 text-danger" : "bg-sunken text-ink-2")}>
            <Circle size={10} aria-hidden className={cx(capture === "listening" && "animate-pulse fill-current motion-reduce:animate-none")} />
            {capture === "listening" ? "Transcribing your microphone" : "Transcription paused"} · {transcript.length} line{transcript.length === 1 ? "" : "s"} so far. Only your microphone is used, through your browser&apos;s speech service; no audio is kept.
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px_1fr]">
          <TextField label="Meeting" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekly sync" maxLength={80} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Where</span>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} className="h-9 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus">
              {PLATFORMS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <TextField label="Attendees (optional)" value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="Asha, Ben" />
        </div>
        <Segmented
          label="Section"
          value={tab}
          onValueChange={(v) => setTab(v as typeof tab)}
          options={[
            { value: "capture", label: `Notes & transcript${transcript.length ? ` (${transcript.length})` : ""}` },
            { value: "notes", label: structured ? "Structured notes" : "Structure with AI" },
            { value: "history", label: `Earlier meetings (${history.length})` },
          ]}
        />
        {tab === "capture" ? (
          <div className="grid min-h-[300px] grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-sm text-ink-2">
                <span>My notes</span>
                <MicButton size="xs" label="Dictate notes" onText={(t) => dictateInto(notesRef, notes, setNotes, t)} />
              </div>
              <textarea ref={notesRef} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Type as you go. Lines starting with “- [ ]” become tasks." className="min-h-[260px] flex-1 resize-none rounded-sm border border-line bg-surface p-2.5 text-sm text-ink outline-none focus-visible:shadow-focus" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-sm text-ink-2">
                <span>Transcript</span>
                <span className="flex items-center gap-1">
                  {capture === "off" ? (
                    <Button size="xs" variant="primary" icon={<Circle size={10} aria-hidden className="fill-current" />} disabled={!Ctor || !consent} onClick={start}>
                      {transcript.length ? "Resume" : "Start"}
                    </Button>
                  ) : capture === "listening" ? (
                    <Button size="xs" icon={<Pause size={12} aria-hidden />} onClick={pause}>
                      Pause
                    </Button>
                  ) : (
                    <Button size="xs" icon={<Play size={12} aria-hidden />} onClick={start}>
                      Resume
                    </Button>
                  )}
                  {capture !== "off" ? (
                    <Button size="xs" variant="ghost" icon={<Square size={11} aria-hidden />} onClick={stop}>
                      Stop
                    </Button>
                  ) : null}
                </span>
              </div>
              {capture === "off" && !transcript.length ? (
                <label className="flex items-start gap-2 rounded-md border border-line-subtle bg-sunken/50 p-2.5 text-xs text-ink-2">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
                  <span>Everyone in this meeting knows and agrees that I&apos;m transcribing it. {Ctor ? "" : "This browser has no speech recognition; use Chrome, Edge or Safari, or take notes by hand."}</span>
                </label>
              ) : null}
              <ol aria-live="polite" className="min-h-[200px] flex-1 overflow-auto rounded-sm border border-line bg-surface p-2.5 text-sm text-ink">
                {transcript.map((l, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0 font-mono text-2xs leading-5 text-ink-3">{stamp(l.t)}</span>
                    <input
                      aria-label={`Transcript line at ${stamp(l.t)}`}
                      value={l.text}
                      onChange={(e) => setTranscript((t) => t.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                      className="min-w-0 flex-1 bg-transparent outline-none focus-visible:shadow-focus"
                    />
                  </li>
                ))}
                {interim ? <li className="pl-12 italic text-ink-3">{interim}…</li> : null}
                {!transcript.length && !interim ? <li className="text-xs text-ink-3">Nothing transcribed. Only your microphone is heard: put the call on speaker for other voices, or use the platform&apos;s own captions and paste them into your notes.</li> : null}
              </ol>
            </div>
          </div>
        ) : tab === "notes" ? (
          <div className="flex min-h-[300px] flex-col gap-2">
            <div className="flex items-center gap-2">
              <Button size="sm" variant={structured ? "ghost" : "primary"} icon={structuring ? <Loader2 size={13} aria-hidden className="animate-spin" /> : <Sparkles size={13} aria-hidden />} disabled={structuring || !(notes.trim() || transcript.length)} onClick={() => void (ready.ok ? structure() : chooseAi())}>
                {structured ? "Structure again" : "Make structured notes"}
              </Button>
              {structuring ? (
                <Button size="sm" variant="ghost" onClick={() => stopAi.current?.abort()}>
                  Stop
                </Button>
              ) : null}
              <span className="text-xs text-ink-3">{ready.ok ? `Summary, decisions, action items and open questions, by ${providerLabel(prefs)}. Edit before saving.` : "This needs an AI you choose. Free ones work without a card. You can still save your notes and transcript without one."}</span>
            </div>
            <textarea value={structured} onChange={(e) => setStructured(e.target.value)} placeholder="Structured notes appear here. You can also write them yourself." className="min-h-[260px] flex-1 resize-y rounded-sm border border-line bg-surface p-2.5 font-mono text-xs text-ink outline-none focus-visible:shadow-focus" />
            <label className="flex items-center gap-2 text-xs text-ink-2">
              <input type="checkbox" checked={keepTranscript} onChange={(e) => setKeepTranscript(e.target.checked)} className="accent-[var(--accent)]" />
              Include the transcript in the saved note (otherwise it&apos;s discarded when you close this)
            </label>
          </div>
        ) : (
          <ul className="min-h-[300px] divide-y divide-line-subtle overflow-auto rounded-md border border-line-subtle text-sm">
            {history.length ? (
              history.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => (onClose(), navigate(fileHref(f.id)))} className="flex w-full items-center gap-2 px-3 py-2 text-left outline-none hover:bg-sunken focus-visible:shadow-focus">
                    <span className="min-w-0 flex-1 truncate">{f.name.replace(/\.md$/, "")}</span>
                    <span className="text-xs text-ink-3">{folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Files"}</span>
                  </button>
                </li>
              ))
            ) : (
              <li className="p-3 text-xs text-ink-3">Saved meeting notes appear here. Search Files to find words inside them.</li>
            )}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
