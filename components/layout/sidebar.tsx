"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  ClipboardCheck,
  FileText,
  Layers,
  LayoutGrid,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  matchExact?: boolean;
}

const WORKSPACE_ITEMS: NavItem[] = [
  { label: "Overview", href: "/", icon: LayoutGrid, matchExact: true },
  { label: "Subjects", href: "/subjects", icon: BookOpen },
  { label: "Reviewers", href: "/reviewers", icon: FileText },
];

const STUDY_ITEMS: NavItem[] = [
  { label: "Practice Quiz", href: "/quiz", icon: ClipboardCheck },
  { label: "Flashcards", href: "/flashcards", icon: Layers },
  { label: "Mistakes", href: "/mistakes", icon: AlertCircle },
  { label: "Bookmarks", href: "/bookmarks", icon: Bookmark },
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
  const router = useRouter();
  const { isAdmin, signOutClientCleanup } = useWorkspaceAuth();
  const [signingOut, setSigningOut] = React.useState(false);

  const isActive = (item: NavItem) => {
    if (item.matchExact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutClientCleanup();
      const supabase = createClient();
      await supabase.auth.signOut();
      onNavigate?.();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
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
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch={false}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium transition-colors duration-150 min-h-[44px]",
                  collapsed && "justify-center px-0",
                  active
                    ? "bg-brand-soft text-brand-text"
                    : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "h-[18px] w-[18px] shrink-0 transition-colors",
                    active
                      ? "text-brand"
                      : "text-subtle-foreground group-hover:text-foreground"
                  )}
                  aria-hidden="true"
                />
                {!collapsed ? (
                  <span className="truncate">{item.label}</span>
                ) : (
                  <span className="sr-only">{item.label}</span>
                )}
              </Link>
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
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-brand text-brand-foreground">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            {!collapsed ? (
              <span className="text-[17px] font-semibold tracking-tight text-foreground">
                Folio
              </span>
            ) : null}
          </Link>

          {showCollapseButton && !collapsed && onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <nav aria-label="Main navigation" className="space-y-6">
          {renderGroup("Workspace", WORKSPACE_ITEMS)}
          {renderGroup("Study", STUDY_ITEMS)}
        </nav>
      </div>

      <div className="space-y-1 border-t border-border pt-3">
        {showCollapseButton && collapsed && onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="flex h-11 w-full items-center justify-center rounded-[14px] text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground cursor-pointer"
          >
            <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        ) : null}

        {isAdmin ? (
          <Link
            href="/admin"
            prefetch={false}
            onClick={onNavigate}
            title={collapsed ? "Admin" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors duration-150 min-h-[44px]",
              collapsed && "justify-center px-0"
            )}
          >
            <Shield
              className="h-[18px] w-[18px] shrink-0 text-subtle-foreground group-hover:text-foreground"
              aria-hidden="true"
            />
            {!collapsed ? <span>Admin</span> : <span className="sr-only">Admin</span>}
          </Link>
        ) : null}

        <Link
          href="/settings"
          prefetch={false}
          onClick={onNavigate}
          title={collapsed ? "Settings" : undefined}
          aria-current={settingsActive ? "page" : undefined}
          className={cn(
            "group flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium transition-colors duration-150 min-h-[44px]",
            collapsed && "justify-center px-0",
            settingsActive
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
          )}
        >
          <Settings
            className={cn(
              "h-[18px] w-[18px] shrink-0",
              settingsActive
                ? "text-brand"
                : "text-subtle-foreground group-hover:text-foreground"
            )}
            aria-hidden="true"
          />
          {!collapsed ? (
            <span>Settings</span>
          ) : (
            <span className="sr-only">Settings</span>
          )}
        </Link>

        <button
          type="button"
          disabled={signingOut}
          onClick={() => void handleLogout()}
          title={collapsed ? "Logout" : undefined}
          className={cn(
            "group flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-destructive-soft hover:text-destructive-text transition-colors duration-150 min-h-[44px] cursor-pointer disabled:opacity-50",
            collapsed && "justify-center px-0"
          )}
        >
          <LogOut
            className="h-[18px] w-[18px] shrink-0 text-subtle-foreground group-hover:text-destructive-text"
            aria-hidden="true"
          />
          {!collapsed ? (
            <span>{signingOut ? "Logging out..." : "Logout"}</span>
          ) : (
            <span className="sr-only">Logout</span>
          )}
        </button>
      </div>
    </div>
  );
}
