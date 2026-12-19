import Link from "next/link";
import type { Metadata } from "next";
import { KeyIcon } from "@/components/icons/folion-icons";
import { getAdminUserStats } from "@/lib/supabase/admin-users";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { FeatureCard } from "@/components/ui/spotlight";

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
        actions={
          <Button asChild className={PRIMARY_ACTION_BUTTON_CLASS}>
            <Link href="/admin/users" prefetch={false}>
              Manage users
            </Link>
          </Button>
        }
      />

      {!result.configured ? (
        <Card className="border-highlight/40">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start">
            <KeyIcon
              className="mt-0.5 h-7 w-7 shrink-0 text-highlight-text"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em] text-foreground">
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
        <p className="max-w-[24ch] font-editorial text-[34px] font-normal leading-[1.12] tracking-[-0.015em] text-muted-foreground sm:max-w-[30ch] sm:text-[44px]">
          There are{" "}
          <Link href="/admin/users" prefetch={false} className="folio-link text-brand-text">
            {result.stats.totalUsers} registered{" "}
            {result.stats.totalUsers === 1 ? "account" : "accounts"}
          </Link>
          :{" "}
          <span className="text-foreground">{result.stats.activeUsers} active</span>,{" "}
          <span className="text-foreground">
            {result.stats.unverifiedUsers} unverified
          </span>{" "}
          and{" "}
          <span className="text-foreground">
            {result.stats.suspendedUsers} suspended
          </span>
          . <em>All accounted for.</em>
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.35fr_1fr]">
        <FeatureCard
          title="User directory"
          description="Search by email, inspect status, suspend or reactivate, and delete accounts."
          href="/admin/users"
          art="cards"
        />
        <section className="flex min-h-[220px] flex-col justify-end border-t border-border pt-7 md:pl-7">
          <p className="folio-label">Privacy boundary</p>
          <h2 className="mt-3 font-editorial text-[28px] font-normal leading-[1.08] tracking-[-0.015em] text-foreground">
            Study material stays private
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Admins manage the account lifecycle only. Study data stays strictly
            private under Row Level Security.
          </p>
        </section>
      </div>
    </div>
  );
}
