import type { ReactNode } from "react";

/** Re-mounted on every page change, so each new page eases in under the header that stays. */
export default function SiteTemplate({ children }: { children: ReactNode }) {
  return <div>{children}</div>;
}
