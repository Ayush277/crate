"use client";

import { formatBytes, splitName } from "@crate/file-core";
import { cx, inputClass, Segmented, useToast } from "@crate/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { hrefParam } from "@/lib/places";
import { canvasOf, cleanSignature, drawAt, fitJpeg, openPicture, toBlob, withDpi, type Crop, type Picture } from "@/lib/tools/picture";
import { Field, panel, PickPicture, SaveResult, useBlobUrl } from "./common";

const SIZES = [
  { id: "in", label: "India passport, visa and most forms: 35 × 45 mm", w: 35, h: 45 },
  { id: "sq", label: "Square, US visa and OCI: 51 × 51 mm (2 × 2 in)", w: 51, h: 51 },
  { id: "pan", label: "PAN card form: 25 × 35 mm", w: 25, h: 35 },
  { id: "own", label: "Another size", w: 0, h: 0 },
] as const;
const PAPERS = { "4x6": { label: "4 × 6 in photo paper", w: 101.6, h: 152.4 }, a4: { label: "A4", w: 210, h: 297 } } as const;
const DPI = 300;
const px = (mm: number) => Math.round((mm / 25.4) * DPI);
const LIMITS = ["", "20", "50", "100", "200"];

export default function PassportTool() {
  const { href } = useShell();
  const [tab, setTab] = useState<"photo" | "signature">(() => (hrefParam(href, "p") === "signature" ? "signature" : "photo"));
  return (
    <div className="flex flex-col gap-4">
      <Segmented label="What to make" className="self-start" value={tab} onValueChange={setTab} options={[{ value: "photo", label: "Photo" }, { value: "signature", label: "Signature" }]} />
      {tab === "photo" ? <PhotoPart /> : <SignaturePart />}
    </div>
  );
}

function LimitField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-xs font-medium text-ink-2">
      File size limit
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputClass, "mt-1")}>
        {LIMITS.map((l) => (
          <option key={l} value={l}>
            {l ? `Under ${l} KB` : "No limit"}
          </option>
        ))}
      </select>
    </label>
  );
}

function PhotoPart() {
  const toast = useToast();
  const [src, setSrc] = useState<{ name: string; picture: Picture; url: string } | null>(null);
  const [size, setSize] = useState<(typeof SIZES)[number]["id"]>("in");
  const [own, setOwn] = useState({ w: "35", h: "45" });
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState({ x: 0.5, y: 0.45 });
  const [limit, setLimit] = useState("");
  const [paper, setPaper] = useState<keyof typeof PAPERS>("4x6");
  const [out, setOut] = useState<{ photo: Blob; sheet: Blob; count: number; over: boolean } | null>(null);
  const sheetUrl = useBlobUrl(out?.sheet ?? null);
  const frame = useRef<HTMLDivElement>(null);
  const preset = SIZES.find((s) => s.id === size)!;
  const mm = useMemo(() => (size === "own" ? { w: Number(own.w), h: Number(own.h) } : { w: preset.w, h: preset.h }), [size, own, preset]);
  const good = mm.w >= 10 && mm.h >= 10 && mm.w <= 100 && mm.h <= 150;

  /** The part of the photo inside the frame. */
  const crop = useMemo<Crop | null>(() => {
    if (!src || !good) return null;
    const { width, height } = src.picture;
    const k = Math.min(width / mm.w, height / mm.h) / zoom;
    const [w, h] = [mm.w * k, mm.h * k];
    return { w, h, x: Math.min(width - w, Math.max(0, at.x * width - w / 2)), y: Math.min(height - h, Math.max(0, at.y * height - h / 2)) };
  }, [src, mm, good, zoom, at]);

  useEffect(() => () => void (src && URL.revokeObjectURL(src.url)), [src]);
  useEffect(() => {
    if (!src || !crop) return;
    let gone = false;
    const make = async () => {
      const [w, h] = [px(mm.w), px(mm.h)];
      const draw = (a: number, b: number) => drawAt(src.picture, a, b, crop);
      const fitted = limit ? await fitJpeg(draw, w, h, Number(limit) * 1000, true) : { blob: await toBlob(draw(w, h), "image/jpeg", 0.95), over: false };
      const one = draw(w, h);
      // As many as fit with room to cut between them, on whichever way round holds more.
      const gap = px(3);
      const fit = (pw: number, ph: number) => ({ pw, ph, cols: Math.floor((pw - gap) / (w + gap)), rows: Math.floor((ph - gap) / (h + gap)) });
      const [a, b] = [fit(px(PAPERS[paper].w), px(PAPERS[paper].h)), fit(px(PAPERS[paper].h), px(PAPERS[paper].w))];
      const best = b.cols * b.rows > a.cols * a.rows ? b : a;
      const sheet = canvasOf(best.pw, best.ph);
      const c = sheet.getContext("2d")!;
      c.fillStyle = "#fff";
      c.fillRect(0, 0, sheet.width, sheet.height);
      c.strokeStyle = "#c8c8c8";
      const left = Math.round((best.pw - best.cols * (w + gap) + gap) / 2);
      const top = Math.round((best.ph - best.rows * (h + gap) + gap) / 2);
      for (let r = 0; r < best.rows; r++)
        for (let i = 0; i < best.cols; i++) {
          c.drawImage(one, left + i * (w + gap), top + r * (h + gap));
          c.strokeRect(left + i * (w + gap) - 0.5, top + r * (h + gap) - 0.5, w + 1, h + 1);
        }
      const [photo, printed] = await Promise.all([withDpi(fitted.blob, DPI), toBlob(sheet, "image/jpeg", 0.95).then((x) => withDpi(x, DPI))]);
      if (!gone) setOut({ photo, sheet: printed, count: best.cols * best.rows, over: fitted.over });
    };
    const timer = setTimeout(() => void make().catch((e: unknown) => !gone && toast.show({ message: describeError(e), tone: "danger" })), 300);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [src, crop, mm, limit, paper, toast]);

  const pick = async ([f]: { name: string; blob: Blob }[]) => {
    if (!f) return;
    try {
      const picture = await openPicture(f.blob);
      const k = Math.min(1, 1200 / Math.max(picture.width, picture.height));
      const shown = await toBlob(drawAt(picture, picture.width * k, picture.height * k), "image/jpeg", 0.9);
      setOut(null);
      setZoom(1);
      setAt({ x: 0.5, y: 0.45 });
      setSrc({ name: splitName(f.name).base, picture, url: URL.createObjectURL(shown) });
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };
  /** Moves the photo under the frame by a share of the frame. */
  const shift = (dx: number, dy: number) => {
    if (!src || !crop) return;
    const { width, height } = src.picture;
    setAt({ x: (crop.x + crop.w / 2 - dx * crop.w) / width, y: (crop.y + crop.h / 2 - dy * crop.h) / height });
  };

  return (
    <>
      <PickPicture onPick={(f) => void pick(f)} label={src ? "Choose another" : "Choose a photo"} />
      {src ? (
        <div className="grid gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
          <div className={cx(panel, "flex flex-col gap-3 self-start")}>
            <label className="block text-xs font-medium text-ink-2">
              Size
              <select value={size} onChange={(e) => setSize(e.target.value as typeof size)} className={cx(inputClass, "mt-1")}>
                {SIZES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            {size === "own" ? (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Width (mm)" inputMode="decimal" value={own.w} onChange={(e) => setOwn({ ...own, w: e.target.value })} />
                <Field label="Height (mm)" inputMode="decimal" value={own.h} onChange={(e) => setOwn({ ...own, h: e.target.value })} />
              </div>
            ) : null}
            {crop ? (
              <div
                ref={frame}
                tabIndex={0}
                role="group"
                aria-label="Photo position. Drag, or use the arrow keys."
                className="relative mx-auto w-full max-w-[230px] cursor-grab touch-none overflow-hidden rounded-sm border border-line-strong bg-sunken outline-none focus-visible:shadow-focus"
                style={{ aspectRatio: `${mm.w} / ${mm.h}` }}
                onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  shift(e.movementX / r.width, e.movementY / r.height);
                }}
                onKeyDown={(e) => {
                  const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
                  if (!d) return;
                  e.preventDefault();
                  shift(d[0]!, d[1]!);
                }}
              >
                <img
                  src={src.url}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute max-w-none select-none"
                  style={{ width: `${(src.picture.width / crop.w) * 100}%`, height: `${(src.picture.height / crop.h) * 100}%`, left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%` }}
                />
                <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                  <ellipse cx="50" cy="46" rx="29" ry="36" fill="none" stroke="#fff" strokeOpacity="0.9" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
                </svg>
              </div>
            ) : (
              <p className="text-xs text-danger">Use a width of 10 to 100 mm and a height of 10 to 150 mm.</p>
            )}
            <label className="block text-xs font-medium text-ink-2">
              Zoom
              <input type="range" min={1} max={5} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
            </label>
            <p className="text-xs text-ink-3">Fill the dashed line with the face, from the chin to the top of the hair. Crate doesn&apos;t change the background: take the photo against a plain, light wall, and check the rules of the form you&apos;re filling in.</p>
          </div>
          <div className="flex flex-col gap-4">
            <section className={cx(panel, "flex flex-col gap-3")}>
              <h3 className="text-sm font-semibold">One photo, for uploading</h3>
              <div className="max-w-[200px]">
                <LimitField value={limit} onChange={setLimit} />
              </div>
              {out ? <SaveResult name={`${src.name} ${mm.w}x${mm.h}mm.jpg`} blob={out.photo} note={`${px(mm.w)} × ${px(mm.h)} px, ${formatBytes(out.photo.size)}${out.over ? `. Still over ${limit} KB` : ""}`} /> : <p className="text-sm text-ink-2">Working…</p>}
            </section>
            <section className={cx(panel, "flex flex-col gap-3")}>
              <h3 className="text-sm font-semibold">A sheet to print and cut</h3>
              <Segmented label="Paper" className="self-start" value={paper} onValueChange={setPaper} options={Object.entries(PAPERS).map(([value, p]) => ({ value: value as keyof typeof PAPERS, label: p.label }))} />
              {out && sheetUrl ? (
                <>
                  <img src={sheetUrl} alt={`Sheet with ${out.count} photos`} className="max-h-[260px] max-w-full self-start border border-line-subtle object-contain" />
                  <SaveResult name={`${src.name} sheet.jpg`} blob={out.sheet} note={`${out.count} photos. Print at 100%, without “fit to page”.`} />
                </>
              ) : null}
            </section>
          </div>
        </div>
      ) : null}
    </>
  );
}

function SignaturePart() {
  const toast = useToast();
  const [src, setSrc] = useState<Picture | null>(null);
  const [strength, setStrength] = useState(0.35);
  const [ground, setGround] = useState<"white" | "clear">("white");
  const [ink, setInk] = useState("#111111");
  const [limit, setLimit] = useState("20");
  const [out, setOut] = useState<{ blob: Blob; w: number; h: number; over: boolean } | "none" | null>(null);
  const url = useBlobUrl(out && out !== "none" ? out.blob : null);
  useEffect(() => {
    if (!src) return;
    let gone = false;
    const make = async () => {
      const c = cleanSignature(src, strength, ground, ink || null);
      if (!c) return setOut("none");
      if (ground === "clear") return setOut({ blob: await toBlob(c, "image/png"), w: c.width, h: c.height, over: false });
      const f = limit ? await fitJpeg((w, h) => drawAt(c, w, h), c.width, c.height, Number(limit) * 1000) : { blob: await toBlob(c, "image/jpeg", 0.95), width: c.width, height: c.height, over: false };
      if (!gone) setOut({ blob: f.blob, w: f.width, h: f.height, over: f.over });
    };
    const timer = setTimeout(() => void make().catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" })), 200);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [src, strength, ground, ink, limit, toast]);
  return (
    <>
      <PickPicture
        label={src ? "Choose another" : "Choose a photo"}
        onPick={([f]) =>
          f &&
          void openPicture(f.blob).then(
            (p) => {
              setOut(null);
              setSrc(p);
            },
            (e: unknown) => toast.show({ message: describeError(e), tone: "danger" }),
          )
        }
      />
      {src ? (
        <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
          <div className={cx(panel, "flex flex-col gap-3 self-start")}>
            <Segmented label="Background" value={ground} onValueChange={setGround} options={[{ value: "white", label: "White (JPG)" }, { value: "clear", label: "None (PNG)" }]} />
            <Segmented label="Ink" value={ink} onValueChange={setInk} options={[{ value: "#111111", label: "Black" }, { value: "#1b2f8f", label: "Blue" }, { value: "", label: "As it is" }]} />
            <label className="block text-xs font-medium text-ink-2">
              Remove more of the paper
              <input type="range" min={0} max={1} step={0.01} value={strength} onChange={(e) => setStrength(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
            </label>
            {ground === "white" ? <LimitField value={limit} onChange={setLimit} /> : null}
          </div>
          <div className={cx(panel, "flex flex-col gap-3")}>
            {out === "none" ? (
              <p className="text-sm text-ink-2">No ink was found. Move the slider left, or use a sharper photo on plain white paper.</p>
            ) : out && url ? (
              <>
                <img src={url} alt="Your signature" className="max-h-[220px] max-w-full self-start rounded-sm border border-line-subtle bg-white object-contain" />
                <SaveResult name={ground === "clear" ? "Signature.png" : "Signature.jpg"} blob={out.blob} note={`${out.w} × ${out.h} px, ${formatBytes(out.blob.size)}${out.over ? `. Still over ${limit} KB` : ""}`} />
              </>
            ) : (
              <p className="text-sm text-ink-2">Working…</p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-3">Sign on plain white paper with a dark pen and photograph it in good light.</p>
      )}
    </>
  );
}
