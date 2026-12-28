"use client";

import { Locked } from "@/components/account/locked";
import { TemplateStudio } from "@/components/templates/template-studio";

export default function Page() {
  return (
    <Locked feature="templates">
      <TemplateStudio />
    </Locked>
  );
}
