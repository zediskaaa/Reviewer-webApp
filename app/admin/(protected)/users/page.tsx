import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { requireAdminUser } from "@/lib/supabase/auth";
import { listAdminUsers } from "@/lib/supabase/admin-users";
import { UsersManager } from "@/components/admin/users-manager";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "User Management",
};

interface AdminUsersPageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function AdminUsersPage({
  searchParams,
}: AdminUsersPageProps) {
  const [admin, params] = await Promise.all([
    requireAdminUser(),
    searchParams,
  ]);

  const query = typeof params.q === "string" ? params.q.trim() : "";
  const parsedPage = Number.parseInt(params.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const result = await listAdminUsers({
    search: query,
    page,
    perPage: 20,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
          User Management
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Search accounts by email, review account status, suspend or reactivate
          access, and remove accounts when required.
        </p>
      </div>

      {!result.configured ? (
        <Card className="border-highlight/40">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-highlight-soft text-highlight-text">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  Server Admin Secret Key Required
                </h2>
                <Badge variant="highlight">Setup required</Badge>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {result.error}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : result.error || !result.data ? (
        <Card className="border-destructive/30">
          <CardContent className="p-6">
            <p className="text-sm font-medium text-destructive-text">
              Unable to load user accounts: {result.error ?? "Unknown error"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <UsersManager
          key={`${query}:${result.data.page}`}
          initialData={result.data}
          initialSearch={query}
          currentAdminId={admin.userId}
        />
      )}
    </div>
  );
}
