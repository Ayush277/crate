import type { MetadataRoute } from "next";
import { SITE_URL, TOOLS } from "@/lib/seo";

export const dynamic = "force-static";

const PAGES: { path: string; priority: number; freq: "weekly" | "monthly" }[] = [
  { path: "/", priority: 1, freq: "weekly" },
  { path: "/tools/", priority: 0.9, freq: "weekly" },
  { path: "/download/", priority: 0.9, freq: "weekly" },
  { path: "/extension/", priority: 0.7, freq: "monthly" },
  { path: "/features/", priority: 0.8, freq: "weekly" },
  { path: "/welcome/", priority: 0.8, freq: "monthly" },
  { path: "/guide/", priority: 0.7, freq: "monthly" },
  { path: "/why/", priority: 0.6, freq: "monthly" },
  { path: "/pricing/", priority: 0.6, freq: "monthly" },
  { path: "/formats/", priority: 0.5, freq: "monthly" },
  { path: "/shortcuts/", priority: 0.4, freq: "monthly" },
  { path: "/open-source/", priority: 0.4, freq: "monthly" },
  { path: "/privacy/", priority: 0.3, freq: "monthly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    ...PAGES.map((p) => ({ url: `${SITE_URL}${p.path}`, lastModified: now, changeFrequency: p.freq, priority: p.priority })),
    ...TOOLS.map((t) => ({ url: `${SITE_URL}/tools/${t.slug}/`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.85 })),
  ];
}
