"use client";

import { Trash2 } from "lucide-react";
import { PlaceEmpty } from "@/components/place-empty";

export default function Page() {
  return (
    <PlaceEmpty title="Trash" icon={<Trash2 size={18} aria-hidden />} heading="Trash is empty">
      Files you move to Trash will stay here until you restore them or delete them forever.
    </PlaceEmpty>
  );
}
