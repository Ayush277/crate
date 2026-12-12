"use client";

import type { User } from "@supabase/supabase-js";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onDesktop } from "@/lib/desktop/native";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";
import * as api from "@/lib/account/api";
import type { Profile, ProfileEdit } from "@/lib/account/profile";

const FeedbackDialog = lazy(() => import("./feedback-dialog"));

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
    const apply = async (u: User | null) => {
      if (cancelled) return;
      setUser(u);
      if (!u) {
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
    </AccountContext.Provider>
  );
}
