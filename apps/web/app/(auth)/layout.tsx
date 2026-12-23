import type { ReactNode } from "react";
import { Floats, Grid, type Float } from "@/components/marketing/floats";

const FLOATS: Float[] = [
  { ext: "xlsx", family: "sheet", size: 96, at: "left-[10%] top-[16%] max-md:hidden", turn: -14 },
  { ext: "pdf", family: "pdf", size: 80, at: "left-[16%] bottom-[18%] max-md:hidden", turn: 10 },
  { ext: "docx", family: "doc", size: 92, at: "right-[11%] top-[20%] max-md:hidden", turn: 12 },
  { ext: "pptx", family: "slide", size: 76, at: "right-[17%] bottom-[15%] max-md:hidden", turn: -9 },
];

/** Sign-in lives outside the website's header and footer: one calm screen, in the website's black glass. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className="site-desk relative min-h-dvh overflow-hidden text-white">
      <Grid id="auth-grid" />
      <Floats items={FLOATS} />
      {children}
    </div>
  );
}
