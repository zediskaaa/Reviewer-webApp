import { redirect } from "next/navigation";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { WorkspaceProvider } from "@/components/providers/workspace-provider";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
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
  if (auth.status !== "verified" || !auth.userId) {
    redirect("/login");
  }
  if (auth.isAdmin) {
    redirect("/admin");
  }

  return (
    <WorkspaceProvider
      userId={auth.userId}
      legalConsent={auth.legalConsent}
    >
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
