import type { Metadata } from "next";
import { SendPage } from "@/components/send/send-page";

export const metadata: Metadata = {
  title: "Send files to Crate",
  description: "Choose files and they go to the person who gave you this link. No account needed.",
  robots: { index: false, follow: false },
};

/** Where the links and QR codes of "Phone to computer" and "Collect files" lead. */
export default function Page() {
  return <SendPage />;
}
