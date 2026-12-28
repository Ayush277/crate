"use client";

import { Locked } from "@/components/account/locked";
import { ToolsPage } from "@/components/tools/tools-page";

export default function Page() {
  return (
    <Locked feature="tools">
      <ToolsPage />
    </Locked>
  );
}
