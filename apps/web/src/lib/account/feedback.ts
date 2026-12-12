import { z } from "zod";

/** Features people can star in feedback. The database accepts exactly these ids. */
export const FEATURES = [
  { id: "live", label: "Live editing" },
  { id: "pdf", label: "PDF tools" },
  { id: "sheets", label: "Spreadsheets" },
  { id: "docs", label: "Documents" },
  { id: "search", label: "Search inside files" },
  { id: "ask", label: "Ask your files" },
  { id: "convert", label: "Convert" },
  { id: "languages", label: "Languages" },
] as const;
export type FeatureId = (typeof FEATURES)[number]["id"];
const FEATURE_IDS = FEATURES.map((f) => f.id) as [FeatureId, ...FeatureId[]];
export const COMMENT_MAX = 500;

export const FeedbackAuthor = z.object({
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  role: z.string(),
  organization: z.string(),
});

export const FeedbackRow = z.object({
  id: z.number(),
  user_id: z.string(),
  stars: z.number().int().min(1).max(5),
  features: z.array(z.enum(FEATURE_IDS)).catch([]),
  comment: z.string(),
  hidden: z.boolean(),
  created_at: z.string(),
  author: FeedbackAuthor.nullable().catch(null),
});
export type FeedbackRow = z.infer<typeof FeedbackRow>;

export const FeedbackSummary = z.object({
  count: z.number(),
  average: z.coerce.number(),
  features: z.record(z.string(), z.number()).catch({}),
});
export type FeedbackSummary = z.infer<typeof FeedbackSummary>;

export interface FeedbackDraft {
  stars: number;
  features: FeatureId[];
  comment: string;
}

export function feedbackProblem(d: FeedbackDraft): string | null {
  if (!Number.isInteger(d.stars) || d.stars < 1 || d.stars > 5) return "Choose from 1 to 5 stars.";
  if (d.comment.length > COMMENT_MAX) return `Comments can be up to ${COMMENT_MAX} characters.`;
  if (d.features.some((f) => !FEATURE_IDS.includes(f))) return "Unknown feature.";
  return null;
}

/** The columns the app reads, with the author's public profile. */
export const FEEDBACK_SELECT = "id, user_id, stars, features, comment, hidden, created_at, author:profiles(display_name, avatar_url, role, organization)";

export const featureLabel = (id: string) => FEATURES.find((f) => f.id === id)?.label ?? id;
