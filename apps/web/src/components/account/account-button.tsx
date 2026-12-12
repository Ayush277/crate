"use client";

import { Button, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Tooltip } from "@crate/ui";
import { LogOut, MessageSquareHeart, UserRound } from "lucide-react";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";

/** The title bar's corner: your picture and a menu when signed in, Sign in otherwise. */
export function AccountButton() {
  const t = useT();
  const { status, profile, canGiveFeedback, openFeedback, signOut } = useAccount();
  const { navigate } = useShell();
  if (status === "off" || status === "loading") return null;
  if (status === "signed-out" || !profile)
    return (
      <Button size="sm" variant="ghost" onClick={() => navigate("/app/account/")}>
        {t("Sign in")}
      </Button>
    );
  return (
    <Menu>
      <Tooltip content={profile.display_name || t("Account")}>
        <MenuTrigger asChild>
          <button type="button" aria-label={`${t("Account")}: ${profile.display_name}`} className="ml-1 rounded-full outline-none focus-visible:shadow-focus">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={26} />
          </button>
        </MenuTrigger>
      </Tooltip>
      <MenuContent align="end">
        <MenuLabel>
          <span className="flex items-center gap-2 py-1">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={32} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{profile.display_name}</span>
              {profile.role || profile.organization ? (
                <span className="block truncate text-xs font-normal text-ink-3">{[profile.role, profile.organization].filter(Boolean).join(" · ")}</span>
              ) : null}
            </span>
          </span>
        </MenuLabel>
        <MenuSeparator />
        <MenuItem icon={<UserRound size={14} />} onSelect={() => navigate("/app/account/")}>
          {t("Profile")}
        </MenuItem>
        {canGiveFeedback ? (
          <MenuItem icon={<MessageSquareHeart size={14} />} onSelect={openFeedback}>
            {t("Give feedback")}
          </MenuItem>
        ) : null}
        <MenuSeparator />
        <MenuItem icon={<LogOut size={14} />} onSelect={() => void signOut()}>
          {t("Sign out")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
