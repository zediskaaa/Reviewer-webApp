import type { Metadata } from "next";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { LegalStandalonePage } from "@/components/legal/legal-standalone-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy explaining how folionz collects, stores, and protects your study data and account information.",
};

export default async function PrivacyPage() {
  const auth = await getVerifiedAuthState();
  const isAdmin = auth.status === "verified" && auth.isAdmin;
  const backHref = isAdmin ? "/admin" : auth.status === "verified" ? "/" : "/login";
  const backLabel = isAdmin
    ? "Go to admin console"
    : auth.status === "verified"
      ? "Go to workspace"
      : "Go to sign in";

  return (
    <LegalStandalonePage
      initialDoc="privacy"
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
