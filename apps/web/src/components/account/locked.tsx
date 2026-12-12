"use client";

import type { ReactNode } from "react";
import { AppPage } from "@/components/shell/page";
import type { LockedFeature } from "@/lib/account/guest";
import { LOCKED } from "@/lib/account/guest";
import { useAccount } from "./account-context";
import { SignUpPrompt } from "./sign-up-wall";

/** A page guests can't use yet: the sign-up prompt in its place. */
export function Locked({ feature, children }: { feature: LockedFeature; children: ReactNode }) {
  const { guest } = useAccount();
  if (!guest) return <>{children}</>;
  return (
    <AppPage title={LOCKED[feature]}>
      <div className="mx-auto mt-4 max-w-[480px] rounded-lg border border-line-subtle bg-raised p-6 shadow-1">
        <SignUpPrompt feature={feature} />
      </div>
    </AppPage>
  );
}
