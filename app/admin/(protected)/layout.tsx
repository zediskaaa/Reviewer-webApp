import { redirect } from "next/navigation";
import { getAdminAuth } from "@/lib/supabase/auth";
import { AdminShell } from "@/components/admin/admin-shell";

export default async function ProtectedAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const auth = await getAdminAuth();
  if (!auth.isAuthenticated) {
    redirect("/admin/login");
  }
  if (!auth.isAdmin) {
    redirect("/admin/login?error=forbidden");
  }

  return <AdminShell>{children}</AdminShell>;
}
