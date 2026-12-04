import type { Metadata } from "next";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { LegalStandalonePage } from "@/components/legal/legal-standalone-page";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms and Conditions governing use of the folionz personal study workspace.",
};

export default async function TermsPage() {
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
      initialDoc="terms"
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
