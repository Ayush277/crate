"use client";

import { useAccount } from "./account-context";
import { Avatar } from "./avatar";

/** Your own picture. An admin's has the shape of the crate, with its blue edge, everywhere it shows. */
export function MyAvatar({ size = 28, className }: { size?: number; className?: string }) {
  const { profile, isAdmin } = useAccount();
  const name = profile?.display_name ?? "";
  if (!isAdmin) return <Avatar name={name} url={profile?.avatar_url} size={size} className={className} />;
  const edge = Math.max(1.5, size * 0.035);
  // The shape is narrower than a circle at its corners, so it's drawn a little bigger to look the same size.
  const full = Math.round(size * 1.12);
  return (
    <span aria-hidden className="crate-cut inline-grid shrink-0 place-items-center bg-[#2747D9]" style={{ width: full, height: full, margin: (size - full) / 2 }}>
      <span className="crate-cut grid place-items-center bg-surface" style={{ width: full - edge * 2, height: full - edge * 2 }}>
        <Avatar name={name} url={profile?.avatar_url} size={full - edge * 4} className="crate-cut !rounded-none" color="#0A0A0A" />
      </span>
    </span>
  );
}
