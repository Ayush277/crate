import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SiteAnalytics } from "@/components/site-analytics";
import { themeBootScript } from "@/lib/prefs";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Crate — Everything in one workspace", template: "%s · Crate" },
  description:
    "Crate is a local-first workspace for your files on the web and macOS. In development: see the format plan for what each release supports.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F4EF" },
    { media: "(prefers-color-scheme: dark)", color: "#141311" },
  ],
};

/**
 * The static export can't send headers, so the policy rides in a meta tag (frame-ancestors can't).
 * Nothing may load from or connect to another site: even an injected script couldn't send files
 * anywhere. Inline scripts are allowed because Next.js inlines its boot data; the Mac app's header
 * policy (tauri.conf.json) additionally pins them by hash. Not in development, where hot reload needs eval.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data: ipc: http://ipc.localhost",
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
