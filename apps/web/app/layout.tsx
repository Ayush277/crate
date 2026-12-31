import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SiteAnalytics } from "@/components/site-analytics";
import { themeBootScript } from "@/lib/prefs";
import { directBootScript } from "@/lib/boot";
import "./globals.css";
import { readAccountConfig } from "@/lib/account/config";
import { defaultRelay, relayOrigin } from "@/lib/live/default-relay";
import { driveSyncSetUp } from "@/lib/sync/client-id";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/seo";

/** Proves to Google Search Console that this site is ours. It is public by design, and must stay for the site to stay verified. */
const GOOGLE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || "MqFBMlJyfpY5cpE4VH1Z9wqDCrxVQg1HPsdW7NWsyio";
const BING_VERIFICATION = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: "%s · Crate" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["open excel online", "xlsx viewer", "edit word document online", "docx viewer", "pdf editor online free", "pptx viewer", "csv viewer", "markdown editor", "json viewer", "online notepad", "daily planner", "file workspace", "all files in one app"],
  openGraph: { type: "website", siteName: SITE_NAME, title: SITE_TITLE, description: SITE_DESCRIPTION, url: "/", locale: "en_US" },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  verification: {
    ...(GOOGLE_VERIFICATION ? { google: GOOGLE_VERIFICATION } : {}),
    ...(BING_VERIFICATION ? { other: { "msvalidate.01": BING_VERIFICATION } } : {}),
  },
  category: "productivity",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F1F2F4" },
    { media: "(prefers-color-scheme: dark)", color: "#0D0E10" },
  ],
};

/**
 * The static export can't send headers, so the policy rides in a meta tag. Who may put
 * Crate in a frame (only Crate) can't be said there: vercel.json sends that, with a few other headers.
 * Nothing may load from another site, and the only connections allowed elsewhere are to the AI the
 * person chose (Anthropic's API or Ollama on this computer). Inline scripts are allowed because Next.js inlines its boot data; the Mac app's header
 * policy (tauri.conf.json) additionally pins them by hash. Not in development, where hot reload needs eval.
 */
/** The optional account service (decision 0072), when this build has one. */
const ACCOUNTS = readAccountConfig()?.url ?? "";

const GOOGLE_DRIVE = driveSyncSetUp;
const RELAY = relayOrigin(defaultRelay);
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  // Profile pictures: from the account service's bucket, or Google's own profile pictures. And the
  // pictures of YouTube videos and podcasts the person saved.
  `img-src 'self' data: blob: https://i.ytimg.com https://*.mzstatic.com${ACCOUNTS ? ` ${ACCOUNTS} https://lh3.googleusercontent.com` : ""}`,
  "font-src 'self' data:",
  // https: because a podcast's sound is on whatever server its maker uses. It's only played, never read.
  "media-src 'self' blob: https:",
  // The only other places Crate may talk to: the AI the person connected (lib/ai/providers.ts), with
  // their own key, or Ollama on their own computer; YouTube, for the name of a video they save; Apple's
  // podcast search, Zotero and Readwise when they bring things in from there; Jina Reader, when they ask for the words
  // of a page they saved; Hugging Face, for the voice typing model when they ask for it on this device; and a live-editing relay the person chooses
  // (decision 0069), which only ever receives end-to-end encrypted data. wss: has to be open because
  // the relay's address is theirs to pick; plain ws: only to this computer. Crate's own relay is also
  // reached over https:, because it sleeps when nobody needs it and a plain request is what wakes it.
  // The account service, when there is one, for sign-in, profiles and feedback.
  // Google Drive, for sync, only when someone turns it on (and only the "Crate" folder there).
  `connect-src 'self' blob: data: ipc: http://ipc.localhost https://api.anthropic.com https://openrouter.ai https://generativelanguage.googleapis.com https://api.openai.com https://www.youtube.com https://itunes.apple.com https://api.zotero.org https://readwise.io https://r.jina.ai https://api.github.com https://huggingface.co https://*.hf.co http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* wss:${RELAY ? ` ${RELAY}` : ""}${ACCOUNTS ? ` ${ACCOUNTS}` : ""}${GOOGLE_DRIVE ? " https://www.googleapis.com" : ""}`,
  "worker-src 'self' blob:",
  // Google's sign-in, in a hidden frame, to renew Drive access for sync without a pop-up. And YouTube's
  // own player, for videos the person saved.
  `frame-src 'self' blob: data: https://www.youtube-nocookie.com${GOOGLE_DRIVE ? " https://accounts.google.com" : ""}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {process.env.NODE_ENV === "production" ? <meta httpEquiv="Content-Security-Policy" content={CSP} /> : null}
        {/* Sets data-theme and data-density before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        {/* Signed in on this device before: skip the website and open Crate behind a splash. */}
        <script dangerouslySetInnerHTML={{ __html: directBootScript }} />
      </head>
      <body>
        {children}
        <SiteAnalytics />
      </body>
    </html>
  );
}
