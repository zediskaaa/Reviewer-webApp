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
  BookmarksIcon,
  FlashcardsIcon,
  LogoutIcon,
  MemorizeIcon,
  MistakesIcon,
  OverviewIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  SettingsIcon,
  SubjectsIcon,
  UploadIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { createClient } from "@/lib/supabase/client";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { IconTooltip } from "@/components/ui/tooltip";
import { BrandMark } from "@/components/ui/brand-mark";
import { notifyError, notifyInfo } from "@/lib/ui/toast";
import { playSound } from "@/lib/audio/sound-engine";
import { flushNativeAuthCookies } from "@/lib/mobile/native-cookies";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { LogoutConfirmDialog } from "@/components/layout/logout-confirm-dialog";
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
  { label: "Smart Import", href: "/import", icon: UploadIcon },
];

const STUDY_ITEMS: NavItem[] = [
  { label: "Practice Quiz", href: "/quiz", icon: PracticeQuizIcon },
  { label: "Flashcards", href: "/flashcards", icon: FlashcardsIcon },
  { label: "Memorize", href: "/memorize", icon: MemorizeIcon },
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
  const { signOutClientCleanup } = useWorkspaceAuth();
  const [signingOut, setSigningOut] = React.useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = React.useState(false);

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
      flushNativeAuthCookies();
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
        <p className="folio-label px-3 pb-2 font-bold text-foreground">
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
              data-requires-online={item.href === "/import" ? "" : undefined}
              onClick={() => {
                if (!active) playSound("navTap");
                onNavigate?.();
              }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center rounded-[12px] py-2.5 text-sm font-medium transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px]",
                collapsed ? "justify-center gap-0 px-0" : "gap-3 px-3",
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {active && !collapsed ? (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-brand"
                />
              ) : null}
              {/* Labels carry the open sidebar; icons stand in only when collapsed */}
              <Icon
                className={cn(
                  "h-[19px] w-[19px] shrink-0 transition-colors",
                  !collapsed && "hidden",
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
    <div className={cn("flex min-h-full flex-col justify-between gap-8 py-7", collapsed ? "px-4" : "px-6")}>
      <div className="space-y-9">
        <div
          className={cn(
            "flex items-center",
            collapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link
            href="/"
            prefetch={false}
            onClick={onNavigate}
            className={cn(
              "flex items-center rounded-[12px] transition-[gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              collapsed ? "gap-0" : "gap-2.5"
            )}
          >
            <BrandMark size="sm" />
            <span
              className={cn(
                "overflow-hidden whitespace-nowrap font-editorial text-[26px] leading-[1.2] tracking-[-0.02em] text-foreground transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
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

        <nav aria-label="Main navigation" className="space-y-8">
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
              className="flex h-11 w-full items-center justify-center rounded-[12px] text-muted-foreground transition-colors duration-150 hover:bg-surface-subtle hover:text-foreground cursor-pointer"
            >
              <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </IconTooltip>
        ) : null}

        <IconTooltip label="Settings" side="right" disabled={!collapsed}>
          <Link
            href="/settings"
            prefetch={false}
            onClick={() => {
              if (!settingsActive) playSound("navTap");
              onNavigate?.();
            }}
            aria-current={settingsActive ? "page" : undefined}
            className={cn(
              "group relative flex items-center rounded-[12px] py-2.5 text-sm font-medium transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px]",
              collapsed ? "justify-center gap-0 px-0" : "gap-3 px-3",
              settingsActive
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {settingsActive && !collapsed ? (
              <span
                aria-hidden="true"
                className="absolute left-0 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-brand"
              />
            ) : null}
            <SettingsIcon
              className={cn(
                "h-[19px] w-[19px] shrink-0 transition-colors",
                !collapsed && "hidden",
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
            onClick={() => setLogoutConfirmOpen(true)}
            className={cn(
              "group flex w-full items-center rounded-[12px] py-2.5 text-sm font-medium text-muted-foreground hover:text-destructive-text transition-[color,background-color,padding,gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-[44px] cursor-pointer disabled:opacity-60",
              collapsed ? "justify-center gap-0 px-0" : "gap-3 px-3"
            )}
          >
            {signingOut ? (
              <Loader2
                className="h-[18px] w-[18px] shrink-0 animate-spin text-destructive-text"
                aria-hidden="true"
              />
            ) : (
              <LogoutIcon
                className={cn(
                  "h-[19px] w-[19px] shrink-0 text-subtle-foreground transition-colors group-hover:text-destructive-text",
                  !collapsed && "hidden"
                )}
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

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
        onConfirm={handleLogout}
      />
    </div>
  );
}
