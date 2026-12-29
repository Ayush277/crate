"use client";

import { Locked } from "@/components/account/locked";
import { MoneyPage } from "@/components/money/money-page";

export default function Page() {
  return (
    <Locked feature="money">
      <MoneyPage />
    </Locked>
  );
}
