import type { Metadata } from "next";
import { SitePage } from "@/components/marketing/site-chrome";
import { FormatTable } from "@/components/settings/settings-view";

export const metadata: Metadata = { title: "Supported files", description: "Every kind of file Crate can open, edit and export, and what it doesn't keep.", alternates: { canonical: "/formats/" } };

export default function FormatsPage() {
  return (
    <SitePage title="Will Crate open my file?" lead="You can add any file to Crate: it's stored on your device and you can download it again. This is what Crate can do with each kind, and what it doesn't keep. Each kind is tested before it's marked available; where that was only on sample files, the notes say so.">
      <FormatTable />
    </SitePage>
  );
}
