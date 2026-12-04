"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, ChevronLeft, Plus, RefreshCw } from "lucide-react";
import { useHeaderActionState } from "@/components/providers/workspace-provider";
import { GlobalSearch } from "@/components/layout/global-search";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ROUTE_TITLES: Array<{ match: (path: string) => boolean; title: string }> = [
  { match: (p) => p === "/", title: "Overview" },
  { match: (p) => p === "/subjects", title: "Subjects" },
  { match: (p) => p.includes("/topics/"), title: "Topic Question Bank" },
  { match: (p) => p.startsWith("/subjects/"), title: "Subject Details" },
  { match: (p) => p === "/reviewers", title: "Reviewers" },
  { match: (p) => p.startsWith("/reviewers/"), title: "Reviewer Notes" },
  { match: (p) => p.startsWith("/quiz"), title: "Practice Quiz" },
  { match: (p) => p.startsWith("/flashcards"), title: "Flashcards" },
  { match: (p) => p.startsWith("/memorize"), title: "Memorize" },
  { match: (p) => p.startsWith("/mistakes"), title: "Mistakes" },
  { match: (p) => p.startsWith("/bookmarks"), title: "Bookmarks" },
  { match: (p) => p.startsWith("/settings"), title: "Settings" },
];

/**
 * Resolves the parent route for nested detail pages so standalone PWA mode
 * (where OS/browser back buttons may be hidden) always has a reliable fallback.
 */
function resolveNestedParentHref(pathname: string): string | null {
  const topicMatch = pathname.match(/^\/subjects\/([^/]+)\/topics\/[^/]+$/);
  if (topicMatch) return `/subjects/${topicMatch[1]}`;
  if (/^\/subjects\/[^/]+$/.test(pathname)) return "/subjects";
  if (/^\/reviewers\/[^/]+$/.test(pathname)) return "/reviewers";
  return null;
}

function subscribeStandaloneMode(callback: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getStandaloneModeSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  const mediaStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return mediaStandalone || iosStandalone;
}

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { action: contextualAction, utilityActions } = useHeaderActionState();
  const isStandalonePwa = React.useSyncExternalStore(
    subscribeStandaloneMode,
    getStandaloneModeSnapshot,
    () => false
  );

  const currentTitle =
    ROUTE_TITLES.find((entry) => entry.match(pathname))?.title ?? "Workspace";
  const pwaParentHref = isStandalonePwa
    ? resolveNestedParentHref(pathname)
    : null;

  const handlePwaBack = () => {
    if (!pwaParentHref) return;
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(pwaParentHref);
    }
  };

  return (
    <header
      data-folion-app-header="true"
      data-folion-nav-header="true"
      className="folio-app-header sticky top-0 z-30 border-b border-border bg-background/92 backdrop-blur-sm transition-colors duration-200"
    >
      <div className="folio-page-gutter-x mx-auto flex h-16 w-full max-w-[1320px] flex-nowrap items-center gap-2 sm:gap-2.5 lg:gap-3">
        {/* Left brand (mobile/tablet), standalone PWA detail back fallback, or route title (desktop) */}
        <div className="flex shrink-0 items-center gap-2">
          {pwaParentHref ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handlePwaBack}
              aria-label="Go back"
              className="h-10 w-10 min-[360px]:h-11 min-[360px]:w-11 lg:h-9 lg:w-9 shrink-0 rounded-full text-foreground"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Button>
          ) : null}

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
            {currentTitle}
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
