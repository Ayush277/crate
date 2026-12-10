"use client";

import { Clock } from "lucide-react";
import { PlaceEmpty } from "@/components/place-empty";

export default function Page() {
  return (
    <PlaceEmpty title="Recent" icon={<Clock size={18} aria-hidden />} heading="Nothing opened yet">
      Files you open will appear here, newest first.
    </PlaceEmpty>
  );
}
