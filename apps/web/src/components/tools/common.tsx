"use client";

import { formatBytes, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, inputClass, useToast } from "@crate/ui";
import { Camera, Download, FolderOpen, Library, Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type RefObject } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { downloadBlob } from "@/lib/download";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";

export const panel = "rounded-lg border border-line-subtle bg-surface p-4";

export function Field({ label, hint, className, ...rest }: { label: string; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-2">
        {label}
      </label>
      <input id={id} className={inputClass} {...rest} />
      {hint ? <p className="mt-1 text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

const isPicture = (f: FileRecord) => ["jpeg", "png", "webp", "heic", "gif"].includes(f.formatId);

/** From this device, from the library, or straight from the camera. */
export function PickPicture({ onPick, many = false, camera = true, main = true, busy = false, label = "Choose a photo" }: { onPick: (files: { name: string; blob: Blob }[]) => void; many?: boolean; camera?: boolean; /** Whether choosing is the page's main button. */ main?: boolean; busy?: boolean; label?: string }) {
  const { getBytes } = useLibrary();
  const toast = useToast();
  const desktop = useOnDesktop();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<"library" | "camera" | null>(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant={main ? "primary" : "secondary"} disabled={busy} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FolderOpen size={14} aria-hidden />} onClick={() => input.current?.click()}>
        {label}
      </Button>
      {camera && !desktop ? (
        <Button disabled={busy} icon={<Camera size={14} aria-hidden />} onClick={() => setOpen("camera")}>
          Use the camera
        </Button>
      ) : null}
      <Button disabled={busy} icon={<Library size={14} aria-hidden />} onClick={() => setOpen("library")}>
        From library
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*,.heic,.heif"
        multiple={many}
        hidden
        data-testid="tool-picture"
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          if (files.length) onPick(files.map((f) => ({ name: f.name, blob: f })));
        }}
      />
      {open === "library" ? (
        <PickFiles
          title="Choose a picture"
          accept={isPicture}
          many={many}
          onClose={() => setOpen(null)}
          onPick={(files) =>
            void Promise.all(files.map(async (f) => ({ name: f.name, blob: await getBytes(f) }))).then((list) => {
              const found = list.flatMap((x) => (x.blob ? [{ name: x.name, blob: x.blob }] : []));
              if (found.length < list.length) toast.show({ message: "A picture's contents are missing.", tone: "danger" });
              if (found.length) onPick(found);
            })
          }
        />
      ) : null}
      {open === "camera" ? <CameraDialog many={many} onShot={(blob) => onPick([{ name: "Photo.jpg", blob }])} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** Shows the camera in a video element while mounted, and lets go of it afterwards. */
export function useCamera(): { video: RefObject<HTMLVideoElement | null>; problem: string | null } {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("none");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false });
        const el = video.current;
        if (gone || !el) return stream.getTracks().forEach((t) => t.stop());
        el.srcObject = stream;
        await el.play().catch(() => undefined);
      } catch (e) {
        if (!gone) setProblem(e instanceof DOMException && e.name === "NotAllowedError" ? "Crate isn't allowed to use the camera. Allow it from the icon beside the address, then try again." : "No camera could be opened. Choose a photo instead.");
      }
    };
    void start();
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return { video, problem };
}

function CameraDialog({ many, onShot, onClose }: { many: boolean; onShot: (b: Blob) => void; onClose: () => void }) {
  const { video, problem } = useCamera();
  const [taken, setTaken] = useState(0);
  const shoot = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob(
      (b) => {
        if (!b) return;
        onShot(b);
        if (many) setTaken((n) => n + 1);
        else onClose();
      },
      "image/jpeg",
      0.93,
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Camera"
      width={720}
      tall
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {taken ? `Done (${taken})` : "Cancel"}
          </Button>
          <Button variant="primary" disabled={!!problem} icon={<Camera size={14} aria-hidden />} onClick={shoot}>
            Take photo
          </Button>
        </>
      }
    >
      {problem ? <p role="alert">{problem}</p> : <video ref={video} playsInline muted className="max-h-[62dvh] w-full rounded-md bg-black object-contain" />}
    </Dialog>
  );
}

/** What to do with something a tool made: keep it in the library, or download it. */
export function SaveResult({ name, blob, note, label = "Save to library" }: { name: string; blob: Blob; note?: ReactNode; label?: string }) {
  const { createFile } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const keep = async () => {
    setBusy(true);
    try {
      const made = await createFile(name, null, blob);
      toast.show({ message: `Saved “${made.name}” in your library.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
    } catch (e) {
      toast.show({ message: `It couldn't be saved. ${describeError(e)}`, tone: "danger" });
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" disabled={busy} icon={<Save size={14} aria-hidden />} onClick={() => void keep()}>
        {label}
      </Button>
      <Button icon={<Download size={14} aria-hidden />} onClick={() => downloadBlob(name, blob)}>
        Download
      </Button>
      <span className="text-xs text-ink-2">{note ?? formatBytes(blob.size)}</span>
    </div>
  );
}

/** An address for showing a blob, let go of when it changes. */
export function useBlobUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u); // eslint-disable-line react-hooks/set-state-in-effect
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [blob]);
  return url;
}

const KEYS = "crate:tool-files";
const remembered = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEYS) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

/**
 * A library file a tool keeps its data in. It's an ordinary file: it can be renamed, moved, edited or
 * put in Trash (a new one starts then). `update` always works on what's in the file right now.
 */
export function useToolFile(key: string, name: string, type: string) {
  const { status, snapshot, getBytes, createFile, saveContent } = useLibrary();
  const file = (() => {
    if (status.state !== "ready") return null;
    const id = remembered()[key];
    const live = snapshot.files.filter((f) => f.trashedAt === null);
    return live.find((f) => f.id === id) ?? live.find((f) => f.name.toLowerCase() === name.toLowerCase()) ?? null;
  })();
  const [text, setText] = useState<{ of: string; value: string } | null>(null);
  const of = file ? `${file.id}:${file.modifiedAt}` : "none";
  useEffect(() => {
    if (status.state !== "ready") return;
    let gone = false;
    const read = async () => ((file ? await (await getBytes(file))?.text() : "") ?? "");
    void read().then((value) => !gone && setText({ of, value }));
    return () => {
      gone = true;
    };
    // The key holds everything about the file that matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, status.state, getBytes]);

  const latest = useRef(file);
  useEffect(() => {
    latest.current = file;
  });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const update = useCallback(
    (change: (text: string) => string): Promise<void> => {
      const work = async () => {
        const now = latest.current;
        const old = now ? await getBytes(now) : null;
        if (now && !old) throw new Error(`The contents of “${now.name}” are missing.`);
        const next = change(old ? await old.text() : "");
        const data = new Blob([next], { type });
        const saved = now ? await saveContent(now, data, now.modifiedAt) : await createFile(name, null, data);
        latest.current = saved;
        localStorage.setItem(KEYS, JSON.stringify({ ...remembered(), [key]: saved.id }));
        setText({ of: `${saved.id}:${saved.modifiedAt}`, value: next });
      };
      const run = queue.current.then(work, work);
      queue.current = run.catch(() => undefined);
      return run;
    },
    [createFile, getBytes, key, name, saveContent, type],
  );
  return { file, text: text?.value ?? null, update };
}
