"use client";

import { Library } from "lucide-react";
import { PlaceEmpty } from "@/components/place-empty";

export default function Page() {
  return (
    <PlaceEmpty title="Library" icon={<Library size={18} aria-hidden />} heading="Your library is empty">
      Every file you import will live here, with search, sorting and filters by type.
    </PlaceEmpty>
  );
}
