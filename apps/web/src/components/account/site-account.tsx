"use client";

import { cx } from "@crate/ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadSupabase } from "@/lib/account/load";
import { isSignedInHere } from "@/lib/account/session-hint";
import { accountsEnabled } from "@/lib/account/config";
import { Profile } from "@/lib/account/profile";
import { Avatar } from "./avatar";

/** On the website: the signed-in person's profile, null when signed out, undefined while checking. */
export function useSiteMe(): Profile | null | undefined {
  const [me, setMe] = useState<Profile | null | undefined>(undefined);
  useEffect(() => {
    if (!accountsEnabled) return;
    // Most visitors have never signed in here: nothing to fetch for them.
    if (!isSignedInHere()) return setMe(null); // eslint-disable-line react-hooks/set-state-in-effect
    let live = true;
    void loadSupabase().then(async (sb) => {
      const id = (await sb?.auth.getSession())?.data.session?.user.id;
      if (!sb || !id) return live && setMe(null);
      const { data: row } = await sb.from("profiles").select("*").eq("id", id).maybeSingle();
      const p = Profile.safeParse(row);
      if (live) setMe(p.success ? p.data : null);
    }).catch(() => live && setMe(null));
    return () => {
      live = false;
    };
  }, []);
  return me;
}

/** The website header: your picture when you're signed in, a Sign in link when accounts exist. */
export function SiteAccount({ compact = false }: { compact?: boolean }) {
  const me = useSiteMe();
  if (!accountsEnabled || me === undefined) return null;
  if (!me)
    return (
      <Link href="/login/" className={cx("ml-auto h-9 items-center rounded-[10px] px-2.5 text-[13px] text-white/70 outline-none hover:text-white focus-visible:shadow-focus md:ml-0", compact ? "hidden" : "hidden lg:inline-flex")}>
        Sign in
      </Link>
    );
  return (
    <Link href="/app/account/" title={me.display_name} aria-label={`Your profile: ${me.display_name}`} className="ml-auto shrink-0 rounded-full outline-none ring-2 ring-white/15 focus-visible:shadow-focus md:ml-0">
      <Avatar name={me.display_name} url={me.avatar_url} size={30} />
    </Link>
  );
}
