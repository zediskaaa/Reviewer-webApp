"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { SidebarNavigation } from "@/components/layout/sidebar";
import { FloatingNavigationDock } from "@/components/layout/floating-navigation-dock";
import { AppHeader } from "@/components/layout/header";
import { NetworkStatusBanner } from "@/components/ui/network-status-banner";
import { OfflineAccessManager } from "@/components/pwa/offline-access-manager";
import { useFloatingDockState } from "@/components/providers/workspace-provider";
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
  const pathname = usePathname();
  const showTopHeader = pathname === "/";
  const collapsed = React.useSyncExternalStore(
    subscribeSidebar,
    getSidebarCollapsed,
    () => false
  );
  const { suppressed: dockSuppressed } = useFloatingDockState();

  const handleToggleCollapse = React.useCallback(() => {
    setSidebarCollapsed(!getSidebarCollapsed());
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground">
      {/* Desktop collapsible sidebar (desktop only; mobile & tablet use Adaptive Floating Dock) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden lg:block border-r border-border bg-background transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          collapsed ? "w-[88px]" : "w-[248px]"
        )}
      >
        <div className="h-full overflow-y-auto overflow-x-hidden">
          <SidebarNavigation
            collapsed={collapsed}
            onToggleCollapse={handleToggleCollapse}
            showCollapseButton
          />
        </div>
      </aside>

      {/* Main content region */}
      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding-left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          collapsed ? "lg:pl-[88px]" : "lg:pl-[248px]"
        )}
      >
        <AppHeader />
        <NetworkStatusBanner />
        <OfflineAccessManager />
        <main
          data-folion-workspace-main="true"
          className={cn(
            "folio-page-gutter-x mx-auto w-full max-w-[1320px] flex-1",
            showTopHeader
              ? "pt-4 md:pt-5 lg:pt-8"
              : "folio-main-safe-top lg:pt-12",
            dockSuppressed
              ? "pb-[max(20px,env(safe-area-inset-bottom))]"
              : "pb-[calc(96px+env(safe-area-inset-bottom,0px))] lg:pb-16"
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile, Tablet & iPad Adaptive Floating Navigation Dock */}
      <FloatingNavigationDock />
    </div>
  );
}
