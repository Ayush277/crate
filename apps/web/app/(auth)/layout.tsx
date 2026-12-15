import type { ReactNode } from "react";

/** Sign-in lives outside the website's header and footer: one calm screen, in the site's light look. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="light" className="relative min-h-dvh bg-[#F7F6F2] text-[#0A0A0A]">
      {children}
    </div>
  );
}
