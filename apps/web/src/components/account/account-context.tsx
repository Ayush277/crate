"use client";

import { rememberSignedIn } from "@/lib/boot";
import type { User } from "@supabase/supabase-js";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onDesktop } from "@/lib/desktop/native";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";
import * as api from "@/lib/account/api";
import type { Profile, ProfileEdit } from "@/lib/account/profile";
import type { LockedFeature } from "@/lib/account/guest";
import { forgetProfile, saveProfile, savedProfile, savedUser } from "@/lib/account/session-hint";

const FeedbackDialog = lazy(() => import("./feedback-dialog"));
const SignUpWall = lazy(() => import("./sign-up-wall"));

/**
 * off: this build has no account service (or it's the Mac app, which can't finish Google's
 * sign-in yet); loading: checking for a session; signed-out; signed-in with a profile.
 */
export type AccountStatus = "off" | "loading" | "signed-out" | "signed-in";

interface AccountValue {
  status: AccountStatus;
  /** Why accounts are off, for the person reading the Account page. */
  offReason: "not-set-up" | "desktop" | null;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  /** Feedback is only offered to people with a name and a picture. */
  canGiveFeedback: boolean;
  googlePicture: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  saveProfile: (edit: ProfileEdit) => Promise<void>;
  uploadAvatar: (file: Blob) => Promise<void>;
  useGooglePicture: () => Promise<void>;
  removePicture: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  openFeedback: () => void;
  /** Signed out on a copy with accounts: two files, and the rest needs a free account (0073). */
  guest: boolean;
  /** True when the feature can be used; otherwise shows the sign-up prompt and returns false. */
  requireAccount: (feature: LockedFeature) => boolean;
}

const AccountContext = createContext<AccountValue | null>(null);

export function useAccount(): AccountValue {
  const v = useContext(AccountContext);
  if (!v) throw new Error("useAccount outside AccountProvider");
  return v;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [offReason, setOffReason] = useState<AccountValue["offReason"]>(accountsEnabled ? null : "not-set-up");
  const [status, setStatus] = useState<AccountStatus>(accountsEnabled ? "loading" : "off");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [admin, setAdmin] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [wall, setWall] = useState<LockedFeature | null>(null);

  useEffect(() => {
    if (!accountsEnabled) return;
    if (onDesktop()) {
      setOffReason("desktop"); // eslint-disable-line react-hooks/set-state-in-effect
      setStatus("off");
      return;
    }
    const sb = supabase();
    if (!sb) return;
    let cancelled = false;
    // Signed in on this device before: show the saved profile at once; the checks below confirm it.
    const known = savedUser();
    const cached = known ? savedProfile(known.id) : null;
    if (known && cached) {
      setUser(known);
      setProfile(cached.profile);
      setAdmin(cached.admin);
      setStatus("signed-in");
    }
    const apply = async (u: User | null) => {
      if (cancelled) return;
      setUser(u);
      rememberSignedIn(!!u);
      if (!u) {
        forgetProfile();
        setProfile(null);
        setAdmin(false);
        setStatus("signed-out");
        return;
      }
      try {
        const [p, a] = await Promise.all([api.loadProfile(sb, u), api.isAdmin(sb)]);
        if (cancelled) return;
        setProfile(p);
        setAdmin(a);
        setStatus("signed-in");
      } catch {
        if (!cancelled) setStatus("signed-out");
      }
    };
    void sb.auth.getSession().then(({ data }) => apply(data.session?.user ?? null));
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void apply(session?.user ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Remember the profile on this device, so the next visit can show it before the network answers.
  useEffect(() => {
    if (status === "signed-in" && user && profile) saveProfile(user.id, profile, admin);
  }, [status, user, profile, admin]);

  const need = useCallback(() => {
    const sb = supabase();
    if (!sb || !user) throw new api.AccountError("Sign in first.");
    return { sb, id: user.id };
  }, [user]);

  const value = useMemo<AccountValue>(() => {
    const googlePic = api.googlePicture(user);
    return {
      status,
      offReason,
      user,
      profile,
      isAdmin: admin,
      canGiveFeedback: status === "signed-in" && !!profile?.avatar_url && !!profile.display_name.trim(),
      googlePicture: googlePic,
      signIn: async () => {
        const sb = supabase();
        if (!sb) return;
        const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/app/account/` } });
        if (error) throw new api.AccountError("Couldn't start signing in with Google. Try again in a moment.");
      },
      signOut: async () => {
        await supabase()?.auth.signOut();
      },
      saveProfile: async (edit) => {
        const { sb, id } = need();
        setProfile(await api.saveProfile(sb, id, edit));
      },
      uploadAvatar: async (file) => {
        const { sb, id } = need();
        setProfile(await api.uploadAvatar(sb, id, file));
      },
      useGooglePicture: async () => {
        const { sb, id } = need();
        if (!googlePic) throw new api.AccountError("Your Google account has no picture to use.");
        setProfile(await api.setAvatarUrl(sb, id, googlePic));
        await api.removeAvatars(sb, id);
      },
      removePicture: async () => {
        const { sb, id } = need();
        setProfile(await api.setAvatarUrl(sb, id, null));
        await api.removeAvatars(sb, id);
      },
      deleteAccount: async () => {
        const { sb, id } = need();
        await api.deleteAccount(sb, id);
      },
      openFeedback: () => setFeedbackOpen(true),
      guest: status === "signed-out",
      requireAccount: (feature) => {
        if (status !== "signed-out") return true;
        setWall(feature);
        return false;
      },
    };
  }, [status, offReason, user, profile, admin, need]);

  return (
    <AccountContext.Provider value={value}>
      {children}
      {feedbackOpen ? (
        <Suspense fallback={null}>
          <FeedbackDialog onClose={() => setFeedbackOpen(false)} />
        </Suspense>
      ) : null}
      {wall ? (
        <Suspense fallback={null}>
          <SignUpWall feature={wall} onClose={() => setWall(null)} />
        </Suspense>
      ) : null}
    </AccountContext.Provider>
  );
}
