"use client";

import { Button, cx, IconButton } from "@crate/ui";
import { Eraser, Pen, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";

const INKS = ["#18171A", "#2747D9", "#C2362B", "#1F7A4D", "#D97706", "#8E4EC6"];

/**
 * A small freehand drawing area for mouse, pen and touch. Pen pressure changes the line
 * width; while a pen is drawing, touches are ignored so a resting palm doesn't scribble.
 * `onChange` gets a PNG data URL after each stroke (or null when cleared). `image` is read
 * once when the pad mounts; give the pad a `key` to load a different drawing.
 */
export function DoodlePad({ image, onChange, height = 220, label = "Doodle", actions }: { image: string | null; onChange: (png: string | null) => void; height?: number; label?: string; actions?: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState(INKS[0]!);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [size, setSize] = useState(3);
  const undo = useRef<ImageData[]>([]);
  const drawing = useRef<{ id: number; type: string; last: { x: number; y: number } } | null>(null);
  const penActive = useRef(false);

  // Size the canvas to its box at device resolution, then draw the saved image.
  const paintImage = useCallback(
    (src: string | null) => {
      const c = canvasRef.current;
      const wrap = wrapRef.current;
      if (!c || !wrap) return;
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(wrap.clientWidth * dpr);
      c.height = Math.round(height * dpr);
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      if (src) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, c.width, c.height);
        img.src = src;
      }
    },
    [height],
  );

  const initial = useRef(image);
  useEffect(() => {
    paintImage(initial.current);
  }, [paintImage]);

  const point = (e: RPointerEvent) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" && penActive.current) return; // palm rejection
    if (e.pointerType === "pen") penActive.current = true;
    const c = canvasRef.current!;
    const ctx = c.getContext("2d")!;
    undo.current = [...undo.current.slice(-19), ctx.getImageData(0, 0, c.width, c.height)];
    c.setPointerCapture(e.pointerId);
    drawing.current = { id: e.pointerId, type: e.pointerType, last: point(e) };
    move(e);
  };

  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const p = point(e);
    const dpr = window.devicePixelRatio || 1;
    const pressure = e.pointerType === "pen" && e.pressure > 0 ? 0.4 + e.pressure * 1.2 : 1;
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = ink;
    ctx.lineWidth = (tool === "eraser" ? size * 5 : size) * dpr * pressure;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(d.last.x, d.last.y);
    ctx.lineTo(p.x + 0.01, p.y + 0.01);
    ctx.stroke();
    d.last = p;
  };

  const up = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    drawing.current = null;
    if (e.pointerType === "pen") window.setTimeout(() => (penActive.current = false), 400);
    onChange(canvasRef.current!.toDataURL("image/png"));
  };

  const clear = () => {
    const c = canvasRef.current!;
    const ctx = c.getContext("2d")!;
    undo.current = [...undo.current.slice(-19), ctx.getImageData(0, 0, c.width, c.height)];
    ctx.clearRect(0, 0, c.width, c.height);
    onChange(null);
  };

  const stepBack = () => {
    const prev = undo.current.pop();
    if (!prev) return;
    const c = canvasRef.current!;
    c.getContext("2d")!.putImageData(prev, 0, 0);
    onChange(c.toDataURL("image/png"));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label={`${label} tools`}>
        <IconButton label="Pen" size="sm" aria-pressed={tool === "pen"} onClick={() => setTool("pen")} className={cx(tool === "pen" && "bg-selected text-ink")}>
          <Pen size={14} aria-hidden />
        </IconButton>
        <IconButton label="Eraser" size="sm" aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")} className={cx(tool === "eraser" && "bg-selected text-ink")}>
          <Eraser size={14} aria-hidden />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-line-subtle" aria-hidden />
        {INKS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Ink ${c}`}
            aria-pressed={ink === c && tool === "pen"}
            onClick={() => {
              setInk(c);
              setTool("pen");
            }}
            className={cx("size-6 rounded-full border border-black/10 outline-none focus-visible:shadow-focus", ink === c && tool === "pen" && "ring-2 ring-ink ring-offset-2 ring-offset-surface")}
            style={{ background: c }}
          />
        ))}
        <label className="ml-1 flex items-center gap-1 text-xs text-ink-3">
          <span className="sr-only">Line width</span>
          <input type="range" min={1} max={12} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-20 accent-[var(--accent)]" />
        </label>
        <span className="flex-1" />
        <IconButton label="Undo stroke" size="sm" onClick={stepBack}>
          <RotateCcw size={14} aria-hidden />
        </IconButton>
        <Button size="sm" variant="ghost" icon={<Trash2 size={13} aria-hidden />} onClick={clear}>
          Clear
        </Button>
        {actions}
      </div>
      <div ref={wrapRef} className="overflow-hidden rounded-md border border-line-subtle bg-[#FFFFFF]" style={{ height }}>
        <canvas
          ref={canvasRef}
          aria-label={`${label} area. Draw with a mouse, pen or finger.`}
          role="img"
          className="block size-full cursor-crosshair touch-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
      </div>
    </div>
  );
}
