import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SiteAnalytics } from "@/components/site-analytics";
import { themeBootScript } from "@/lib/prefs";
import "./globals.css";
import { readAccountConfig } from "@/lib/account/config";

export const metadata: Metadata = {
  title: { default: "Crate — Everything in one workspace", template: "%s · Crate" },
  description:
    "Crate is a local-first workspace for your files on the web and macOS: open, edit, mark up, convert and search spreadsheets, documents, slides and PDFs, and edit together live with end-to-end encryption.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F4EF" },
    { media: "(prefers-color-scheme: dark)", color: "#141311" },
  ],
};

/**
 * The static export can't send headers, so the policy rides in a meta tag (frame-ancestors can't).
 * Nothing may load from another site, and the only connections allowed elsewhere are to the AI the
 * person chose (Anthropic's API or Ollama on this computer). Inline scripts are allowed because Next.js inlines its boot data; the Mac app's header
 * policy (tauri.conf.json) additionally pins them by hash. Not in development, where hot reload needs eval.
 */
/** The optional account service (decision 0072), when this build has one. */
const ACCOUNTS = readAccountConfig()?.url ?? "";

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  // Profile pictures: from the account service's bucket, or Google's own profile pictures.
  `img-src 'self' data: blob:${ACCOUNTS ? ` ${ACCOUNTS} https://lh3.googleusercontent.com` : ""}`,
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // The only other places Crate may talk to: the person's own AI (decision 0065), Anthropic's API with
  // their own key or Ollama on their own computer; and a live-editing relay the person chooses
  // (decision 0069), which only ever receives end-to-end encrypted data. wss: has to be open because
  // the relay's address is theirs to pick; plain ws: only to this computer.
  // The account service, when there is one, for sign-in, profiles and feedback.
  `connect-src 'self' blob: data: ipc: http://ipc.localhost https://api.anthropic.com https://api.github.com http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* wss:${ACCOUNTS ? ` ${ACCOUNTS}` : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'self' blob: data:",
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
      </head>
      <body>
        {children}
        <SiteAnalytics />
      </body>
    </html>
  );
}
