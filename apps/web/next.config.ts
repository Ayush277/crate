import type { NextConfig } from "next";

/**
 * Static export: the same `out/` folder is served on the web and loaded by the Tauri shell (Phase 6).
 * Consequences: no API routes, no server actions, no image optimiser, no dynamic routes without
 * generateStaticParams.
 */
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  reactStrictMode: true,
  images: { unoptimized: true },
  transpilePackages: ["@crate/ui", "@crate/design-system", "@crate/file-core"],
  poweredByHeader: false,
  // Vercel turns this on by itself. On everywhere, so the offline copy, packed before Vercel's own build
  // (scripts/vercel-build.mjs), names its code as the site does.
  supportsImmutableAssets: true,
  generateBuildId: () => process.env.CRATE_BUILD_ID ?? null,
  // Development only: the same Crate at a second address is a second person's copy, for trying teams.
  allowedDevOrigins: ["127.0.0.1"],
};

export default config;
