"use client";

import { Button, cx, useToast } from "@crate/ui";
import { Star } from "lucide-react";
import { useState } from "react";
import { loadSupabase } from "@/lib/account/load";
import * as api from "@/lib/account/api";
import { featureLabel, type FeedbackRow } from "@/lib/account/feedback";
import { Avatar } from "./avatar";
import { useFeedback } from "./use-feedback";

export function Stars({ n, size = 13, className }: { n: number; size?: number; className?: string }) {
  return (
    <span role="img" aria-label={`${n} out of 5 stars`} className={cx("inline-flex gap-0.5", className)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} aria-hidden className={i <= n ? "fill-[#F5A524] text-[#F5A524]" : "text-current opacity-25"} />
      ))}
    </span>
  );
}

/** Feedback in the app, with Hide, Show and Delete for admins. */
export function FeedbackList({ moderate = false }: { moderate?: boolean }) {
  const { rows, error, reload } = useFeedback({ includeHidden: moderate, limit: 200 });
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const act = async (row: FeedbackRow, what: "hide" | "show" | "delete") => {
    const sb = await loadSupabase();
    if (!sb) return;
    setBusy(row.id);
    try {
      if (what === "delete") await api.deleteFeedback(sb, row.id);
      else await api.setFeedbackHidden(sb, row.id, what === "hide");
      await reload();
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "That didn't work.", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };
  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!rows) return <p className="text-sm text-ink-3">Loading feedback…</p>;
  if (!rows.length) return <p className="text-sm text-ink-3">No feedback yet.</p>;
  return (
    <ul className="grid gap-2">
      {rows.map((r) => (
        <li key={r.id} className={cx("rounded-md border border-line-subtle p-3", r.hidden && "opacity-60")}>
          <div className="flex items-start gap-3">
            <Avatar name={r.author?.display_name ?? "?"} url={r.author?.avatar_url} size={32} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="font-medium">{r.author?.display_name || "Someone"}</span>
                <Stars n={r.stars} />
                {r.hidden ? <span className="rounded-xs bg-sunken px-1.5 text-2xs text-ink-2">Hidden</span> : null}
              </p>
              {r.author?.role || r.author?.organization ? <p className="text-xs text-ink-3">{[r.author.role, r.author.organization].filter(Boolean).join(" at ")}</p> : null}
              {r.comment ? <p className="mt-1.5 whitespace-pre-line break-words text-sm text-ink-2">{r.comment}</p> : null}
              {r.features.length ? <p className="mt-1.5 text-xs text-ink-3">Likes: {r.features.map(featureLabel).join(", ")}</p> : null}
            </div>
            {moderate ? (
              <div className="flex shrink-0 gap-1">
                <Button size="xs" variant="ghost" disabled={busy === r.id} onClick={() => void act(r, r.hidden ? "show" : "hide")}>
                  {r.hidden ? "Show" : "Hide"}
                </Button>
                <Button size="xs" variant="ghost" className="text-danger" disabled={busy === r.id} onClick={() => void act(r, "delete")}>
                  Delete
                </Button>
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
