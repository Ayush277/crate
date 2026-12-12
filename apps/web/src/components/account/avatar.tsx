"use client";

import { cx } from "@crate/ui";
import { useState } from "react";
import { accountConfig } from "@/lib/account/config";
import { initials, isAvatarUrl } from "@/lib/account/profile";

/**
 * A person's picture (still or animated), or their initials when they have none or it can't load.
 * Only pictures from the account service's bucket or Google are ever loaded.
 */
export function Avatar({ name, url, size = 28, className, color = "#2747D9" }: { name: string; url: string | null | undefined; size?: number; className?: string; color?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = isAvatarUrl(url, accountConfig?.host ?? null) && broken !== url;
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)), background: ok ? undefined : color }}
      className={cx("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-sunken font-semibold text-white", className)}
    >
      {ok ? (
        <img src={url!} alt="" width={size} height={size} referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(url!)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}
