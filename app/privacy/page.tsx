import type { Metadata } from "next";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { LegalStandalonePage } from "@/components/legal/legal-standalone-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy explaining how Folion collects, stores, and protects your study data and account information.",
};

export default async function PrivacyPage() {
  const auth = await getVerifiedAuthState();
  const backHref = auth.status === "verified" ? "/" : "/login";
  const backLabel =
    auth.status === "verified" ? "Back to workspace" : "Back to sign in";

  return (
    <LegalStandalonePage
      initialDoc="privacy"
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
