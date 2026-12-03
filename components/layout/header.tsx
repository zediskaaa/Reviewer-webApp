"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Plus, Sun } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { useHeaderActionState } from "@/components/providers/workspace-provider";
import { GlobalSearch } from "@/components/layout/global-search";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";

const ROUTE_TITLES: Array<{ match: (path: string) => boolean; title: string }> = [
  { match: (p) => p === "/", title: "Overview" },
  { match: (p) => p === "/subjects", title: "Subjects" },
  { match: (p) => p.includes("/topics/"), title: "Topic Question Bank" },
  { match: (p) => p.startsWith("/subjects/"), title: "Subject Details" },
  { match: (p) => p === "/reviewers", title: "Reviewers" },
  { match: (p) => p.startsWith("/reviewers/"), title: "Reviewer Notes" },
  { match: (p) => p.startsWith("/quiz"), title: "Practice Quiz" },
  { match: (p) => p.startsWith("/flashcards"), title: "Flashcards" },
  { match: (p) => p.startsWith("/mistakes"), title: "Mistakes" },
  { match: (p) => p.startsWith("/bookmarks"), title: "Bookmarks" },
  { match: (p) => p.startsWith("/settings"), title: "Settings" },
];

interface AppHeaderProps {
  onOpenMobileNav: () => void;
}

const noopSubscribe = () => () => {};

export function AppHeader({ onOpenMobileNav }: AppHeaderProps) {
  const pathname = usePathname();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { action: contextualAction } = useHeaderActionState();
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const currentTitle =
    ROUTE_TITLES.find((entry) => entry.match(pathname))?.title ?? "Workspace";

  const themeToggleLabel =
    mounted && resolvedTheme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/92 backdrop-blur-sm transition-colors duration-200">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="outline"
            size="icon"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden h-11 w-11 shrink-0"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </Button>
          <Link
            href="/"
            prefetch={false}
            aria-label="Folion home"
            className="flex items-center gap-2 lg:hidden shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark size="sm" />
            <span className="hidden sm:inline text-[17px] font-bold tracking-[-0.03em] text-foreground">
              folion<span className="text-brand">.</span>
            </span>
          </Link>
          <span className="hidden lg:inline-block truncate text-sm font-medium text-muted-foreground">
            {currentTitle}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2 sm:gap-2.5">
          <GlobalSearch className="max-w-[200px] sm:max-w-xs md:max-w-md" />

          {contextualAction ? (
            <Button
              size="sm"
              onClick={contextualAction.onClick}
              aria-label={contextualAction.label}
              className="h-10 px-3.5 sm:px-4 shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{contextualAction.label}</span>
              <span className="sr-only sm:hidden">{contextualAction.label}</span>
            </Button>
          ) : null}

          <IconTooltip label={themeToggleLabel} side="bottom">
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={themeToggleLabel}
              className="h-10 w-10 shrink-0"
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
  );
}
