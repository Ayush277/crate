"use client";

import { LinkButton } from "@/components/link-button";
import { GoogleMark } from "./google-mark";
import { SyncCard } from "@/components/sync/sync-card";
import { Button, Dialog, EmptyState, IconChip, TextField, useToast } from "@crate/ui";
import { formatBytes } from "@crate/file-core";
import { Building2, Code2, Files, Globe, HardDrive, ImagePlus, KeyRound, LogOut, MessageSquareHeart, ShieldCheck, Star, Trash2, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { fileActive, folderMap } from "@/lib/library/ops";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { providerLabel } from "@/lib/ai/ai";
import { useKeyed } from "@/lib/ai/keys";
import { PROVIDERS, type ProviderId } from "@/lib/ai/providers";
import { useT } from "@/lib/i18n";
import { dropDraft, readDraft } from "@/lib/account/sign-up-draft";
import { LIMITS, profileProblems, type Profile, type ProfileEdit } from "@/lib/account/profile";
import { useOnDesktop } from "@/lib/desktop/native";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";
import { CrateWall } from "./crate-wall";
import { MyAvatar } from "./my-avatar";
import { AdminAccess } from "./admin-access";
import { FeedbackList } from "./feedback-list";
import { CrateScene } from "@/components/crate-scene";
import { BannerPicker, BannerStrip } from "@/components/banner/banner-strip";
import { bannerCss, setBanner, useBanner } from "@/lib/banners";

/** Sign in or create an account with Google, then a profile people see beside your feedback and cursor. */
export function AccountView() {
  const t = useT();
  const { status, profile } = useAccount();

  if (status === "off")
    return (
      <AppPage title={t("Account")}>
        <EmptyState icon={<UserRound size={18} />} title="Accounts aren't set up on this copy of Crate" actions={<LinkButton href="/app/">Go to Home</LinkButton>}>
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
      <div className="w-full max-w-[380px] text-center">
        <CrateScene size={108} onBlue />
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
    if (!leaving) return;
    dropDraft(); // This account already has a profile: nothing typed on the way in replaces it.
    navigate("/app/");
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
      <div className="grid gap-5">
        <ProfileHero profile={profile} />
        {isAdmin ? <CrateWall /> : null}
        <SyncCard />

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="grid gap-5">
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
                  className="w-full resize-none rounded-sm border border-line bg-surface px-2.5 py-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus"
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
          <div className="grid gap-5">
          <Card title="Picture and banner" icon={<ImagePlus size={15} />}>
            <PictureControls profile={profile} />
            <ProfileBannerControls />
          </Card>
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
          </div>
        </div>
          {isAdmin ? (
            <>
              <Card title="Admin" icon={<ShieldCheck size={15} />}>
                <AdminAccess />
              </Card>
              <Card title="Moderate feedback" icon={<MessageSquareHeart size={15} />}>
                <p className="mb-3 text-sm text-ink-2">Hidden feedback leaves the website and the counts; its author still sees it.</p>
                <FeedbackList moderate />
              </Card>
            </>
          ) : null}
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
        <div aria-hidden className="crate-dusk absolute inset-0" />
        <div className="relative flex w-full justify-center">{children}</div>
      </div>
    </div>
  );
}

/**
 * The first visit after making an account: one calm step for a name and what you do, then into
 * Crate. Everything else about the profile can wait for the Profile page. What was typed on the sign-up
 * page is filled in already, and with both there it's saved without asking again.
 */
function Setup({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const { saveProfile } = useAccount();
  const { navigate } = useShell();
  const [typed] = useState(readDraft);
  const [edit, setEdit] = useState<ProfileEdit>(() => ({ ...pick(profile), ...(typed?.display_name ? { display_name: typed.display_name } : null), ...(typed?.role ? { role: typed.role } : null) }));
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
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    dropDraft();
    if (typed?.display_name && typed.role) void save(); // eslint-disable-line react-hooks/set-state-in-effect
  });
  return (
    <BluePanel>
      <form
        className="w-full max-w-[400px] text-center"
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
    <section className="rounded-xl bg-surface p-5 shadow-1" aria-label={title}>
      <h2 className="mb-4 flex items-center gap-2.5 text-md font-semibold tracking-[-0.01em]">
        <IconChip tone="accent" size="md">
          {icon}
        </IconChip>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The top of the profile: banner, picture, who you are as others see it, and what's in your library. */
function ProfileHero({ profile }: { profile: Profile }) {
  const banner = useBanner("profile");
  const [picking, setPicking] = useState(false);
  const { snapshot } = useLibrary();
  const { isAdmin } = useAccount();
  const stats = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    const live = snapshot.files.filter((f) => fileActive(fm, f));
    return { files: live.length, bytes: live.reduce((n, f) => n + f.size, 0), starred: live.filter((f) => f.starred).length };
  }, [snapshot]);
  const note = "A plain colour or your own picture. Kept on this device.";
  return (
    <section aria-label="How others see you" className="crate-arrive relative isolate overflow-hidden rounded-xl bg-surface shadow-1">
      {banner ? (
        <BannerStrip banner={banner} onChange={(b) => setBanner("profile", b)} editable note={note} className="h-36 md:h-44" />
      ) : (
        <div data-ui="plain-banner" className="relative h-36 overflow-hidden bg-accent md:h-44">
          <Button size="sm" icon={<ImagePlus size={13} aria-hidden />} className="absolute bottom-3 right-3" onClick={() => setPicking(true)}>
            Add banner
          </Button>
          <BannerPicker open={picking} onClose={() => setPicking(false)} onPick={(b) => setBanner("profile", b)} note={note} />
        </div>
      )}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-4 px-5 pb-6 md:px-7">
        <div className="relative -mt-14 shrink-0">
          <MyAvatar size={108} className="shadow-2 ring-4 ring-raised" />
        </div>
        <div className="min-w-0 flex-1 basis-56 pt-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <h2 className="truncate text-2xl font-semibold tracking-[-0.025em] text-ink">{profile.display_name || "Your name"}</h2>
            {isAdmin ? (
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent/12 px-2.5 py-1 text-xs font-medium text-accent">
                <ShieldCheck size={13} aria-hidden />
                Admin
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
            {profile.role || profile.organization ? (
              <span className="flex items-center gap-1.5">
                <Building2 size={14} aria-hidden className="crate-duo text-ink-3" />
                {[profile.role, profile.organization].filter(Boolean).join(" at ")}
              </span>
            ) : null}
            {profile.website ? (
              <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow ugc" className="flex items-center gap-1.5 text-accent underline-offset-2 hover:underline">
                <Globe size={14} aria-hidden />
                {profile.website.replace(/^https:\/\//, "")}
              </a>
            ) : null}
            <span className="text-ink-3">This is how people see you.</span>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-xs max-sm:w-full">
          {[
            { n: String(stats.files), l: stats.files === 1 ? "file" : "files", Icon: Files },
            { n: formatBytes(stats.bytes), l: "on this device", Icon: HardDrive },
            { n: String(stats.starred), l: "starred", Icon: Star },
          ].map(({ n, l, Icon }) => (
            <div key={l} className="flex items-center gap-2.5 rounded-lg bg-surface py-2 pl-2 pr-3.5 shadow-0 max-sm:flex-col max-sm:items-start max-sm:gap-2 max-sm:p-2.5">
              <IconChip tone="accent" size="md">
                <Icon size={15} />
              </IconChip>
              <div>
                <dd className="text-sm font-semibold tabular-nums text-ink">{n}</dd>
                <dt className="text-ink-2">{l}</dt>
              </div>
            </div>
          ))}
        </dl>
        {profile.bio ? <p className="basis-full whitespace-pre-line text-sm text-ink-2">{profile.bio}</p> : null}
      </div>
    </section>
  );
}

function ProfileBannerControls() {
  const banner = useBanner("profile");
  const [picking, setPicking] = useState(false);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-subtle pt-4">
      <span aria-hidden className="h-10 w-24 shrink-0 rounded-md shadow-1" style={{ background: banner ? bannerCss(banner) : "var(--accent)" }} />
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
      <BannerPicker open={picking} onClose={() => setPicking(false)} onPick={(b) => setBanner("profile", b)} note="A plain colour or your own picture. Kept on this device." />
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
      <MyAvatar size={64} />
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
  const keyed = useKeyed().split(",").filter(Boolean);
  return (
    <Card title="AI keys on this device" icon={<KeyRound size={15} />}>
      <dl className="grid gap-1.5 text-sm">
        <div className="flex flex-wrap gap-2">
          <dt className="text-ink-3">AI in use</dt>
          <dd className="font-medium">{providerLabel(prefs)}</dd>
        </div>
        <div className="flex flex-wrap gap-2">
          <dt className="text-ink-3">Connected on this device</dt>
          <dd className="font-medium">{keyed.length ? keyed.map((id) => PROVIDERS[id as ProviderId].name).join(", ") : "None yet"}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-ink-3">
        Keys stay in this browser and are never saved to your Crate account, so connect your AI on each device you use.
      </p>
      <Button size="sm" className="mt-3" onClick={() => navigate("/app/settings/ai/")}>
        Choose your AI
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
      <p className="text-ink-2">Your profile, pictures, feedback and share links are deleted from Crate&apos;s account service. Files on your devices aren&apos;t touched.</p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

