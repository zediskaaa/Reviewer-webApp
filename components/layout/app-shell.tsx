"use client";

import * as React from "react";
import { SidebarNavigation } from "@/components/layout/sidebar";
import { AppHeader } from "@/components/layout/header";
import { NetworkStatusBanner } from "@/components/ui/network-status-banner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  getSidebarCollapsed,
  setSidebarCollapsed,
  STUDY_STORE_EVENT,
} from "@/lib/storage/local-store";
import { cn } from "@/lib/utils";

function subscribeSidebar(onStoreChange: () => void): () => void {
  window.addEventListener(STUDY_STORE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(STUDY_STORE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const collapsed = React.useSyncExternalStore(
    subscribeSidebar,
    getSidebarCollapsed,
    () => false
  );
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const handleToggleCollapse = React.useCallback(() => {
    setSidebarCollapsed(!getSidebarCollapsed());
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden lg:block p-3 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          collapsed ? "w-[88px]" : "w-[264px]"
        )}
      >
        <div className="h-full overflow-hidden rounded-[24px] border border-border bg-card">
          <SidebarNavigation
            collapsed={collapsed}
            onToggleCollapse={handleToggleCollapse}
            showCollapseButton
          />
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Workspace Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Navigate between study workspace sections.
          </SheetDescription>
          <SidebarNavigation
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Main content region */}
      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding-left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          collapsed ? "lg:pl-[88px]" : "lg:pl-[264px]"
        )}
      >
        <AppHeader onOpenMobileNav={() => setMobileOpen(true)} />
        <NetworkStatusBanner />
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-4 md:px-6 md:py-5 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
