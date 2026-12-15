import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";

/**
 * The website's frame. The header and footer live here rather than in each page, so moving between
 * pages keeps them in place (no jump, no replayed logo) and only the page content changes. The site
 * is designed light, whatever the app's theme.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="light" className="relative min-h-dvh bg-[#F7F6F2] text-ink">
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}
