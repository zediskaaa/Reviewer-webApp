"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import {
  AdminIcon,
  BookmarksIcon,
  FlashcardsIcon,
  LogoutIcon,
  MistakesIcon,
  OverviewIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  SettingsIcon,
  SubjectsIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { createClient } from "@/lib/supabase/client";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { IconTooltip } from "@/components/ui/tooltip";
import { BrandMark } from "@/components/ui/brand-mark";
import { notifyError, notifyInfo } from "@/lib/ui/toast";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: FolionIconComponent;
  matchExact?: boolean;
}

const WORKSPACE_ITEMS: NavItem[] = [
  { label: "Overview", href: "/", icon: OverviewIcon, matchExact: true },
  { label: "Subjects", href: "/subjects", icon: SubjectsIcon },
  { label: "Reviewers", href: "/reviewers", icon: ReviewersIcon },
];

const STUDY_ITEMS: NavItem[] = [
  { label: "Practice Quiz", href: "/quiz", icon: PracticeQuizIcon },
  { label: "Flashcards", href: "/flashcards", icon: FlashcardsIcon },
  { label: "Mistakes", href: "/mistakes", icon: MistakesIcon },
  { label: "Bookmarks", href: "/bookmarks", icon: BookmarksIcon },
];

interface SidebarContentProps {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  showCollapseButton?: boolean;
}

export function SidebarNavigation({
  collapsed,
  onToggleCollapse,
  onNavigate,
  showCollapseButton = false,
}: SidebarContentProps) {
  const pathname = usePathname();
  const { isAdmin, signOutClientCleanup } = useWorkspaceAuth();
  const [signingOut, setSigningOut] = React.useState(false);

  const isActive = (item: NavItem) => {
    if (item.matchExact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    let redirecting = false;
    try {
      await signOutClientCleanup();
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        notifyError("Unable to sign out", error);
        return;
      }
      redirecting = true;
      notifyInfo("Signed out", {
        description: "Cached content was cleared from this browser.",
      });
      onNavigate?.();
      startNavigationProgress();
      navigateAcrossAuthBoundary("/login");
    } catch (err) {
      notifyError("Unable to sign out", err);
    } finally {
      if (!redirecting) {
        setSigningOut(false);
      }
    }
  };

  const renderGroup = (title: string, items: NavItem[]) => (
    <div className="space-y-1">
      {!collapsed ? (
        <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-subtle-foreground">
          {title}
        </p>
      ) : (
        <div className="mx-3 my-2 h-px bg-border" aria-hidden="true" />
      )}
      <ul className="space-y-1">
        {items.map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          const link = (
            <Link
              href={item.href}
              prefetch={false}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center rounded-[14px] py-2.5 text-sm font-medium transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px]",
                collapsed ? "gap-0 px-[7.5px]" : "gap-3 px-3",
                active
                  ? "bg-brand-soft text-brand-text"
                  : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
              )}
            >
              {active && !collapsed ? (
                <span
                  aria-hidden="true"
                  className="absolute left-1 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-brand"
                />
              ) : null}
              <Icon
                className={cn(
                  "h-[19px] w-[19px] shrink-0 transition-colors",
                  active
                    ? "text-brand"
                    : "text-subtle-foreground group-hover:text-foreground"
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  collapsed
                    ? "max-w-0 -translate-x-1 opacity-0"
                    : "max-w-[168px] translate-x-0 opacity-100"
                )}
                aria-hidden={collapsed || undefined}
              >
                {item.label}
              </span>
              {collapsed ? <span className="sr-only">{item.label}</span> : null}
            </Link>
          );

          return (
            <li key={item.href}>
              <IconTooltip label={item.label} side="right" disabled={!collapsed}>
                {link}
              </IconTooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const settingsActive =
    pathname === "/settings" || pathname.startsWith("/settings/");

  return (
    <div className="flex h-full flex-col justify-between p-3.5">
      <div className="space-y-6">
        <div
          className={cn(
            "flex items-center px-1.5 pt-1",
            collapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link
            href="/"
            prefetch={false}
            onClick={onNavigate}
            className={cn(
              "flex items-center rounded-xl transition-[gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              collapsed ? "gap-0" : "gap-2.5"
            )}
          >
            <BrandMark size="md" />
            <span
              className={cn(
                "overflow-hidden whitespace-nowrap text-[20px] font-bold tracking-[-0.03em] text-foreground transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                collapsed
                  ? "max-w-0 -translate-x-1 opacity-0"
                  : "max-w-[120px] translate-x-0 opacity-100"
              )}
              aria-hidden={collapsed || undefined}
            >
              folion<span className="text-brand">z</span>
            </span>
          </Link>

          {showCollapseButton && !collapsed && onToggleCollapse ? (
            <IconTooltip label="Collapse sidebar" side="right">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-surface-subtle hover:text-foreground cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </IconTooltip>
          ) : null}
        </div>

        <nav aria-label="Main navigation" className="space-y-6">
          {renderGroup("Workspace", WORKSPACE_ITEMS)}
          {renderGroup("Study", STUDY_ITEMS)}
        </nav>
      </div>

      <div className="space-y-1 border-t border-border pt-3">
        {showCollapseButton && collapsed && onToggleCollapse ? (
          <IconTooltip label="Expand sidebar" side="right">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="flex h-11 w-full items-center justify-center rounded-[14px] text-muted-foreground transition-colors duration-150 hover:bg-surface-subtle hover:text-foreground cursor-pointer"
            >
              <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </IconTooltip>
        ) : null}

        {isAdmin ? (
          <IconTooltip label="Admin Console" side="right" disabled={!collapsed}>
            <Link
              href="/admin"
              prefetch={false}
              onClick={onNavigate}
              className={cn(
                "group flex items-center rounded-[14px] py-2.5 text-sm font-medium text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px]",
                collapsed ? "gap-0 px-2" : "gap-3 px-3"
              )}
            >
              <AdminIcon
                className="h-[19px] w-[19px] shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground"
                aria-hidden="true"
              />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  collapsed
                    ? "max-w-0 -translate-x-1 opacity-0"
                    : "max-w-[168px] translate-x-0 opacity-100"
                )}
                aria-hidden={collapsed || undefined}
              >
                Admin
              </span>
              {collapsed ? <span className="sr-only">Admin</span> : null}
            </Link>
          </IconTooltip>
        ) : null}

        <IconTooltip label="Settings" side="right" disabled={!collapsed}>
          <Link
            href="/settings"
            prefetch={false}
            onClick={onNavigate}
            aria-current={settingsActive ? "page" : undefined}
            className={cn(
              "group relative flex items-center rounded-[14px] py-2.5 text-sm font-medium transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px]",
              collapsed ? "gap-0 px-2" : "gap-3 px-3",
              settingsActive
                ? "bg-brand-soft text-brand-text"
                : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
            )}
          >
            {settingsActive && !collapsed ? (
              <span
                aria-hidden="true"
                className="absolute left-1 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-brand"
              />
            ) : null}
            <SettingsIcon
              className={cn(
                "h-[19px] w-[19px] shrink-0 transition-colors",
                settingsActive
                  ? "text-brand"
                  : "text-subtle-foreground group-hover:text-foreground"
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                "overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                collapsed
                  ? "max-w-0 -translate-x-1 opacity-0"
                  : "max-w-[168px] translate-x-0 opacity-100"
              )}
              aria-hidden={collapsed || undefined}
            >
              Settings
            </span>
            {collapsed ? <span className="sr-only">Settings</span> : null}
          </Link>
        </IconTooltip>

        <IconTooltip
          label={signingOut ? "Signing out..." : "Logout"}
          side="right"
          disabled={!collapsed}
        >
          <button
            type="button"
            disabled={signingOut}
            aria-busy={signingOut || undefined}
            onClick={() => void handleLogout()}
            className={cn(
              "group flex w-full items-center rounded-[14px] py-2.5 text-sm font-medium text-muted-foreground hover:bg-destructive-soft hover:text-destructive-text transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px] cursor-pointer disabled:opacity-60",
              collapsed ? "gap-0 px-2" : "gap-3 px-3"
            )}
          >
            {signingOut ? (
              <Loader2
                className="h-[18px] w-[18px] shrink-0 animate-spin text-destructive-text"
                aria-hidden="true"
              />
            ) : (
              <LogoutIcon
                className="h-[19px] w-[19px] shrink-0 text-subtle-foreground transition-colors group-hover:text-destructive-text"
                aria-hidden="true"
              />
            )}
            <span
              className={cn(
                "overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                collapsed
                  ? "max-w-0 -translate-x-1 opacity-0"
                  : "max-w-[168px] translate-x-0 opacity-100"
              )}
              aria-hidden={collapsed || undefined}
            >
              {signingOut ? "Signing out..." : "Logout"}
            </span>
            {collapsed ? (
              <span className="sr-only">
                {signingOut ? "Signing out..." : "Logout"}
              </span>
            ) : null}
          </button>
        </IconTooltip>
      </div>
    </div>
  );
}
