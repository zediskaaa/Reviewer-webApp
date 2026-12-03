import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  Clock,
  KeyRound,
  Lock,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import { getAdminUserStats } from "@/lib/supabase/admin-users";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Overview",
};

export default async function AdminOverviewPage() {
  const result = await getAdminUserStats();

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Account Overview"
        description="Monitor registered accounts and basic account status across Folion."
        actions={
          <Button asChild className={PRIMARY_ACTION_BUTTON_CLASS}>
            <Link href="/admin/users" prefetch={false}>
              Manage users
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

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
              <p className="text-xs text-subtle-foreground">
                Set{" "}
                <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-foreground">
                  SUPABASE_SECRET_KEY
                </code>{" "}
                in your server environment (never prefix with{" "}
                <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-foreground">
                  NEXT_PUBLIC_
                </code>
                ) and restart the server.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : result.error || !result.stats ? (
        <Card className="border-destructive/30">
          <CardContent className="p-6">
            <p className="text-sm font-medium text-destructive-text">
              Unable to load user statistics: {result.error ?? "Unknown error"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className={cn("grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4", CARD_GRID_GAP_CLASS)}>
          {[
            {
              label: "Total registered",
              value: result.stats.totalUsers,
              meta: "All Supabase Auth accounts",
              icon: Users,
              tone: "bg-brand-soft text-brand-text",
            },
            {
              label: "Active accounts",
              value: result.stats.activeUsers,
              meta: "Verified and active",
              icon: UserCheck,
              tone: "bg-success-soft text-success-text",
            },
            {
              label: "Unverified",
              value: result.stats.unverifiedUsers,
              meta: "Awaiting email verification",
              icon: Clock,
              tone: "bg-highlight-soft text-highlight-text",
            },
            {
              label: "Suspended",
              value: result.stats.suspendedUsers,
              meta: "Access blocked immediately",
              icon: UserX,
              tone: "bg-destructive-soft text-destructive-text",
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label}>
                <CardContent className="flex items-start justify-between p-6">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      {stat.label}
                    </p>
                    <p className="mt-2.5 text-[34px] font-semibold leading-none tabular-nums text-foreground">
                      {stat.value}
                    </p>
                    <p className="mt-2 text-xs text-subtle-foreground">
                      {stat.meta}
                    </p>
                  </div>
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${stat.tone}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <div className={cn("grid grid-cols-1 md:grid-cols-2", CARD_GRID_GAP_CLASS)}>
        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="mb-2 flex items-center justify-between">
              <Badge variant="brand">User Management</Badge>
              <Users className="h-4 w-4 text-subtle-foreground" aria-hidden="true" />
            </div>
            <CardTitle className="text-lg font-semibold">
              Search and Manage Accounts
            </CardTitle>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Search registered accounts by email, inspect verification and
              suspension status, suspend or reactivate access, or permanently
              delete accounts.
            </p>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link href="/admin/users" prefetch={false}>
                Open user directory
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="mb-2 flex items-center justify-between">
              <Badge variant="outline">Privacy Boundary</Badge>
              <Lock className="h-4 w-4 text-subtle-foreground" aria-hidden="true" />
            </div>
            <CardTitle className="text-lg font-semibold">
              Private Study Material Isolation
            </CardTitle>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Administrator capabilities are intentionally limited to account
              lifecycle operations. Users&apos; subjects, topics, reviewer notes,
              and question banks remain strictly private and inaccessible from
              this console.
            </p>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-subtle-foreground">
              Row Level Security enforces ownership checks on every study table,
              and account deletion cascades cleanly to remove owned data.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
