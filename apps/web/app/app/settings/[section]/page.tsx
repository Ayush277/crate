import { notFound } from "next/navigation";
import { SettingsView } from "@/components/settings/settings-view";
import { settingsSections, type SettingsSectionId } from "@/lib/places";

export const dynamicParams = false;

export function generateStaticParams() {
  return settingsSections.map((s) => ({ section: s.id }));
}

export default async function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!settingsSections.some((s) => s.id === section)) notFound();
  return <SettingsView section={section as SettingsSectionId} />;
}
