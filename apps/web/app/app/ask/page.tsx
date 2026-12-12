"use client";

import { Locked } from "@/components/account/locked";
import { AskView } from "@/components/ask/ask-view";

export default function Page() {
  return (
    <Locked feature="ask">
      <AskView />
    </Locked>
  );
}
