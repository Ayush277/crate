import type { Metadata } from "next";
import { LoginView } from "@/components/account/login-view";

export const metadata: Metadata = { title: "Create your account", robots: { index: false, follow: true } };

export default function SignUpPage() {
  return <LoginView mode="new" />;
}
