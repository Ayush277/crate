"use client";

import { useEffect, useState } from "react";
import { makeQr, qrSvg } from "@/lib/tools/qr";

/** Always black on white, which every phone's camera reads. */
export function Qr({ text, label, className }: { text: string; label: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void makeQr(text).then((q) => !gone && setSrc(`data:image/svg+xml,${encodeURIComponent(qrSvg(q))}`), () => undefined);
    return () => {
      gone = true;
    };
  }, [text]);
  return src ? <img src={src} alt={label} className={className} /> : <div aria-hidden className={className} />;
}
