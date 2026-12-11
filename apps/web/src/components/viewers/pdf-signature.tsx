"use client";

import { SIGNATURE_MAX_CHARS } from "@crate/file-core";
import { Button, cx, Dialog, Segmented } from "@crate/ui";
import { Eraser, ImageUp, PenLine, Type } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** A signature ready to place: a transparent PNG and its width / height. */
export interface Stamp {
  image: string;
  ratio: number;
}

export interface SavedSignature extends Stamp {
  id: string;
  createdAt: number;
}

const KEY = "crate:signatures";
const MAX_SAVED = 6;
const INKS = [
  { value: "#111827", name: "Black" },
  { value: "#1d3fae", name: "Blue" },
] as const;
/** Handwriting faces that ship with macOS, Windows or most Linux desktops; the browser picks the first it has. */
const SCRIPTS = [
  { name: "Flowing", family: '"Snell Roundhand", "Segoe Script", "URW Chancery L", cursive' },
  { name: "Brush", family: '"Brush Script MT", "Brush Script Std", "Segoe Script", cursive' },
  { name: "Marker", family: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive' },
] as const;

function readSaved(): SavedSignature[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (s): s is SavedSignature =>
        !!s && typeof s.id === "string" && typeof s.image === "string" && s.image.startsWith("data:image/png;base64,") && s.image.length <= SIGNATURE_MAX_CHARS && typeof s.ratio === "number" && s.ratio > 0,
    );
  } catch {
    return [];
  }
}

/** Signatures kept in this browser only, newest first, for placing again without redrawing. */
export function useSavedSignatures() {
  const [saved, setSaved] = useState<SavedSignature[]>(() => (typeof window === "undefined" ? [] : readSaved()));
  const write = useCallback((next: SavedSignature[]) => {
    setSaved(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the signature still works for this visit.
    }
  }, []);
  const add = useCallback((s: Stamp) => write([{ ...s, id: crypto.randomUUID(), createdAt: Date.now() }, ...readSaved().filter((x) => x.image !== s.image)].slice(0, MAX_SAVED)), [write]);
  const remove = useCallback((id: string) => write(readSaved().filter((s) => s.id !== id)), [write]);
  return { saved, add, remove };
}

/** Crops a canvas to what's drawn on it (plus a little room) and returns it as a PNG. */
function trimmed(canvas: HTMLCanvasElement): Stamp | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad);
  y1 = Math.min(height - 1, y1 + pad);
  // Large enough to stay sharp when printed, small enough to keep the saved annotations light.
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const k = Math.min(1, 900 / w, 400 / h);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w * k));
  out.height = Math.max(1, Math.round(h * k));
  out.getContext("2d")!.drawImage(canvas, x0, y0, w, h, 0, 0, out.width, out.height);
  const image = out.toDataURL("image/png");
  return image.length <= SIGNATURE_MAX_CHARS ? { image, ratio: out.width / out.height } : null;
}

const PAD_W = 520;
const PAD_H = 180;

/** Freehand pad. Strokes are smoothed with midpoint curves so a mouse signature doesn't look jagged. */
function DrawPad({ ink, onChange }: { ink: string; onChange: (c: HTMLCanvasElement | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[number, number][][]>([]);
  const drawing = useRef(false);
  const dpr = typeof window === "undefined" ? 2 : Math.min(3, Math.max(2, window.devicePixelRatio || 1));

  const paint = useCallback(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, PAD_W, PAD_H);
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokes.current) {
      if (s.length === 1) {
        ctx.beginPath();
        ctx.arc(s[0]![0], s[0]![1], 1.4, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(s[0]![0], s[0]![1]);
      for (let i = 1; i < s.length - 1; i++) {
        const [x, y] = s[i]!;
        const [nx, ny] = s[i + 1]!;
        ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      }
      const last = s[s.length - 1]!;
      ctx.lineTo(last[0], last[1]);
      ctx.stroke();
    }
  }, [dpr, ink]);

  useEffect(() => {
    paint();
    onChange(strokes.current.length ? ref.current : null);
  }, [paint, onChange]);

  const at = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * PAD_W, ((e.clientY - r.top) / r.height) * PAD_H];
  };

  return (
    <div className="relative">
      <canvas
        ref={ref}
        width={PAD_W * dpr}
        height={PAD_H * dpr}
        aria-label="Signature pad: draw your signature with a mouse, trackpad, pen or finger"
        role="img"
        className="block h-[180px] w-full touch-none cursor-crosshair rounded-md border border-line bg-white"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          strokes.current.push([at(e)]);
          paint();
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const events = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
          const s = strokes.current[strokes.current.length - 1]!;
          if (events.length) {
            const r = e.currentTarget.getBoundingClientRect();
            for (const ev of events) s.push([((ev.clientX - r.left) / r.width) * PAD_W, ((ev.clientY - r.top) / r.height) * PAD_H]);
          } else s.push(at(e));
          paint();
        }}
        onPointerUp={() => {
          drawing.current = false;
          onChange(ref.current);
        }}
        onPointerCancel={() => {
          drawing.current = false;
        }}
      />
      <span aria-hidden className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-dashed border-black/15" />
      <span aria-hidden className="pointer-events-none absolute bottom-3 left-6 text-[11px] text-black/35">
        Sign above the line
      </span>
      <Button
        size="sm"
        variant="ghost"
        className="absolute right-2 top-2 !text-black/60 hover:!bg-black/5"
        icon={<Eraser size={14} aria-hidden />}
        onClick={() => {
          strokes.current = [];
          paint();
          onChange(null);
        }}
      >
        Clear
      </Button>
    </div>
  );
}

function typedCanvas(text: string, family: string, ink: string): HTMLCanvasElement | null {
  if (!text.trim()) return null;
  const c = document.createElement("canvas");
  const size = 96;
  const ctx = c.getContext("2d")!;
  ctx.font = `${size}px ${family}`;
  const w = Math.ceil(ctx.measureText(text).width) + 60;
  c.width = Math.min(2400, w);
  c.height = Math.round(size * 1.8);
  const g = c.getContext("2d")!;
  g.font = `${size}px ${family}`;
  g.fillStyle = ink;
  g.textBaseline = "middle";
  g.fillText(text, 30, c.height / 2, c.width - 60);
  return c;
}

/** Draws an uploaded picture of a signature and turns its paper background transparent. */
async function uploadedCanvas(file: File, ink: string | null): Promise<HTMLCanvasElement> {
  if (file.size > 10 * 1024 * 1024) throw new Error("That image is over 10 MB. A photo or scan of just the signature works best.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Crate couldn't read that image. Try a PNG or JPEG.");
  });
  const k = Math.min(1, 1400 / bitmap.width, 700 / bitmap.height);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * k));
  c.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const tint = ink ? [Number.parseInt(ink.slice(1, 3), 16), Number.parseInt(ink.slice(3, 5), 16), Number.parseInt(ink.slice(5, 7), 16)] : null;
  for (let i = 0; i < d.length; i += 4) {
    // Light pixels (paper) fade out; darker ones (ink) stay, with soft edges kept.
    const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    const alpha = lum >= 200 ? 0 : lum <= 120 ? 255 : Math.round(((200 - lum) / 80) * 255);
    d[i + 3] = Math.min(d[i + 3]!, alpha);
    if (tint) {
      d[i] = tint[0]!;
      d[i + 1] = tint[1]!;
      d[i + 2] = tint[2]!;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Make a signature by drawing, typing or uploading a picture. The result is an image placed on
 * the page, not a certificate-based digital signature, and the dialog says so.
 */
export function SignatureDialog({ open, onOpenChange: setOpen, onCreate }: { open: boolean; onOpenChange: (open: boolean) => void; onCreate: (stamp: Stamp, remember: boolean) => void }) {
  const [mode, setMode] = useState<"draw" | "type" | "upload">("draw");
  const [ink, setInk] = useState<string>(INKS[0].value);
  const [drawn, setDrawn] = useState<HTMLCanvasElement | null>(null);
  const [name, setName] = useState("");
  const [script, setScript] = useState(0);
  const [upload, setUpload] = useState<{ file: File; canvas: HTMLCanvasElement; preview: string } | null>(null);
  const [keepColour, setKeepColour] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);

  // Closing forgets what was drawn or uploaded, so the next signature starts clean.
  const onOpenChange = (next: boolean) => {
    if (!next) {
      setDrawn(null);
      setUpload(null);
      setProblem(null);
    }
    setOpen(next);
  };

  useEffect(() => {
    if (!upload) return;
    let live = true;
    uploadedCanvas(upload.file, keepColour ? null : ink).then(
      (canvas) => live && setUpload((u) => (u && u.file === upload.file ? { ...u, canvas, preview: canvas.toDataURL("image/png") } : u)),
      () => undefined,
    );
    return () => {
      live = false;
    };
    // Re-tint when the colour choice changes; the file itself is read once on pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ink, keepColour, upload?.file]);

  const source = mode === "draw" ? drawn : mode === "type" ? (name.trim() ? "typed" : null) : upload?.canvas ?? null;

  const create = () => {
    const canvas = mode === "draw" ? drawn : mode === "type" ? typedCanvas(name.trim(), SCRIPTS[script]!.family, ink) : (upload?.canvas ?? null);
    const stamp = canvas ? trimmed(canvas) : null;
    if (!stamp) {
      setProblem(mode === "upload" ? "Nothing dark enough to use was found in that image." : "There's nothing to place yet.");
      return;
    }
    onCreate(stamp, remember);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      width={600}
      title="Add a signature"
      description="Draw, type or upload your signature, then click the page where it goes. It's placed as an image, not a certificate-based digital signature."
      footer={
        <>
          <label className="mr-auto inline-flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[var(--accent)]" />
            Keep it in this browser to use again
          </label>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!source} onClick={create}>
            Place signature
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="How to make the signature"
          value={mode}
          onValueChange={(m) => {
            setMode(m);
            setProblem(null);
          }}
          options={[
            { value: "draw", label: "Draw", icon: <PenLine size={14} aria-hidden /> },
            { value: "type", label: "Type", icon: <Type size={14} aria-hidden /> },
            { value: "upload", label: "Upload", icon: <ImageUp size={14} aria-hidden /> },
          ]}
        />
        <div role="radiogroup" aria-label="Ink colour" className="flex items-center gap-1">
          {INKS.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={ink === c.value}
              aria-label={`${c.name} ink`}
              onClick={() => setInk(c.value)}
              className={cx("grid size-7 place-items-center rounded-full outline-none focus-visible:shadow-focus", ink === c.value && "ring-2 ring-ink-2")}
            >
              <span className="size-4 rounded-full" style={{ background: c.value }} />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3">
        {mode === "draw" ? <DrawPad ink={ink} onChange={setDrawn} /> : null}
        {mode === "type" ? (
          <div className="flex flex-col gap-2">
            <input
              autoFocus
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              aria-label="Your name"
              className="h-9 rounded-sm border border-line bg-surface px-3 text-sm text-ink outline-none focus:shadow-focus"
            />
            <div role="radiogroup" aria-label="Handwriting style" className="grid gap-2 sm:grid-cols-3">
              {SCRIPTS.map((s, i) => (
                <button
                  key={s.name}
                  type="button"
                  role="radio"
                  aria-checked={script === i}
                  aria-label={`${s.name} style`}
                  onClick={() => setScript(i)}
                  className={cx("flex h-20 items-center justify-center overflow-hidden rounded-md border bg-white px-3 text-[30px] leading-none outline-none focus-visible:shadow-focus", script === i ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong")}
                  style={{ fontFamily: s.family, color: ink }}
                >
                  <span className="truncate">{name.trim() || "Your name"}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {mode === "upload" ? (
          <div className="flex flex-col gap-2">
            <label className="flex h-[180px] cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-white text-sm text-black/60 outline-none focus-within:shadow-focus hover:bg-black/[0.02]">
              {upload ? (
                <img src={upload.preview} alt="Your uploaded signature with the background removed" className="max-h-[150px] max-w-[90%] object-contain" />
              ) : (
                <>
                  <ImageUp size={20} aria-hidden />
                  <span>Choose a photo or scan of your signature on white paper</span>
                </>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setProblem(null);
                  uploadedCanvas(file, keepColour ? null : ink).then(
                    (canvas) => setUpload({ file, canvas, preview: canvas.toDataURL("image/png") }),
                    (err: unknown) => setProblem(err instanceof Error ? err.message : "Crate couldn't read that image."),
                  );
                }}
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-ink-2">
              <input type="checkbox" checked={keepColour} onChange={(e) => setKeepColour(e.target.checked)} className="accent-[var(--accent)]" />
              Keep the photo&apos;s own ink colour
            </label>
          </div>
        ) : null}
        {problem ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {problem}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
