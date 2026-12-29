import type { Metadata } from "next";
import { ConnectReturn } from "@/components/ai/connect-return";

export const metadata: Metadata = { title: "Connecting your AI", robots: { index: false, follow: false } };

export default function ConnectPage() {
  return <ConnectReturn />;
}
