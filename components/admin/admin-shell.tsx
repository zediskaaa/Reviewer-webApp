"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  Menu,
  Moon,
  Sun,
} from "lucide-react";
import {
  LogoutIcon,
  OverviewIcon,
  UsersIcon,
} from "@/components/icons/folion-icons";
import { useTheme } from "@/components/providers/theme-provider";
import { adminSignOutAction } from "@/features/admin/user-actions";
import { clearAllContentCache } from "@/lib/cache/indexed-db";
import { revokeAllStudyImageObjectUrls } from "@/lib/images/storage";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { NetworkStatusBanner } from "@/components/ui/network-status-banner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const ADMIN_NAV = [
  { label: "Overview", href: "/admin", icon: OverviewIcon, exact: true },
  { label: "User Management", href: "/admin/users", icon: UsersIcon, exact: false },
] as const;

const noopSubscribe = () => () => {};

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const handleSignOut = React.useCallback(async () => {
    setSigningOut(true);
    try {
      revokeAllStudyImageObjectUrls();
      await clearAllContentCache();
    } catch {
      // Best-effort cache wipe before server sign-out
    }
    await adminSignOutAction();
  }, []);

  const renderNav = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center gap-2.5 px-1.5 pt-1">
          <BrandMark size="md" />
          <div>
            <p className="text-[18px] font-bold leading-tight tracking-[-0.03em] text-foreground">
              folion<span className="text-brand">.</span>{" "}
              <span className="text-sm font-semibold tracking-normal text-muted-foreground">
                Admin
              </span>
            </p>
            <p className="text-[11px] text-subtle-foreground">
              User Administration
            </p>
          </div>
        </div>

        <nav aria-label="Administrator navigation" className="space-y-1">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium transition-colors min-h-[44px]",
                  active
                    ? "bg-brand-soft text-brand-text"
                    : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "h-[18px] w-[18px]",
                    active ? "text-brand" : "text-subtle-foreground"
                  )}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border pt-3">
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          aria-busy={signingOut || undefined}
          className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium text-destructive-text hover:bg-destructive-soft transition-colors duration-150 min-h-[44px] cursor-pointer disabled:opacity-60"
        >
          {signingOut ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <LogoutIcon className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{signingOut ? "Signing out..." : "Logout"}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] p-3 lg:block">
        <div className="h-full rounded-[24px] border border-border bg-card">
          {renderNav()}
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Administrator Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Navigate between Overview, User Management, and Logout.
          </SheetDescription>
          {renderNav(() => setMobileOpen(false))}
        </SheetContent>
      </Sheet>

      <div className="flex min-h-screen flex-col lg:pl-[256px]">
        <header className="sticky top-0 z-30 border-b border-border bg-background/92 backdrop-blur-sm">
          <div className="flex h-16 items-center justify-between gap-2.5 px-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setMobileOpen(true)}
                aria-label="Open administrator menu"
                className="lg:hidden h-11 w-11 shrink-0"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
              <span className="truncate text-sm font-medium text-muted-foreground">
                Administrator Console
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button asChild variant="outline" size="sm" className="h-11 lg:h-10">
                <Link href="/" prefetch={false}>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">My Workspace</span>
                  <span className="sm:hidden">Workspace</span>
                </Link>
              </Button>

              <IconTooltip
                label={
                  mounted && resolvedTheme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                side="bottom"
              >
                <Button
                  variant="outline"
                  size="icon"
                  onClick={toggleTheme}
                  aria-label={
                    mounted && resolvedTheme === "dark"
                      ? "Switch to light mode"
                      : "Switch to dark mode"
                  }
                  className="h-11 w-11 lg:h-10 lg:w-10 shrink-0"
                >
                  {mounted && resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>
              </IconTooltip>
            </div>
          </div>
        </header>
        <NetworkStatusBanner />

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-4 md:px-6 md:py-5 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
