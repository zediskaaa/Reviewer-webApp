import { redirect } from "next/navigation";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const auth = await getVerifiedAuthState();

  if (auth.status === "suspended") {
    redirect("/login?error=suspended");
  }

  if (auth.status === "unverified") {
    redirect("/verify-email");
  }

  if (auth.status !== "verified") {
    redirect("/login?next=/admin");
  }

  if (!auth.isAdmin) {
    redirect("/");
  }

  return <AdminShell>{children}</AdminShell>;
}
