import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { WorkspaceProvider } from "@/components/providers/workspace-provider";
import { AppShell } from "@/components/layout/app-shell";
import { OverviewBento } from "@/components/dashboard/overview-bento";
import { EditorialLandingPage } from "@/components/landing/editorial-landing-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    absolute: "folionz — Your knowledge, organized.",
  },
};

export default async function RootPage() {
  const auth = await getVerifiedAuthState();

  if (auth.status === "suspended") {
    redirect("/login?error=suspended");
  }

  if (auth.status === "unverified") {
    const emailQuery = auth.email
      ? `?email=${encodeURIComponent(auth.email)}`
      : "";
    redirect(`/verify-email${emailQuery}`);
  }

  if (auth.status === "verified" && auth.userId) {
    return (
      <WorkspaceProvider
        userId={auth.userId}
        isAdmin={auth.isAdmin}
        legalConsent={auth.legalConsent}
      >
        <AppShell>
          <OverviewBento />
        </AppShell>
      </WorkspaceProvider>
    );
  }

  return <EditorialLandingPage />;
}
