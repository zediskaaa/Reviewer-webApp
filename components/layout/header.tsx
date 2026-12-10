"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Plus, RefreshCw } from "lucide-react";
import { useHeaderActionState } from "@/components/providers/workspace-provider";
import { GlobalSearch } from "@/components/layout/global-search";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function AppHeader() {
  const pathname = usePathname();
  const { action: contextualAction, utilityActions } = useHeaderActionState();

  // Keep the top brand/search/utility header exclusively on Overview ("/")
  // so every study workspace route has a clean, distraction-free viewport.
  if (pathname !== "/") {
    return null;
  }

  return (
    <header
      data-folion-app-header="true"
      data-folion-nav-header="true"
      className="folio-app-header sticky top-0 z-30 border-b border-border bg-background/92 backdrop-blur-sm transition-colors duration-200"
    >
      <div className="folio-page-gutter-x mx-auto flex h-16 w-full max-w-[1320px] flex-nowrap items-center gap-2 sm:gap-2.5 lg:gap-3">
        {/* Left brand (mobile/tablet) or route title (desktop) */}
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/"
            prefetch={false}
            aria-label="folionz home"
            className="inline-flex min-h-10 min-[360px]:min-h-11 items-center gap-2 lg:hidden shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark size="sm" />
            <span className="hidden sm:inline text-[17px] font-bold tracking-[-0.03em] text-foreground">
              folion<span className="text-brand">z</span>
            </span>
          </Link>
          <span className="hidden lg:inline-block max-w-[200px] truncate text-sm font-medium text-muted-foreground">
            Overview
          </span>
        </div>

        {/* Single-row dynamic search bar */}
        <div className="flex-1 min-w-0 lg:ml-auto lg:max-w-xl">
          <GlobalSearch />
        </div>

        {/* Right contextual action + utility buttons + theme toggle */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {contextualAction ? (
            <Button
              size="sm"
              onClick={contextualAction.onClick}
              aria-label={contextualAction.label}
              className="h-10 w-10 min-[360px]:h-11 min-[360px]:w-11 p-0 sm:w-auto sm:px-4 lg:h-10 shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{contextualAction.label}</span>
              <span className="sr-only sm:hidden">{contextualAction.label}</span>
            </Button>
          ) : null}

          {utilityActions.map((item) => {
            const Icon = item.icon === "insights" ? BarChart3 : RefreshCw;
            return (
              <IconTooltip key={item.id} label={item.tooltip} side="bottom">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={item.onClick}
                  disabled={item.disabled}
                  aria-label={item.ariaLabel}
                  className="h-10 w-10 min-[360px]:h-11 min-[360px]:w-11 lg:h-10 lg:w-10 shrink-0"
                >
                  <Icon
                    className={cn(
                      "h-4 w-4",
                      item.accent === "brand" && "text-brand-text",
                      item.spinning && "animate-spin"
                    )}
                    aria-hidden="true"
                  />
                </Button>
              </IconTooltip>
            );
          })}

          <ThemeToggleButton
            withTooltip
            tooltipSide="bottom"
            className="h-10 w-10 min-[360px]:h-11 min-[360px]:w-11 lg:h-10 lg:w-10 shrink-0"
          />
        </div>
      </div>
    </header>
  );
}
