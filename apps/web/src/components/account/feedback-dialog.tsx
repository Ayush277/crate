"use client";

import { Button, cx, Dialog, useToast } from "@crate/ui";
import { Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/account/client";
import * as api from "@/lib/account/api";
import { COMMENT_MAX, FEATURES, feedbackProblem, type FeatureId } from "@/lib/account/feedback";
import { useAccount } from "./account-context";
import { Avatar } from "./avatar";

const STAR_WORDS = ["", "Poor", "Could be better", "Good", "Great", "Love it"];

/**
 * Quick feedback: a tap for the stars, taps for the features you like, and an optional comment.
 * Only people signed in with a name and a picture are offered it (the database checks the same).
 */
export default function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const { user, profile, canGiveFeedback } = useAccount();
  const toast = useToast();
  const [stars, setStars] = useState(0);
  const [features, setFeatures] = useState<FeatureId[]>([]);
  const [comment, setComment] = useState("");
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editing what you sent before starts from it.
  useEffect(() => {
    const sb = supabase();
    if (!sb || !user || !canGiveFeedback) return;
    let live = true;
    api
      .myFeedback(sb, user.id)
      .then((f) => {
        if (!live || !f) return;
        setExisting(true);
        setStars(f.stars);
        setFeatures(f.features);
        setComment(f.comment);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [user, canGiveFeedback]);

  const send = async () => {
    const sb = supabase();
    const draft = { stars, features, comment };
    const problem = feedbackProblem(draft);
    if (problem) return setError(problem);
    if (!sb || !user) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveFeedback(sb, user.id, draft);
      toast.show({ message: existing ? "Feedback updated. Thank you!" : "Thanks! Your feedback is now on Crate's website." });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send your feedback.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const sb = supabase();
    if (!sb || !user) return;
    setBusy(true);
    try {
      const mine = await api.myFeedback(sb, user.id);
      if (mine) await api.deleteFeedback(sb, mine.id);
      toast.show({ message: "Your feedback was deleted." });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete your feedback.");
      setBusy(false);
    }
  };

  if (!canGiveFeedback) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()} title="Give feedback" footer={<Button onClick={onClose}>Close</Button>}>
        <p className="text-ink-2">
          Feedback is shown on Crate&apos;s website with your name and picture, so it&apos;s open to people signed in with a profile picture.{" "}
          <Link href="/app/account/" onClick={onClose} className="text-accent underline underline-offset-2">
            Add a picture to your profile
          </Link>
          .
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={existing ? "Your feedback" : "Give feedback"}
      description="About ten seconds. Shown on Crate's website with your name and picture."
      width={480}
      footer={
        <>
          {existing ? (
            <Button variant="ghost" className="mr-auto text-danger" disabled={busy} onClick={() => void remove()}>
              Delete my feedback
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || stars === 0} onClick={() => void send()}>
            {busy ? "Sending…" : existing ? "Update" : "Send"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <Avatar name={profile?.display_name ?? ""} url={profile?.avatar_url} size={22} />
          <span>
            As <span className="font-medium text-ink-2">{profile?.display_name}</span>
            {profile?.role ? `, ${profile.role}` : ""}
            {profile?.organization ? ` at ${profile.organization}` : ""}
          </span>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">How do you like Crate?</legend>
          <div
            role="radiogroup"
            aria-label="Stars"
            className="flex items-center gap-1"
            onKeyDown={(e) => {
              const n = Number(e.key);
              if (n >= 1 && n <= 5) {
                setStars(n);
                e.preventDefault();
              }
            }}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={`${n} star${n > 1 ? "s" : ""}: ${STAR_WORDS[n]}`}
                tabIndex={stars === n || (stars === 0 && n === 1) ? 0 : -1}
                autoFocus={n === 1 && stars === 0}
                onClick={() => setStars(n)}
                className="rounded-sm p-0.5 outline-none focus-visible:shadow-focus"
              >
                <Star size={28} aria-hidden className={cx("transition-colors", n <= stars ? "fill-[#F5A524] text-[#F5A524]" : "text-ink-3")} />
              </button>
            ))}
            <span className="ml-2 text-sm text-ink-2" aria-live="polite">
              {STAR_WORDS[stars]}
            </span>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">
            What do you like? <span className="font-normal text-ink-3">Tap any</span>
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {FEATURES.map((f) => {
              const on = features.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFeatures((cur) => (on ? cur.filter((x) => x !== f.id) : [...cur, f.id]))}
                  className={cx(
                    "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs outline-none transition-colors focus-visible:shadow-focus",
                    on ? "border-accent bg-accent/10 text-accent" : "border-line text-ink-2 hover:border-line-strong",
                  )}
                >
                  <Star size={11} aria-hidden className={on ? "fill-current" : ""} />
                  {f.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">
            Anything else? <span className="font-normal text-ink-3">Optional</span>
          </span>
          <textarea
            value={comment}
            maxLength={COMMENT_MAX}
            rows={3}
            spellCheck
            placeholder="What would make Crate better for you?"
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && stars > 0) void send();
            }}
            className="w-full resize-none rounded-sm border border-line bg-sunken px-2.5 py-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus"
          />
          <span className="text-right text-xs text-ink-3">
            {comment.length}/{COMMENT_MAX}
          </span>
        </label>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
