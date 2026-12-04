import type { Metadata } from "next";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { LegalStandalonePage } from "@/components/legal/legal-standalone-page";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms and Conditions governing use of the Folion personal study workspace.",
};

export default async function TermsPage() {
  const auth = await getVerifiedAuthState();
  const backHref = auth.status === "verified" ? "/" : "/login";
  const backLabel =
    auth.status === "verified" ? "Back to workspace" : "Back to sign in";

  return (
    <LegalStandalonePage
      initialDoc="terms"
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
