"use client";

import { GoogleMark } from "./google-mark";
import { SyncCard } from "@/components/sync/sync-card";
import { Button, Dialog, EmptyState, TextField, useToast } from "@crate/ui";
import { Building2, Code2, Globe, HardDrive, ImagePlus, KeyRound, LogOut, MessageSquareHeart, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { getClaudeKey, providerLabel } from "@/lib/ai/ai";
import { useT } from "@/lib/i18n";
import { LIMITS, profileProblems, type Profile, type ProfileEdit } from "@/lib/account/profile";
import { useOnDesktop } from "@/lib/desktop/native";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";
import { FeedbackList } from "./feedback-list";
import { Wordmark } from "@/components/wordmark";
import { BannerPicker, BannerStrip } from "@/components/banner/banner-strip";
import { bannerCss, setBanner, useBanner } from "@/lib/banners";

/** Sign in or create an account with Google, then a profile people see beside your feedback and cursor. */
export function AccountView() {
  const t = useT();
  const { status, profile } = useAccount();

  if (status === "off")
    return (
      <AppPage title={t("Account")}>
        <EmptyState icon={<UserRound size={18} />} title="Accounts aren't set up on this copy of Crate">
          Crate works fully without an account. Accounts need an account service, which whoever runs this copy can add.
        </EmptyState>
      </AppPage>
    );
  if (status === "loading" || (status === "signed-in" && !profile))
    return (
      <AppPage title={t("Account")}>
        <p role="status" className="text-sm text-ink-3">
          Checking your sign-in…
        </p>
      </AppPage>
    );
  if (status === "signed-out") return <SignIn />;
  return <ProfilePage profile={profile!} />;
}

function SignIn() {
  const t = useT();
  const { signIn } = useAccount();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const desktop = useOnDesktop();
  const [inBrowser, setInBrowser] = useState(false);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(); // leaves for Google, then returns here; the Mac app opens the browser and stays
      if (desktop) {
        setBusy(false);
        setInBrowser(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start signing in.");
      setBusy(false);
    }
  };
  return (
    <BluePanel>
      <div className="crate-enter w-full max-w-[380px] text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-[18px] bg-white shadow-3">
          <Wordmark compact animate size={30} className="!text-[#0A0A0A]" />
        </span>
        <h2 className="mt-6 text-2xl font-semibold tracking-[-0.03em] text-white">{t("Welcome to Crate")}</h2>
        <p className="mt-1.5 text-sm text-white/75">Sign in or create your account. It&apos;s one step.</p>
        <Button variant="primary" size="lg" className="mt-7 w-full justify-center !bg-white !text-[#0A0A0A] hover:!bg-[#EEF1FF]" disabled={busy} onClick={() => void go()} icon={<GoogleMark />}>
          {busy ? "Opening Google…" : t("Continue with Google")}
        </Button>
        {desktop ? (
          <p role="status" className="mt-3 text-sm text-white/75">
            {inBrowser ? "Finish signing in in your browser. Crate comes back by itself." : "Opens in your browser, then comes back here."}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-3 text-sm text-[#FFD2D4]">
            {error}
          </p>
        ) : null}
        <ul className="mt-7 grid gap-2.5 text-left text-sm text-white/85">
          {[
            [<HardDrive key="d" size={14} aria-hidden />, "Your files stay on your device. Signing in uploads none of them."],
            [<ShieldCheck key="s" size={14} aria-hidden />, "Free during the beta. Nothing to pay."],
            [<Code2 key="c" size={14} aria-hidden />, "Code public on GitHub, so anyone can check it."],
          ].map(([icon, text]) => (
            <li key={String(text)} className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/15 text-white">{icon}</span>
              {text}
            </li>
          ))}
        </ul>
        <p className="mt-8 text-xs text-white/55">
          Google shares your name, email and picture with Crate. Your email is never shown to anyone.{" "}
          <a href="/privacy/" className="underline underline-offset-2 hover:text-white">
            Privacy
          </a>
        </p>
      </div>
    </BluePanel>
  );
}


function ProfilePage({ profile }: { profile: Profile }) {
  const t = useT();
  const toast = useToast();
  const { user, isAdmin, canGiveFeedback, openFeedback, signOut, saveProfile } = useAccount();
  const { navigate } = useShell();
  // Back from signing in on the website: people who already have a profile go straight to Home;
  // a brand-new account first gets the one-step setup, which then goes Home too.
  const [leaving] = useState(() => {
    if (!new URLSearchParams(window.location.search).has("welcome")) return false;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    let setUp = false;
    try {
      setUp = window.localStorage.getItem(`crate.setup.${profile.id}`) === "1";
    } catch {
      // Unknown: treat as not set up yet.
    }
    return !!profile.role || !!profile.organization || setUp;
  });
  useEffect(() => {
    if (leaving) navigate("/app/");
  }, [leaving, navigate]);
  // From the website's "Give feedback": open it straight away.
  useEffect(() => {
    if (!canGiveFeedback || !new URLSearchParams(window.location.search).has("feedback")) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    openFeedback();
  }, [canGiveFeedback, openFeedback]);
  const newcomer = !profile.role && !profile.organization;
  const [edit, setEdit] = useState<ProfileEdit>(() => pick(profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const problems = profileProblems(edit);
  const dirty = JSON.stringify(edit) !== JSON.stringify(pick(profile));
  const setupKey = `crate.setup.${profile.id}`;
  const [setupDone, setSetupDone] = useState(() => {
    try {
      return window.localStorage.getItem(setupKey) === "1";
    } catch {
      return true;
    }
  });

  const save = async () => {
    if (Object.keys(problems).length) return;
    setBusy(true);
    setError(null);
    try {
      await saveProfile(edit);
      toast.show({ message: "Profile saved." });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your profile.");
    } finally {
      setBusy(false);
    }
  };
  const field = <K extends keyof ProfileEdit>(k: K) => ({
    value: edit[k],
    onChange: (e: { target: { value: string } }) => setEdit((p) => ({ ...p, [k]: e.target.value })),
    error: edit[k] !== profile[k] ? (problems[k] ?? null) : null,
  });

  if (leaving) return null;
  if (newcomer && !setupDone)
    return (
      <Setup
        profile={profile}
        onDone={() => {
          try {
            window.localStorage.setItem(setupKey, "1");
          } catch {
            // Not remembered: the step shows again next time, which is harmless.
          }
          setSetupDone(true);
        }}
      />
    );

  return (
    <AppPage
      title={t("Profile")}
      actions={
        <Button variant="ghost" icon={<LogOut size={14} aria-hidden />} onClick={() => void signOut()}>
          {t("Sign out")}
        </Button>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <ProfileCard profile={profile} editable />

        <div className="grid gap-6">
          <Card title="Picture and banner" icon={<ImagePlus size={15} />}>
            <PictureControls profile={profile} />
            <ProfileBannerControls />
          </Card>

          <Card title="About you" icon={<UserRound size={15} />}>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <TextField label="Name" maxLength={LIMITS.name} required autoComplete="name" {...field("display_name")} />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="What you do" placeholder="Product designer" maxLength={LIMITS.role} autoComplete="organization-title" {...field("role")} />
                <TextField label="Organisation" placeholder="Northwind" maxLength={LIMITS.organization} autoComplete="organization" {...field("organization")} />
              </div>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Bio</span>
                <textarea
                  value={edit.bio}
                  maxLength={LIMITS.bio}
                  rows={3}
                  placeholder="A line or two about you"
                  onChange={(e) => setEdit((p) => ({ ...p, bio: e.target.value }))}
                  className="w-full resize-none rounded-sm border border-line bg-sunken px-2.5 py-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus"
                />
                <span className="text-right text-xs text-ink-3">
                  {edit.bio.length}/{LIMITS.bio}
                </span>
              </label>
              <TextField label="Website" type="url" placeholder="https://" maxLength={LIMITS.website} autoComplete="url" {...field("website")} />
              {error ? (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                {dirty ? (
                  <Button variant="ghost" onClick={() => setEdit(pick(profile))}>
                    Undo changes
                  </Button>
                ) : null}
                <Button type="submit" variant="primary" disabled={busy || !dirty || Object.keys(problems).length > 0}>
                  {busy ? "Saving…" : "Save profile"}
                </Button>
              </div>
            </form>
          </Card>

          <SyncCard />
          <Card title={t("Give feedback")} icon={<MessageSquareHeart size={15} />}>
            {canGiveFeedback ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-2">Star what you like and say what would make Crate better. It&apos;s public, with your name and picture.</p>
                <Button variant="primary" onClick={openFeedback} icon={<MessageSquareHeart size={14} aria-hidden />}>
                  {t("Give feedback")}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-ink-2">Add a picture above to give feedback. Feedback is public, so it&apos;s open to people with a name and a picture.</p>
            )}
          </Card>

          <AiKeys />

          {isAdmin ? (
            <Card title="Moderate feedback" icon={<MessageSquareHeart size={15} />}>
              <p className="mb-3 text-sm text-ink-2">You&apos;re an admin. Hidden feedback leaves the website and the counts; its author still sees it.</p>
              <FeedbackList moderate />
            </Card>
          ) : null}

          <Card title="Account" icon={<KeyRound size={15} />}>
            <dl className="grid gap-1 text-sm">
              <div className="flex gap-2">
                <dt className="text-ink-3">Signed in with Google as</dt>
                <dd className="font-medium">{user?.email}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-ink-3">Member since</dt>
                <dd>{new Date(profile.created_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-ink-3">Your email is only seen by you. Your name, picture, what you do, organisation, bio and website are public.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="ghost" icon={<LogOut size={14} aria-hidden />} onClick={() => void signOut()}>
                {t("Sign out")}
              </Button>
              <Button variant="ghost" className="text-danger" icon={<Trash2 size={14} aria-hidden />} onClick={() => setConfirmDelete(true)}>
                Delete account…
              </Button>
            </div>
          </Card>
        </div>
      </div>
      {confirmDelete ? <DeleteAccount onClose={() => setConfirmDelete(false)} /> : null}
    </AppPage>
  );
}

/** Sign-in and first-time setup sit on a Crate-blue panel, like the website's sign-in page. */
function BluePanel({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full p-3">
      <div data-theme="dark" className="relative grid min-h-[calc(100dvh-120px)] place-items-center overflow-hidden rounded-xl px-4 py-12 text-white [color-scheme:dark]">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,#4D6BFF_0%,#2747D9_45%,#1A2FA0_100%)]" />
        <div aria-hidden className="absolute inset-0 opacity-50 [background-image:linear-gradient(#ffffff14_1px,transparent_1px),linear-gradient(90deg,#ffffff14_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_42%,#000_10%,transparent_75%)]" />
        <div className="relative flex w-full justify-center">{children}</div>
      </div>
    </div>
  );
}

/**
 * The first visit after making an account: one calm step for a name and what you do, then into
 * Crate. Everything else about the profile can wait for the Profile page.
 */
function Setup({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const { saveProfile } = useAccount();
  const { navigate } = useShell();
  const [edit, setEdit] = useState<ProfileEdit>(() => pick(profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems = profileProblems(edit);
  const first = profile.display_name.trim().split(/\s+/)[0];
  const enter = () => {
    onDone();
    navigate("/app/");
  };
  const save = async () => {
    if (Object.keys(problems).length) return;
    setBusy(true);
    setError(null);
    try {
      if (JSON.stringify(edit) !== JSON.stringify(pick(profile))) await saveProfile(edit);
      enter();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your profile.");
      setBusy(false);
    }
  };
  return (
    <BluePanel>
      <form
        className="crate-enter w-full max-w-[400px] text-center"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Avatar name={edit.display_name || profile.display_name} url={profile.avatar_url} size={72} className="mx-auto ring-4 ring-white/25" />
        <h2 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-white">You&apos;re in{first ? `, ${first}` : ""}.</h2>
        <p className="mt-1.5 text-sm text-white/75">Two quick details for your profile. You can change them any time.</p>
        <div className="mt-7 grid gap-3 text-left [&_input]:!border-white/25 [&_input]:!bg-white/10 [&_input]:!text-white [&_input]:placeholder:!text-white/50 [&_label]:!text-white/90">
          <TextField label="Your name" maxLength={LIMITS.name} required autoComplete="name" value={edit.display_name} onChange={(e) => setEdit((p) => ({ ...p, display_name: e.target.value }))} error={problems.display_name ?? null} />
          <TextField label="What you do (optional)" placeholder="Student, designer, founder…" maxLength={LIMITS.role} autoComplete="organization-title" value={edit.role} onChange={(e) => setEdit((p) => ({ ...p, role: e.target.value }))} error={problems.role ?? null} />
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-[#FFD2D4]">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" className="mt-6 h-11 w-full justify-center !bg-white !text-[#0A0A0A] hover:!bg-[#EEF1FF]" disabled={busy || Object.keys(problems).length > 0}>
          {busy ? "Saving…" : "Enter Crate"}
        </Button>
        <button type="button" onClick={enter} className="mt-3 rounded-xs text-sm text-white/65 outline-none hover:text-white focus-visible:shadow-focus">
          Skip for now
        </button>
        <p className="mt-8 text-xs text-white/55">Your name and picture appear beside your feedback and when you edit together. Your email stays private.</p>
      </form>
    </BluePanel>
  );
}

const pick = (p: Profile): ProfileEdit => ({ display_name: p.display_name, role: p.role, organization: p.organization, bio: p.bio, website: p.website });

function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line-subtle bg-raised p-5" aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <span className="text-ink-3">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** How others see you: the card shown beside feedback, with the picture large enough for a GIF to play. */
export function ProfileCard({ profile, editable = false }: { profile: Profile; editable?: boolean }) {
  const banner = useBanner("profile");
  const [picking, setPicking] = useState(false);
  const note = "A gradient or your own picture. Kept on this device.";
  return (
    <section aria-label="How others see you" className="self-start overflow-hidden rounded-lg border border-line-subtle bg-raised lg:sticky lg:top-4">
      {banner ? (
        <BannerStrip banner={banner} onChange={(b) => setBanner("profile", b)} editable={editable} note={note} className="h-28" />
      ) : (
        <div className="group/banner relative h-28 bg-[linear-gradient(120deg,#2747D9,#7088FF_55%,#F5A524)]">
          {editable ? (
            <Button size="xs" icon={<ImagePlus size={12} aria-hidden />} className="absolute bottom-2 right-2 bg-surface/90 opacity-0 transition-opacity group-hover/banner:opacity-100 focus-visible:opacity-100" onClick={() => setPicking(true)}>
              Add banner
            </Button>
          ) : null}
          <BannerPicker open={picking} onClose={() => setPicking(false)} onPick={(b) => setBanner("profile", b)} note={note} />
        </div>
      )}
      <div className="px-5 pb-5">
        <Avatar name={profile.display_name} url={profile.avatar_url} size={96} className="relative -mt-12 ring-4 ring-raised" />
        <h2 className="mt-3 text-lg font-semibold tracking-[-0.01em]">{profile.display_name || "Your name"}</h2>
        {profile.role || profile.organization ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-2">
            <Building2 size={13} aria-hidden className="text-ink-3" />
            {[profile.role, profile.organization].filter(Boolean).join(" at ")}
          </p>
        ) : null}
        {profile.bio ? <p className="mt-3 whitespace-pre-line text-sm text-ink-2">{profile.bio}</p> : null}
        {profile.website ? (
          <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-3 inline-flex items-center gap-1.5 text-sm text-accent underline-offset-2 hover:underline">
            <Globe size={13} aria-hidden />
            {profile.website.replace(/^https:\/\//, "")}
          </a>
        ) : null}
        <p className="mt-4 text-xs text-ink-3">This is how people see you beside your feedback and when you edit together.</p>
      </div>
    </section>
  );
}

function ProfileBannerControls() {
  const banner = useBanner("profile");
  const [picking, setPicking] = useState(false);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-subtle pt-4">
      <span aria-hidden className="h-10 w-24 shrink-0 rounded-md shadow-1" style={{ background: banner ? bannerCss(banner) : "linear-gradient(120deg,#2747D9,#7088FF 55%,#F5A524)" }} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Banner</p>
        <p className="text-xs text-ink-3">Across the top of your profile card. Kept on this device.</p>
      </div>
      <Button size="sm" onClick={() => setPicking(true)}>
        {banner ? "Change banner" : "Add banner"}
      </Button>
      {banner ? (
        <Button size="sm" variant="ghost" onClick={() => setBanner("profile", null)}>
          Remove
        </Button>
      ) : null}
      <BannerPicker open={picking} onClose={() => setPicking(false)} onPick={(b) => setBanner("profile", b)} note="A gradient or your own picture. Kept on this device." />
    </div>
  );
}

function PictureControls({ profile }: { profile: Profile }) {
  const { uploadAvatar, useGooglePicture: applyGooglePicture, removePicture, googlePicture } = useAccount();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change your picture.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar name={profile.display_name} url={profile.avatar_url} size={64} />
      <div className="grid flex-1 gap-2">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" disabled={!!busy} onClick={() => input.current?.click()} icon={<ImagePlus size={14} aria-hidden />}>
            {busy === "upload" ? "Uploading…" : "Upload picture or GIF"}
          </Button>
          {googlePicture && profile.avatar_url !== googlePicture ? (
            <Button size="sm" disabled={!!busy} onClick={() => void run("google", applyGooglePicture)}>
              Use my Google picture
            </Button>
          ) : null}
          {profile.avatar_url ? (
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void run("remove", removePicture)}>
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-ink-3">PNG, JPEG, WebP or an animated GIF, up to 2 MB. Square pictures look best.</p>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a picture"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void run("upload", () => uploadAvatar(file));
        }}
      />
    </div>
  );
}

/** AI keys are kept on each device, never in the account (decision 0072). */
function AiKeys() {
  const { prefs, navigate } = useShell();
  const [hasKey, setHasKey] = useState(false);
  useEffect(() => setHasKey(!!getClaudeKey()), []); // eslint-disable-line react-hooks/set-state-in-effect
  return (
    <Card title="AI keys on this device" icon={<KeyRound size={15} />}>
      <dl className="grid gap-1.5 text-sm">
        <div className="flex flex-wrap gap-2">
          <dt className="text-ink-3">AI in use</dt>
          <dd className="font-medium">{providerLabel(prefs)}</dd>
        </div>
        <div className="flex flex-wrap gap-2">
          <dt className="text-ink-3">Claude API key</dt>
          <dd className="font-medium">{hasKey ? "Added on this device" : "Not added"}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-ink-3">
        With your own key, Ask and Extract run on your paid AI account. Keys stay in this browser and are never saved to your Crate account, so add them on each device you use.
      </p>
      <Button size="sm" className="mt-3" onClick={() => navigate("/app/settings/ai/")}>
        Manage AI keys
      </Button>
    </Card>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { deleteAccount } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Delete your account?"
      description="This can't be undone."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await deleteAccount();
                onClose();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Couldn't delete your account.");
                setBusy(false);
              }
            }}
          >
            {busy ? "Deleting…" : "Delete account"}
          </Button>
        </>
      }
    >
      <p className="text-ink-2">Your profile, pictures, feedback and short links are deleted from Crate&apos;s account service. Files on your devices aren&apos;t touched.</p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

