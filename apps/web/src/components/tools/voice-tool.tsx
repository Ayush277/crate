"use client";

import { formatBytes } from "@crate/file-core";
import { Button, cx, useToast } from "@crate/ui";
import { Mic, Pause, Play, Square, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOnDesktop } from "@/lib/desktop/native";
import { localDay } from "@/lib/tools/money";
import { Field, panel, SaveResult, useBlobUrl } from "./common";

const KINDS = [
  { type: "audio/mp4;codecs=mp4a.40.2", ext: "m4a" },
  { type: "audio/mp4", ext: "m4a" },
  { type: "audio/webm;codecs=opus", ext: "weba" },
  { type: "audio/webm", ext: "weba" },
];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const freshName = () => {
  const d = new Date();
  return `Voice note ${localDay(d)} ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Records the microphone to a sound file. It stays on this device. */
export default function VoiceTool() {
  const toast = useToast();
  const desktop = useOnDesktop();
  const [state, setState] = useState<"idle" | "asking" | "recording" | "paused">("idle");
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState<{ blob: Blob; ext: string; seconds: number } | null>(null);
  const [name, setName] = useState("");
  const [kept, setKept] = useState(true);
  const rec = useRef<{ recorder: MediaRecorder; stop: () => void } | null>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const time = useRef({ before: 0, since: 0 });
  const url = useBlobUrl(done?.blob ?? null);
  const elapsed = () => time.current.before + (time.current.since ? (performance.now() - time.current.since) / 1000 : 0);

  useEffect(() => {
    if (state !== "recording") return;
    const t = setInterval(() => setSeconds(elapsed()), 250);
    return () => clearInterval(t);
  }, [state]);
  // Leaving the page stops the microphone.
  useEffect(() => () => rec.current?.stop(), []);
  // A recording that hasn't been saved is worth a question before the tab closes.
  const atRisk = state === "recording" || state === "paused" || (!!done && !kept);
  useEffect(() => {
    if (!atRisk) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [atRisk]);

  const start = useCallback(async () => {
    setState("asking");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("none");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const kind = KINDS.find((k) => MediaRecorder.isTypeSupported(k.type));
      const recorder = new MediaRecorder(stream, { ...(kind ? { mimeType: kind.type } : {}), audioBitsPerSecond: 96_000 });
      const chunks: Blob[] = [];
      const audio = new AudioContext();
      const meter = audio.createAnalyser();
      meter.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(meter);
      const wave = new Uint8Array(meter.fftSize);
      let frame = 0;
      const draw = () => {
        meter.getByteTimeDomainData(wave);
        const loud = Math.max(...wave.map((v) => Math.abs(v - 128))) / 128;
        if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, loud * 1.6).toFixed(3)})`;
        frame = requestAnimationFrame(draw);
      };
      draw();
      const free = () => {
        cancelAnimationFrame(frame);
        void audio.close();
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        free();
        const type = (recorder.mimeType || kind?.type || "audio/webm").split(";")[0]!;
        const total = elapsed();
        time.current = { before: 0, since: 0 };
        rec.current = null;
        setState("idle");
        if (!chunks.length) return;
        setKept(false);
        setDone({ blob: new Blob(chunks, { type }), ext: type === "audio/mp4" ? "m4a" : "weba", seconds: total });
      };
      rec.current = { recorder, stop: () => (recorder.state === "inactive" ? free() : recorder.stop()) };
      setDone(null);
      setSeconds(0);
      setName(freshName());
      time.current = { before: 0, since: performance.now() };
      recorder.start(1000);
      setState("recording");
    } catch (e) {
      setState("idle");
      toast.show({ message: e instanceof DOMException && e.name === "NotAllowedError" ? "Crate isn't allowed to use the microphone. Allow it from the icon beside the address, then try again." : "This browser couldn't open a microphone.", tone: "danger", duration: 8000 });
    }
  }, [toast]);
  const pause = () => {
    const r = rec.current?.recorder;
    if (!r) return;
    if (r.state === "recording") {
      r.pause();
      time.current = { before: elapsed(), since: 0 };
      setState("paused");
    } else {
      r.resume();
      time.current.since = performance.now();
      setState("recording");
    }
  };

  if (desktop) return <p className="max-w-[60ch] text-sm text-ink-2">Recording isn&apos;t in the Mac app yet. Open Crate in your browser to record, or record with Voice Memos and drop the file here.</p>;
  const on = state === "recording" || state === "paused";
  return (
    <div className="flex max-w-[560px] flex-col gap-4">
      <section className={cx(panel, "flex flex-col items-center gap-4 py-8")}>
        <p role="timer" className="font-mono text-3xl tabular-nums">
          {clock(on ? seconds : (done?.seconds ?? 0))}
        </p>
        <span aria-hidden className="h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-sunken">
          <span ref={bar} className="block h-full origin-left rounded-full bg-accent" style={{ transform: "scaleX(0)" }} hidden={!on} />
        </span>
        <div className="flex gap-2">
          {on ? (
            <>
              <Button icon={state === "paused" ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />} onClick={pause}>
                {state === "paused" ? "Go on" : "Pause"}
              </Button>
              <Button variant="primary" icon={<Square size={14} aria-hidden />} onClick={() => rec.current?.stop()}>
                Stop
              </Button>
            </>
          ) : (
            <Button variant="primary" disabled={state === "asking" || (!!done && !kept)} icon={<Mic size={14} aria-hidden />} onClick={() => void start()}>
              {state === "asking" ? "Waiting for permission…" : "Record"}
            </Button>
          )}
        </div>
      </section>
      {done && url ? (
        <section className={cx(panel, "flex flex-col gap-3")}>
          <audio controls src={url} className="w-full" />
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex flex-wrap items-center gap-2" onClickCapture={() => setKept(true)}>
            <SaveResult name={`${name.trim() || "Voice note"}.${done.ext}`} blob={done.blob} note={formatBytes(done.blob.size)} />
            <Button variant="ghost" icon={<Trash2 size={14} aria-hidden />} onClick={() => setDone(null)}>
              Throw away
            </Button>
          </div>
        </section>
      ) : (
        <p className="text-sm text-ink-3">Nothing is uploaded. Keep this page open while you record.</p>
      )}
    </div>
  );
}
