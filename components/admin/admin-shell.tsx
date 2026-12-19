"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Loader2,
  Menu,
} from "lucide-react";
import { LogoutIcon } from "@/components/icons/folion-icons";
import { adminSignOutAction } from "@/features/admin/user-actions";
import { useAuthSessionPersistence } from "@/hooks/use-auth-session-persistence";
import { clearAllContentCache } from "@/lib/cache/indexed-db";
import { revokeAllStudyImageObjectUrls } from "@/lib/images/storage";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { NetworkStatusBanner } from "@/components/ui/network-status-banner";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { LogoutConfirmDialog } from "@/components/layout/logout-confirm-dialog";
import { cn } from "@/lib/utils";

const ADMIN_NAV = [
  { label: "Overview", href: "/admin", exact: true },
  { label: "User Management", href: "/admin/users", exact: false },
] as const;

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = React.useState(false);

  useAuthSessionPersistence(true);

  const handleSignOut = React.useCallback(async () => {
    setSigningOut(true);
    startNavigationProgress();
    try {
      revokeAllStudyImageObjectUrls();
      await clearAllContentCache();
    } catch {
      // Best-effort cache wipe before server sign-out
    }
    await adminSignOutAction();
  }, []);

  const renderNav = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between gap-8 px-5 py-7">
      <div className="space-y-6">
        <div className="flex items-center gap-2.5 px-1.5 pt-1">
          <BrandMark size="md" />
          <div>
            <p className="font-editorial text-[24px] leading-none tracking-[-0.02em] text-foreground">
              folion<span className="text-brand">z</span>{" "}
              <span className="font-sans text-sm tracking-normal text-muted-foreground">
                Admin
              </span>
            </p>
            <p className="mt-1 text-xs text-subtle-foreground">
              User Administration
            </p>
          </div>
        </div>

        <nav aria-label="Administrator navigation" className="space-y-1">
          {ADMIN_NAV.map((item) => {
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
                  "relative flex min-h-[44px] items-center rounded-[12px] px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-brand"
                  />
                ) : null}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          disabled={signingOut}
          aria-busy={signingOut || undefined}
          className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-sm font-medium text-muted-foreground hover:text-destructive-text transition-colors duration-150 min-h-[44px] cursor-pointer disabled:opacity-60"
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
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] border-r border-border bg-background lg:block">
        <div className="h-full overflow-y-auto">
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
        <header
          data-folion-nav-header="true"
          className="folio-app-header sticky top-0 z-30 border-b border-border bg-background"
        >
          <div className="folio-page-gutter-x mx-auto flex h-[72px] w-full max-w-[1200px] items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Button
                variant="ghost"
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
              <ThemeToggleButton
                withTooltip
                tooltipSide="bottom"
                className="h-11 w-11 lg:h-10 lg:w-10 shrink-0"
              />
            </div>
          </div>
        </header>
        <NetworkStatusBanner />

        <main className="folio-page-gutter-x mx-auto w-full max-w-[1200px] flex-1 pt-4 pb-[calc(1.25rem+var(--folion-safe-bottom))] md:pt-5 md:pb-[calc(1.5rem+var(--folion-safe-bottom))] lg:pt-12 lg:pb-16">
          {children}
        </main>
      </div>

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
        onConfirm={handleSignOut}
      />
    </div>
  );
}
