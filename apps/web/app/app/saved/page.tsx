"use client";

import { Locked } from "@/components/account/locked";
import { SavedPage } from "@/components/saved/saved-page";

export default function Page() {
  return (
    <Locked feature="saved">
      <SavedPage />
    </Locked>
  );
}
