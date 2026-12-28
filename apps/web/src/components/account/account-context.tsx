"use client";

import { rememberSignedIn } from "@/lib/boot";
import type { User } from "@supabase/supabase-js";
import { useToast } from "@crate/ui";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { listenDesktop, onDesktop, takeSignIn } from "@/lib/desktop/native";
import { MAC_RETURN } from "@/lib/account/mac-sign-in";
import { loadSupabase } from "@/lib/account/load";
import { accountsEnabled } from "@/lib/account/config";
import * as api from "@/lib/account/api";
import type { Profile, ProfileEdit } from "@/lib/account/profile";
import { GUEST_TABS, setGuestGate, type LockedFeature } from "@/lib/account/guest";
import { MAX_TABS } from "@/lib/tabs";
import { useShell } from "@/components/shell/shell-context";
import { forgetProfile, saveProfile, savedProfile, savedUser } from "@/lib/account/session-hint";

const FeedbackDialog = lazy(() => import("./feedback-dialog"));
const SignUpWall = lazy(() => import("./sign-up-wall"));

/**
 * off: this build has no account service; loading: checking for a session; signed-out; signed-in with a profile.
 */
export type AccountStatus = "off" | "loading" | "signed-out" | "signed-in";

interface AccountValue {
  status: AccountStatus;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  /** Feedback is only offered to people with a name and a picture. */
  canGiveFeedback: boolean;
  googlePicture: string | null;
  /** Leaves for Google, or in the Mac app opens Google in the person's browser and returns straight away. */
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  saveProfile: (edit: ProfileEdit) => Promise<void>;
  uploadAvatar: (file: Blob) => Promise<void>;
  useGooglePicture: () => Promise<void>;
  removePicture: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  openFeedback: () => void;
  /** Signed out on the website: three tabs and three files to read, and the rest needs a free account (0073). Never in the Mac app. */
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
  const toast = useToast();
  const [status, setStatus] = useState<AccountStatus>(accountsEnabled ? "loading" : "off");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [admin, setAdmin] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [wall, setWall] = useState<LockedFeature | null>(null);
  const { setTabLimit, noRoomFor, setNoRoomFor } = useShell();
  const guest = status === "signed-out" && !onDesktop();
  useEffect(() => {
    setTabLimit(guest ? GUEST_TABS : MAX_TABS);
    setGuestGate(guest ? setWall : null);
    return () => setGuestGate(null);
  }, [guest, setTabLimit]);

  useEffect(() => {
    if (!accountsEnabled) return;
    let cancelled = false;
    let unsubscribe = () => {};
    // Signed in on this device before: show the saved profile at once; the checks below confirm it.
    const known = savedUser();
    const cached = known ? savedProfile(known.id) : null;
    if (known && cached) {
      setUser(known); // eslint-disable-line react-hooks/set-state-in-effect -- shown before the network answers
      setProfile(cached.profile);
      setAdmin(cached.admin);
      setStatus("signed-in");
    }
    void (async () => {
      // Without internet the service's code, or its answer, may not come: someone known here stays signed in.
      const sb = await loadSupabase().catch(() => null);
      if (cancelled) return;
      if (!sb) return void (known && cached ? null : setStatus("signed-out"));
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
          if (!cancelled && !(known && cached)) setStatus("signed-out");
        }
      };
      void sb.auth.getSession().then(({ data }) => {
        const u = data.session?.user ?? null;
        // An old session that couldn't be renewed for want of internet is still saved; it renews once back online.
        if (!u && savedUser()) return cached ? undefined : setStatus("signed-out");
        return apply(u);
      });
      const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN" || (event === "TOKEN_REFRESHED" && !cached) || event === "SIGNED_OUT" || event === "USER_UPDATED") void apply(session?.user ?? null);
      });
      unsubscribe = () => sub.subscription.unsubscribe();
    })();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // The Mac app: the browser hands back a one-time code, which only this window can turn into a sign-in.
  const finishSignIn = useEffectEvent(async () => {
    const back = await takeSignIn().catch(() => null);
    const sb = back ? await loadSupabase() : null;
    if (!back || !sb) return;
    if (!back.code) {
      toast.show({ message: "You're not signed in. The sign-in was cancelled or didn't finish." });
      return;
    }
    const { data, error } = await sb.auth.exchangeCodeForSession(back.code);
    if (error) {
      console.warn("sign-in", error.message);
      toast.show({ message: "Couldn't finish signing in. Choose Sign in to try again.", tone: "danger", duration: 8000 });
      return;
    }
    const name = String((data.user?.user_metadata as Record<string, unknown> | undefined)?.full_name ?? "").trim();
    toast.show({ message: name ? `Signed in as ${name}.` : "You're signed in." });
  });
  useEffect(() => {
    if (!accountsEnabled || !onDesktop()) return;
    const off = listenDesktop({ signIn: () => void finishSignIn() });
    void finishSignIn(); // Crate was closed while the browser was open.
    return off;
  }, []);

  // Remember the profile on this device, so the next visit can show it before the network answers.
  // Links made here that have passed their end date: their stored copies go.
  useEffect(() => {
    if (status !== "signed-in" || !navigator.onLine) return;
    void (async () => {
      const sb = await loadSupabase();
      if (sb) await (await import("@/lib/account/short-links")).clearExpiredLinks(sb);
    })().catch(() => undefined);
  }, [status]);

  useEffect(() => {
    if (status === "signed-in" && user && profile) saveProfile(user.id, profile, admin);
  }, [status, user, profile, admin]);

  const need = useCallback(async () => {
    const sb = await loadSupabase();
    if (!sb || !user) throw new api.AccountError("Sign in first.");
    return { sb, id: user.id };
  }, [user]);

  const value = useMemo<AccountValue>(() => {
    const googlePic = api.googlePicture(user);
    return {
      status,
      user,
      profile,
      isAdmin: admin,
      canGiveFeedback: status === "signed-in" && !!profile?.avatar_url && !!profile.display_name.trim(),
      googlePicture: googlePic,
      signIn: async () => {
        const sb = await loadSupabase();
        if (!sb) return;
        const desktop = onDesktop();
        const { data, error } = await sb.auth.signInWithOAuth({
          provider: "google",
          options: desktop ? { redirectTo: MAC_RETURN, skipBrowserRedirect: true } : { redirectTo: `${window.location.origin}/app/account/` },
        });
        if (error || (desktop && !data.url)) throw new api.AccountError("Couldn't start signing in with Google. Try again in a moment.");
        // The Mac app sends web addresses to the default browser and stays where it is.
        if (desktop && data.url) window.location.assign(data.url);
      },
      signOut: async () => {
        // Signing out of the Mac app leaves the website signed in.
        await (await loadSupabase())?.auth.signOut(onDesktop() ? { scope: "local" } : undefined);
      },
      saveProfile: async (edit) => {
        const { sb, id } = await need();
        setProfile(await api.saveProfile(sb, id, edit));
      },
      uploadAvatar: async (file) => {
        const { sb, id } = await need();
        setProfile(await api.uploadAvatar(sb, id, file));
      },
      useGooglePicture: async () => {
        const { sb, id } = await need();
        if (!googlePic) throw new api.AccountError("Your Google account has no picture to use.");
        setProfile(await api.setAvatarUrl(sb, id, googlePic));
        await api.removeAvatars(sb, id);
      },
      removePicture: async () => {
        const { sb, id } = await need();
        setProfile(await api.setAvatarUrl(sb, id, null));
        await api.removeAvatars(sb, id);
      },
      deleteAccount: async () => {
        const { sb, id } = await need();
        await api.deleteAccount(sb, id);
      },
      openFeedback: () => setFeedbackOpen(true),
      guest,
      requireAccount: (feature) => {
        if (!guest) return true;
        setWall(feature);
        return false;
      },
    };
  }, [status, user, profile, admin, need, guest]);

  return (
    <AccountContext.Provider value={value}>
      {children}
      {feedbackOpen ? (
        <Suspense fallback={null}>
          <FeedbackDialog onClose={() => setFeedbackOpen(false)} />
        </Suspense>
      ) : null}
      {guest && (wall || noRoomFor) ? (
        <Suspense fallback={null}>
          <SignUpWall feature={noRoomFor ? "tabs" : wall!} wanted={noRoomFor} onClose={() => (setWall(null), setNoRoomFor(null))} />
        </Suspense>
      ) : null}
    </AccountContext.Provider>
  );
}
