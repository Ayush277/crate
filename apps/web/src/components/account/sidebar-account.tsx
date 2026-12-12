"use client";

import { cx } from "@crate/ui";
import Link from "next/link";
import { useShell } from "@/components/shell/shell-context";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";

/** Your picture and name at the foot of the sidebar, opening your profile. */
export function SidebarAccount({ labelHidden, center }: { labelHidden: string; center: string }) {
  const { status, profile } = useAccount();
  const { navigate, path } = useShell();
  if (status !== "signed-in" || !profile) return null;
  return (
    <Link
      href="/app/account/"
      aria-current={path === "/app/account/" ? "page" : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.button !== 0) return;
        e.preventDefault();
        navigate("/app/account/");
      }}
      className={cx("flex items-center gap-2 rounded-sm px-1.5 py-1 text-sm text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus aria-[current=page]:bg-hover aria-[current=page]:text-ink", center)}
    >
      <Avatar name={profile.display_name} url={profile.avatar_url} size={24} />
      <span className={cx("min-w-0", labelHidden)}>
        <span className="block truncate font-medium">{profile.display_name}</span>
        {profile.role || profile.organization ? <span className="block truncate text-xs text-ink-3">{[profile.role, profile.organization].filter(Boolean).join(" · ")}</span> : null}
      </span>
    </Link>
  );
}
