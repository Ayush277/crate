"use client";

import { Button, cx, IconButton } from "@crate/ui";
import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Arrow, Card, clampZ, fitView, openingView } from "@/components/editors/canvas-editor";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { ViewerError, type ViewerProps } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { bestSides, colourOf, edgePath, parseCanvas, type CanvasDoc, type CanvasNode, type Proof } from "@/lib/canvas/model";
import { askSpot } from "@/lib/spot";
import { fileHref } from "@/lib/places";
import { ProofPane, proofSpot } from "./board-parts";

/** A board to look at, not to change: without an account, beside another file, or in a quick look. Every card still opens its proof. */
export default function BoardViewer({ file, blob }: ViewerProps) {
  const d = useDecoded(blob);
  const r = useMemo(() => (d === null ? null : "error" in d ? { ok: false as const, message: d.error } : parseCanvas(d.text)), [d]);
  if (r === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if (!r.ok) return <ViewerError file={file} title="Couldn't open this board">{r.message}</ViewerError>;
  return <Look name={file.name} doc={r.doc} />;
}

const nothing = () => undefined;

function Look({ name, doc }: { name: string; doc: CanvasDoc }) {
  const { snapshot } = useLibrary();
  const { navigate } = useShell();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 640 });
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const [glide, setGlide] = useState(false);
  const [proof, setProof] = useState<Proof | null>(null);
  const drag = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null);
  const untouched = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const next = { w: e.contentRect.width, h: e.contentRect.height };
      setSize(next);
      if (untouched.current) setView(openingView(doc.nodes, next));
    });
    ro.observe(el);
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-scroll]") && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      untouched.current = false;
      setGlide(false);
      const r = el.getBoundingClientRect();
      const [px, py] = [e.clientX - r.left, e.clientY - r.top];
      setView((v) => {
        if (!e.ctrlKey && !e.metaKey) return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
        const z = clampZ(v.z * Math.exp(-e.deltaY * 0.01));
        return { z, x: px - ((px - v.x) / v.z) * z, y: py - ((py - v.y) / v.z) * z };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [doc]);

  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc]);
  const clashing = useMemo(() => new Set(doc.edges.flatMap((e) => (e.found === "clash" ? [e.fromNode, e.toNode] : []))), [doc]);
  const live = (id: string | undefined, name: string) => snapshot.files.find((f) => f.id === id && f.trashedAt === null) ?? snapshot.files.find((f) => f.name === name && f.trashedAt === null) ?? null;
  const fileOf = (n: CanvasNode) => (n.type === "file" ? live(n.crateId, n.file.split("/").pop()!) : null);

  const zoomBy = (by: number) => {
    untouched.current = false;
    setGlide(true);
    setView((v) => {
      const z = clampZ(v.z * by);
      return { z, x: size.w / 2 - ((size.w / 2 - v.x) / v.z) * z, y: size.h / 2 - ((size.h / 2 - v.y) / v.z) * z };
    });
  };
  /** Opens the proof and keeps the card it belongs to in view beside it. */
  const show = (p: Proof, n: CanvasNode) => {
    untouched.current = false;
    setProof(p);
    setGlide(true);
    setView((v) => {
      if (size.w <= 700) {
        const z = Math.max(0.7, v.z);
        return { z, x: size.w / 2 - (n.x + n.width / 2) * z, y: size.h * 0.16 - (n.y + n.height / 2) * z };
      }
      const free = size.w - Math.min(560, size.w * 0.56);
      const left = n.x * v.z + v.x;
      return left < 16 || left + n.width * v.z > free - 16 ? { ...v, x: v.x + Math.max(20, (free - n.width * v.z) / 2) - left } : v;
    });
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,a")) return;
    untouched.current = false;
    setGlide(false);
    drag.current = { sx: e.clientX, sy: e.clientY, x: view.x, y: view.y };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.sx, e.clientY - d.sy];
    // Held on to only once it's a drag, so a double-click still reaches the card under it.
    if (!box.current?.hasPointerCapture(e.pointerId)) {
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      box.current?.setPointerCapture(e.pointerId);
    }
    setView((v) => ({ ...v, x: d.x + dx, y: d.y + dy }));
  };
  const up = () => {
    drag.current = null;
  };

  const card = (n: CanvasNode) => (
    <Card
      key={n.id}
      node={n}
      selected={false}
      editing={false}
      matched={!!proof && n.type === "text" && n.card?.proof === proof}
      file={fileOf(n)}
      folder="Files"
      clash={clashing.has(n.id)}
      onProof={(p) => show(p, n)}
      onDown={nothing}
      onEdit={nothing}
      onDone={nothing}
      onResize={nothing}
      onConnect={nothing}
      onOpen={() => {
        const f = fileOf(n);
        if (f) navigate(fileHref(f.id));
      }}
    />
  );
  const source = proof ? live(proof.id, proof.name) : null;
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div
        ref={box}
        role="region"
        aria-label={`Board ${name}, to look at: ${doc.nodes.length} cards. Drag to look round.`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden bg-sunken/60 active:cursor-grabbing"
      >
        <div className={cx("pointer-events-none absolute left-0 top-0 origin-top-left", glide && "transition-transform duration-500 ease-out motion-reduce:transition-none")} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {doc.nodes.filter((n) => n.type === "group").map(card)}
          <svg className="absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
            {doc.edges.map((e) => {
              const [a, b] = [byId.get(e.fromNode), byId.get(e.toNode)];
              if (!a || !b) return null;
              const [fs, ts] = bestSides(a, b);
              const p = edgePath(a, e.fromSide ?? fs, b, e.toSide ?? ts);
              const colour = colourOf(e.color) ?? "var(--text-3)";
              return (
                <g key={e.id}>
                  <path d={p.d} stroke={colour} strokeWidth={2} fill="none" strokeDasharray={e.style === "dashed" ? "8 6" : e.style === "dotted" ? "2 5" : undefined} strokeLinecap="round" />
                  {(e.toEnd ?? "arrow") === "arrow" ? <Arrow at={p.end} colour={colour} /> : null}
                  {e.fromEnd === "arrow" ? <Arrow at={p.start} colour={colour} /> : null}
                </g>
              );
            })}
          </svg>
          {doc.nodes.filter((n) => n.type !== "group").map(card)}
          {doc.edges.map((e) => {
            const [a, b] = [byId.get(e.fromNode), byId.get(e.toNode)];
            if (!e.label || !a || !b) return null;
            const [fs, ts] = bestSides(a, b);
            const { mid } = edgePath(a, e.fromSide ?? fs, b, e.toSide ?? ts);
            return (
              <span key={e.id} className={cx("absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-surface px-2 py-0.5 text-xs shadow-1", e.found === "clash" ? "border-danger/50 font-medium text-danger" : "border-line text-ink-2")} style={{ left: mid.x, top: mid.y }}>
                {e.label}
              </span>
            );
          })}
        </div>
        <div className={cx("crate-solid absolute bottom-3 z-10 flex items-center gap-0.5 rounded-lg bg-raised px-1 py-1 text-xs text-ink-2 shadow-2", proof ? "left-3" : "right-3")} onPointerDown={(e) => e.stopPropagation()}>
          <IconButton label="Zoom out" size="sm" onClick={() => zoomBy(1 / 1.2)}>
            <Minus size={14} aria-hidden />
          </IconButton>
          <Button size="sm" variant="ghost" className="min-w-[52px] tabular-nums" icon={<Maximize size={13} aria-hidden />} aria-label="Show everything" onClick={() => (setGlide(true), setView(fitView(doc.nodes, size)))}>
            {Math.round(view.z * 100)}%
          </Button>
          <IconButton label="Zoom in" size="sm" onClick={() => zoomBy(1.2)}>
            <Plus size={14} aria-hidden />
          </IconButton>
        </div>
      </div>
      {proof ? (
        <ProofPane
          proof={proof}
          file={source}
          onOpen={() => {
            if (!source) return;
            askSpot(source.id, proofSpot(proof));
            navigate(fileHref(source.id));
          }}
          onClose={() => setProof(null)}
        />
      ) : null}
    </div>
  );
}
