"use client";

import { Button, cx, Dialog, IconButton, useToast } from "@crate/ui";
import { ChevronDown, ChevronUp, ImagePlus } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { GRADIENTS } from "@/lib/docs/cover";
import { bannerClass, bannerCss, bannerPicture, MAX_GIF_BYTES, MOTION_BANNERS, type Banner } from "@/lib/banners";

export const PAGE_ICONS = ["📄", "📝", "📒", "📚", "🗓️", "✅", "🎯", "💡", "🚀", "🧠", "📊", "💼", "🎨", "🌱", "⭐", "🔥", "☕", "🏠", "✈️", "🎓"];

/** Opens the banner chooser: gradients, moving banners, or your own picture (GIFs keep moving). */
export function BannerPicker({ open, onClose, onPick, note }: { open: boolean; onClose: () => void; onPick: (b: Banner) => void; note: string }) {
  const upload = useRef<HTMLInputElement>(null);
  const toast = useToast();
  if (!open) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Banner" description={note} width={520}>
      <p className="mb-1.5 text-xs font-medium text-ink-3">Colours</p>
      <div className="grid grid-cols-5 gap-2">
        {GRADIENTS.map((g) => (
          <button key={g.id} type="button" aria-label={g.name} title={g.name} onClick={() => (onPick({ kind: "gradient", id: g.id }), onClose())} className="h-14 rounded-md shadow-1 outline-none ring-accent transition-transform hover:scale-[1.04] focus-visible:ring-2 motion-reduce:transition-none" style={{ background: g.css }} />
        ))}
      </div>
      <p className="mb-1.5 mt-4 text-xs font-medium text-ink-3">Moving</p>
      <div className="grid grid-cols-3 gap-2">
        {MOTION_BANNERS.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-label={`${g.name} (moving)`}
            title={g.name}
            onClick={() => (onPick({ kind: "motion", id: g.id }), onClose())}
            className={cx("relative h-14 overflow-hidden rounded-md shadow-1 outline-none ring-accent transition-transform hover:scale-[1.04] focus-visible:ring-2 motion-reduce:transition-none", `crate-motion crate-motion-${g.id}`)}
            style={{ background: g.css }}
          >
            <span className="absolute bottom-1 left-1.5 text-[11px] font-medium text-white drop-shadow">{g.name}</span>
          </button>
        ))}
      </div>
      <Button className="mt-4 w-full" icon={<ImagePlus size={14} aria-hidden />} onClick={() => upload.current?.click()}>
        Upload a picture or GIF
      </Button>
      <p className="mt-1.5 text-center text-2xs text-ink-3">GIFs up to {MAX_GIF_BYTES / 1024 / 1024} MB keep moving; bigger pictures are saved as a still.</p>
      <input
        ref={upload}
        type="file"
        accept="image/png,image/gif,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!/^image\/(png|gif|jpeg|webp)$/.test(f.type) || f.size > 25 * 1024 * 1024) return toast.show({ message: "Use a PNG, GIF, JPEG or WebP picture under 25 MB.", tone: "danger" });
          void bannerPicture(f)
            .then((src) => (onPick({ kind: "image", src, y: 50 }), onClose()))
            .catch(() => toast.show({ message: "Couldn't read that picture.", tone: "danger" }));
        }}
      />
    </Dialog>
  );
}

/** A banner with hover controls to change, nudge or remove it. */
export function BannerStrip({ banner, onChange, editable, className, note, children }: { banner: Banner | null; onChange: (b: Banner | null) => void; editable: boolean; className?: string; note: string; children?: ReactNode }) {
  const [picking, setPicking] = useState(false);
  if (!banner) return null;
  return (
    <div className={cx("group/banner crate-enter relative overflow-hidden", bannerClass(banner), className)} style={{ background: bannerCss(banner) }} role="img" aria-label="Banner">
      {children}
      {editable ? (
        <div className="absolute bottom-2 right-2 flex gap-1 opacity-0 transition-opacity group-hover/banner:opacity-100 focus-within:opacity-100">
          {banner.kind === "image" ? (
            <>
              <IconButton label="Move the picture up" size="xs" className="bg-surface/90" onClick={() => onChange({ ...banner, y: Math.max(0, (banner.y ?? 50) - 10) })}>
                <ChevronUp size={13} aria-hidden />
              </IconButton>
              <IconButton label="Move the picture down" size="xs" className="bg-surface/90" onClick={() => onChange({ ...banner, y: Math.min(100, (banner.y ?? 50) + 10) })}>
                <ChevronDown size={13} aria-hidden />
              </IconButton>
            </>
          ) : null}
          <Button size="xs" className="bg-surface/90" onClick={() => setPicking(true)}>
            Change banner
          </Button>
          <Button size="xs" className="bg-surface/90" onClick={() => onChange(null)}>
            Remove
          </Button>
        </div>
      ) : null}
      <BannerPicker open={picking} onClose={() => setPicking(false)} onPick={onChange} note={note} />
    </div>
  );
}

/** Chooses a page icon: common ones, or any emoji typed in. */
export function IconPicker({ open, current, onClose, onPick }: { open: boolean; current: string | null; onClose: () => void; onPick: (icon: string | null) => void }) {
  const [v, setV] = useState("");
  if (!open) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Page icon" width={420} footer={current ? <Button variant="ghost" onClick={() => (onPick(null), onClose())}>Remove icon</Button> : undefined}>
      <div className="grid grid-cols-10 gap-1">
        {PAGE_ICONS.map((e) => (
          <button key={e} type="button" onClick={() => (onPick(e), onClose())} className="grid aspect-square place-items-center rounded-sm text-2xl hover:bg-sunken focus-visible:shadow-focus">
            {e}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} maxLength={16} placeholder="Or type any emoji" aria-label="Any emoji" className="h-8 flex-1 rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
        <Button size="sm" disabled={!v.trim()} onClick={() => (onPick([...v.trim()].slice(0, 2).join("")), onClose())}>
          Use
        </Button>
      </div>
    </Dialog>
  );
}
