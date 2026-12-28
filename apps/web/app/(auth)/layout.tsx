import type { ReactNode } from "react";
import "../site.css";

/** Signing in lives outside the website's header and footer: one card on a blue sky (site.css), whatever the app's theme. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className="site-desk auth-sky min-h-dvh overflow-x-clip text-white">
      {children}
    </div>
  );
}
