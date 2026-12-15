import type { ReactNode } from "react";

/** Sign-in lives outside the website's header and footer: one calm screen, in the site's dark look. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className="relative min-h-dvh bg-[#0C0D10] text-white [color-scheme:dark]">
      {children}
    </div>
  );
}
