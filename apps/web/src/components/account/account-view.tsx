"use client";

import { GoogleMark } from "./google-mark";
import { StarRepo } from "./star-repo";
import { Button, Dialog, EmptyState, TextField, useToast } from "@crate/ui";
import { Building2, Globe, ImagePlus, KeyRound, Laptop, LogOut, MessageSquareHeart, Trash2, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { getClaudeKey, providerLabel } from "@/lib/ai/ai";
import { useT } from "@/lib/i18n";
import { LIMITS, profileProblems, type Profile, type ProfileEdit } from "@/lib/account/profile";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";
import { FeedbackList } from "./feedback-list";

/** Sign in or create an account with Google, then a profile people see beside your feedback and cursor. */
export function AccountView() {
  const t = useT();
  const { status, offReason, profile } = useAccount();

  if (status === "off")
    return (
      <AppPage title={t("Account")}>
        {offReason === "desktop" ? (
          <EmptyState icon={<Laptop size={18} />} title="Sign in on the website for now">
            The Mac app can&apos;t finish Google&apos;s sign-in yet. Everything else here works without an account; your profile and feedback are on Crate&apos;s website.
          </EmptyState>
        ) : (
          <EmptyState icon={<UserRound size={18} />} title="Accounts aren't set up on this copy of Crate">
            Crate works fully without an account. Accounts need an account service, which whoever runs this copy can add (see docs/setup/accounts.md in Crate&apos;s source).
          </EmptyState>
        )}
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
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(); // leaves for Google, then returns here
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start signing in.");
      setBusy(false);
    }
  };
  return (
    <AppPage title={t("Account")}>
      <div className="mx-auto mt-4 max-w-[460px] rounded-lg border border-line-subtle bg-raised p-6 shadow-1">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{t("Sign in or create an account")}</h2>
        <p className="mt-1 text-sm text-ink-2">One button for both: the first time you continue with Google, Crate makes your account and asks a couple of questions for your profile.</p>
        <Button variant="primary" size="lg" className="mt-5 w-full" disabled={busy} onClick={() => void go()} icon={<GoogleMark />}>
          {busy ? "Opening Google…" : t("Continue with Google")}
        </Button>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <ul className="mt-6 grid gap-2 text-sm text-ink-2">
          <Li>A profile with your picture (GIFs too), what you do and your organisation, shown beside your cursor when you edit live and beside your feedback.</Li>
          <Li>Give feedback: stars for the features you like and an optional comment, in about ten seconds.</Li>
          <Li>Your files still stay on your device. Signing in doesn&apos;t upload them, and AI keys stay on each device too.</Li>
        </ul>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-md bg-sunken px-3 py-3">
          <span className="text-sm text-ink-2">Like Crate? Star it on GitHub.</span>
          <StarRepo compact />
        </div>
        <p className="mt-5 text-xs text-ink-3">Google shares your name, email address and picture with Crate&apos;s account service. Your email is never shown to others.{" "}
          <a href="/privacy/" className="underline underline-offset-2 hover:text-ink">
            Privacy policy
          </a>
        </p>
      </div>
    </AppPage>
  );
}

const Li = ({ children }: { children: ReactNode }) => (
  <li className="flex gap-2">
    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
    <span>{children}</span>
  </li>
);

function ProfilePage({ profile }: { profile: Profile }) {
  const t = useT();
  const toast = useToast();
  const { user, isAdmin, canGiveFeedback, openFeedback, signOut, saveProfile } = useAccount();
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

  return (
    <AppPage
      title={newcomer ? t("Finish your profile") : t("Profile")}
      description={newcomer ? "Welcome to Crate. Add what you do and a picture; people see them beside your feedback and your cursor when you edit together." : undefined}
      actions={
        <Button variant="ghost" icon={<LogOut size={14} aria-hidden />} onClick={() => void signOut()}>
          {t("Sign out")}
        </Button>
      }
    >
      {newcomer ? (
        <div className="crate-enter mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-subtle bg-raised px-4 py-3 shadow-1">
          <div>
            <p className="text-sm font-semibold text-ink">You&apos;re in. One last thing?</p>
            <p className="text-sm text-ink-2">Crate is free and open source. A star on GitHub helps more people find it.</p>
          </div>
          <StarRepo />
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <ProfileCard profile={profile} />

        <div className="grid gap-6">
          <Card title="Picture" icon={<ImagePlus size={15} />}>
            <PictureControls profile={profile} />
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
export function ProfileCard({ profile }: { profile: Profile }) {
  return (
    <section aria-label="How others see you" className="self-start overflow-hidden rounded-lg border border-line-subtle bg-raised lg:sticky lg:top-4">
      <div aria-hidden className="h-20 bg-[linear-gradient(120deg,#2747D9,#7088FF_55%,#F5A524)]" />
      <div className="px-5 pb-5">
        <Avatar name={profile.display_name} url={profile.avatar_url} size={96} className="-mt-12 ring-4 ring-raised" />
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

