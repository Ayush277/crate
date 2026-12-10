"use client";

import { Star } from "lucide-react";
import { PlaceEmpty } from "@/components/place-empty";

export default function Page() {
  return (
    <PlaceEmpty title="Starred" icon={<Star size={18} aria-hidden />} heading="No starred files">
      Star a file to keep it one click away from the sidebar.
    </PlaceEmpty>
  );
}
