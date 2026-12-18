import type { Metadata } from "next";
import { DriveAuthReply } from "@/components/sync/drive-auth-reply";

export const metadata: Metadata = { title: "Connecting Google Drive", robots: { index: false, follow: false } };

/** Google sends Drive access back here; this hands it to the Crate window that asked, then closes. */
export default function DriveAuthPage() {
  return <DriveAuthReply />;
}
