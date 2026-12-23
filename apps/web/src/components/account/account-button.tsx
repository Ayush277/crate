"use client";

import { Button, cx, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Tooltip, useToast } from "@crate/ui";
import { FolderSync, LogOut, MessageSquareHeart, Settings, UserRound } from "lucide-react";
import { useSync } from "@/components/sync/sync-context";
import { useShell } from "@/components/shell/shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";

/** The title bar's corner: your picture and a menu when signed in, Sign in otherwise. */
export function AccountButton() {
  const t = useT();
  const { status, profile, canGiveFeedback, openFeedback, signIn, signOut } = useAccount();
  const { navigate } = useShell();
  const toast = useToast();
  const sync = useSync();
  const paused = sync.state === "reconnect" || sync.state === "error";
  const desktop = useOnDesktop();
  // The Mac app opens Google in the person's browser; the website shows its sign-in page first.
  const start = () => {
    if (!desktop) return navigate("/app/account/");
    void signIn().then(
      () => toast.show({ message: "Finish signing in in your browser. Crate comes back by itself." }),
      (e: unknown) => toast.show({ message: e instanceof Error ? e.message : "Couldn't start signing in.", tone: "danger" }),
    );
  };
  if (status === "off" || status === "loading") return null;
  if (status === "signed-out" || !profile)
    return (
      <Button size="sm" variant="ghost" onClick={start}>
        {t("Sign in")}
      </Button>
    );
  return (
    <Menu>
      <Tooltip content={profile.display_name || t("Account")}>
        <MenuTrigger asChild>
          <button type="button" aria-label={`${t("Account")}: ${profile.display_name}`} className="relative ml-1.5 rounded-full outline-none transition-[scale] duration-200 hover:scale-105 focus-visible:shadow-focus">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={28} className="ring-2 ring-accent/30" />
            {sync.driveOn ? <span aria-hidden className={cx("absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-raised", paused ? "bg-warn" : "bg-ok")} /> : null}
          </button>
        </MenuTrigger>
      </Tooltip>
      <MenuContent align="end">
        <MenuLabel>
          <span className="flex min-w-[220px] items-center gap-3 py-1.5">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={44} className="ring-2 ring-accent/30" />
            <span className="min-w-0">
              <span className="block truncate text-md font-semibold tracking-[-0.01em] text-ink">{profile.display_name}</span>
              {profile.role || profile.organization ? (
                <span className="block truncate text-xs font-normal text-ink-3">{[profile.role, profile.organization].filter(Boolean).join(" · ")}</span>
              ) : null}
            </span>
          </span>
        </MenuLabel>
        <MenuSeparator />
        <MenuItem icon={<UserRound size={15} className="crate-duo" />} onSelect={() => navigate("/app/account/")}>
          {t("Profile")}
        </MenuItem>
        {sync.driveSetUp ? (
          <MenuItem icon={<FolderSync size={15} className="crate-duo" />} onSelect={() => navigate("/app/account/")}>
            <span className="flex items-center justify-between gap-3">
              Google Drive sync
              <span className={cx("rounded-full px-2 py-0.5 text-2xs font-medium", !sync.driveOn ? "bg-hover text-ink-2" : paused ? "bg-warn/12 text-warn" : "bg-ok/12 text-ok")}>{!sync.driveOn ? "Off" : paused ? "Paused" : "On"}</span>
            </span>
          </MenuItem>
        ) : null}
        <MenuItem icon={<Settings size={15} className="crate-duo" />} onSelect={() => navigate("/app/settings/")}>
          {t("Settings")}
        </MenuItem>
        {canGiveFeedback ? (
          <MenuItem icon={<MessageSquareHeart size={15} className="crate-duo" />} onSelect={openFeedback}>
            {t("Give feedback")}
          </MenuItem>
        ) : null}
        <MenuSeparator />
        <MenuItem icon={<LogOut size={15} />} onSelect={() => void signOut()}>
          {t("Sign out")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
