import type { ReactNode } from "react";
import "@fontsource/caveat/latin-600.css";
import "../site.css";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";

/**
 * The website's frame. The header and footer live here rather than in each page, so moving between
 * pages keeps them in place (no jump, no replayed logo) and only the page content changes. The site
 * is black with Crate's blue behind it (site.css), whatever the app's theme.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className="site-desk relative min-h-dvh text-ink">
      <div aria-hidden className="site-rails" />
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}
