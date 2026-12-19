import type { Metadata } from "next";
import { MacSignInView } from "@/components/account/mac-sign-in-view";

export const metadata: Metadata = { title: "Back to Crate", robots: { index: false, follow: false } };

export default function MacSignInPage() {
  return <MacSignInView />;
}
