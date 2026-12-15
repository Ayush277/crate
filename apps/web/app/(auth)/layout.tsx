import type { ReactNode } from "react";

/** Sign-in lives outside the website's header and footer: one calm screen, in Crate blue. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className="relative min-h-dvh overflow-hidden bg-[#2747D9] text-white [color-scheme:dark]">
      {children}
    </div>
  );
}
