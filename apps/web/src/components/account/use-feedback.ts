"use client";

import { useCallback, useEffect, useState } from "react";
import { loadSupabase } from "@/lib/account/load";
import * as api from "@/lib/account/api";
import type { FeedbackRow, FeedbackSummary } from "@/lib/account/feedback";

/** Public feedback and its numbers, read straight from the account service. */
export function useFeedback(opts: { includeHidden?: boolean; limit?: number } = {}) {
  const { includeHidden = false, limit = 60 } = opts;
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [summary, setSummary] = useState<FeedbackSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const sb = await loadSupabase();
      if (!sb) return;
      const [r, s] = await Promise.all([api.listFeedback(sb, { includeHidden, limit }), api.feedbackSummary(sb)]);
      setRows(r);
      setSummary(s);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load feedback.");
    }
  }, [includeHidden, limit]);
  useEffect(() => {
    void load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [load]);
  return { rows, summary, error, reload: load };
}
