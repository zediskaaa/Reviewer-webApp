"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import {
  BookmarksIcon,
  FlashcardsIcon,
  LegalDocumentIcon,
  LogoutIcon,
  MemorizeIcon,
  MistakesIcon,
  MoreIcon,
  OverviewIcon,
  PracticeQuizIcon,
  PrivacyDocIcon,
  ReviewersIcon,
  SettingsIcon,
  SubjectsIcon,
  UploadIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { createClient } from "@/lib/supabase/client";
import {
  useFloatingDockState,
  useWorkspaceAuth,
} from "@/components/providers/workspace-provider";
import { LegalCenterDialog } from "@/components/legal/legal-center-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { useFloatingDismiss } from "@/hooks/use-floating-dismiss";
import {
  detachBackNavigationSentinels,
  useBackNavigationLayer,
} from "@/hooks/use-back-navigation-layer";
import { notifyError, notifyInfo } from "@/lib/ui/toast";
import { playSound } from "@/lib/audio/sound-engine";
import { flushNativeAuthCookies } from "@/lib/mobile/native-cookies";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import type { LegalDocId } from "@/lib/legal/policies";
import { LogoutConfirmDialog } from "@/components/layout/logout-confirm-dialog";
import { cn } from "@/lib/utils";

interface PrimaryDockItem {
  id: "overview" | "subjects" | "reviewers" | "flashcards";
  label: string;
  href: string;
  icon: FolionIconComponent;
  matchExact?: boolean;
}

interface MoreRouteItem {
  label: string;
  href: string;
  icon: FolionIconComponent;
}

const PRIMARY_DOCK_ITEMS: PrimaryDockItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/",
    icon: OverviewIcon,
    matchExact: true,
  },
  { id: "subjects", label: "Subjects", href: "/subjects", icon: SubjectsIcon },
  {
    id: "reviewers",
    label: "Reviewers",
    href: "/reviewers",
    icon: ReviewersIcon,
  },
  {
    id: "flashcards",
    label: "Flashcards",
    href: "/flashcards",
    icon: FlashcardsIcon,
  },
];

const MORE_STUDY_ITEMS: MoreRouteItem[] = [
  { label: "Smart Import", href: "/import", icon: UploadIcon },
  { label: "Practice Quiz", href: "/quiz", icon: PracticeQuizIcon },
  { label: "Memorize", href: "/memorize", icon: MemorizeIcon },
  { label: "Mistakes", href: "/mistakes", icon: MistakesIcon },
  { label: "Bookmarks", href: "/bookmarks", icon: BookmarksIcon },
];

const COARSE_POINTER_QUERY = "(pointer: coarse)";

function subscribeCoarsePointer(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia(COARSE_POINTER_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getCoarsePointerSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(COARSE_POINTER_QUERY).matches;
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    const type = (el as HTMLInputElement).type;
    if (
      tag === "INPUT" &&
      (type === "checkbox" ||
        type === "radio" ||
        type === "button" ||
        type === "submit" ||
        type === "range" ||
        type === "file")
    ) {
      return false;
    }
    return true;
  }
  return (el as HTMLElement).isContentEditable === true;
}

function isRouteMatch(pathname: string, href: string, exact = false): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function FloatingNavigationDock() {
  const pathname = usePathname();
  const { signOutClientCleanup } = useWorkspaceAuth();
  const { suppressed } = useFloatingDockState();

  const isCoarsePointer = React.useSyncExternalStore(
    subscribeCoarsePointer,
    getCoarsePointerSnapshot,
    () => false
  );

  // Keying More open state by pathname closes the menu automatically on navigation
  // without needing a cascading setState inside useEffect.
  const [moreOpenPath, setMoreOpenPath] = React.useState<string | null>(null);
  const moreOpen = moreOpenPath === pathname;

  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");
  const [signingOut, setSigningOut] = React.useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = React.useState(false);
  const [hasOpenModal, setHasOpenModal] = React.useState(false);
  const [keyboardOpen, setKeyboardOpen] = React.useState(false);

  const moreButtonRef = React.useRef<HTMLButtonElement>(null);
  const menuPanelRef = React.useRef<HTMLDivElement>(null);

  const closeMore = React.useCallback((restoreFocus = false) => {
    setMoreOpenPath(null);
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        moreButtonRef.current?.focus();
      });
    }
  }, []);

  const handleRouteLinkClick = React.useCallback(
    (href: string, exact = false) => {
      const changingRoute = !isRouteMatch(pathname, href, exact);
      if (changingRoute) {
        playSound("navTap");
      }
      if (moreOpen && changingRoute) {
        detachBackNavigationSentinels();
      }
      closeMore(false);
    },
    [moreOpen, pathname, closeMore]
  );

  const toggleMore = () => {
    setMoreOpenPath((prev) => (prev === pathname ? null : pathname));
  };

  // Detect any open modal dialog, alert dialog, image lightbox, or full-screen editor
  React.useEffect(() => {
    if (typeof document === "undefined") return;

    const checkModals = () => {
      const openDialog = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
      );
      setHasOpenModal(Boolean(openDialog));
    };

    checkModals();
    const observer = new MutationObserver(checkModals);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "data-scroll-locked"],
    });

    return () => observer.disconnect();
  }, []);

  // Detect soft virtual keyboard on Android (including adjustResize WebViews), iOS, and iPadOS
  // so the dock tucks away smoothly BEFORE the keyboard rises instead of riding on top of it.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const vv = window.visualViewport;

    const getViewportHeight = () =>
      Math.min(window.innerHeight, vv ? vv.height : window.innerHeight);

    const isTouchMobileViewport = () =>
      window.innerWidth < 1024 &&
      (typeof window.matchMedia !== "function" ||
        window.matchMedia("(pointer: coarse)").matches ||
        navigator.maxTouchPoints > 0);

    let baselineHeight = Math.max(
      window.innerHeight,
      vv ? vv.height : window.innerHeight
    );
    let wasShrunkByKeyboard = false;
    let blurTimer: number | null = null;

    const clearBlurTimer = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
    };

    const handleResize = () => {
      const currentHeight = getViewportHeight();
      const vvOverlayDelta = vv ? window.innerHeight - vv.height : 0;
      const focusedEditable = isEditableElement(document.activeElement);

      if (!focusedEditable) {
        baselineHeight = Math.max(baselineHeight, currentHeight);
        if (currentHeight >= baselineHeight - 60) {
          wasShrunkByKeyboard = false;
          setKeyboardOpen(false);
        }
        return;
      }

      const shrunkFromBaseline = baselineHeight - currentHeight > 120;
      const shrunkOverlay = vvOverlayDelta > 120;

      if (shrunkFromBaseline || shrunkOverlay) {
        wasShrunkByKeyboard = true;
        clearBlurTimer();
        setKeyboardOpen(true);
      } else if (wasShrunkByKeyboard && currentHeight >= baselineHeight - 60) {
        // User dismissed the Android keyboard via system hide button while input kept focus
        wasShrunkByKeyboard = false;
        setKeyboardOpen(false);
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      const target = (event.target as Element | null) ?? document.activeElement;
      if (!isEditableElement(target)) return;
      clearBlurTimer();

      const currentHeight = getViewportHeight();
      const vvOverlayDelta = vv ? window.innerHeight - vv.height : 0;
      const shrunk =
        baselineHeight - currentHeight > 120 || vvOverlayDelta > 120;

      if (isTouchMobileViewport() || shrunk) {
        setKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      clearBlurTimer();
      // Short debounce avoids flicker when moving directly from one text input to another
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (!isEditableElement(document.activeElement)) {
          wasShrunkByKeyboard = false;
          setKeyboardOpen(false);
        }
      }, 120);
    };

    const handleOrientationChange = () => {
      wasShrunkByKeyboard = false;
      baselineHeight = Math.max(
        window.innerHeight,
        vv ? vv.height : window.innerHeight
      );
      if (!isEditableElement(document.activeElement)) {
        setKeyboardOpen(false);
      }
    };

    vv?.addEventListener("resize", handleResize);
    window.addEventListener("resize", handleResize);
    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleFocusOut);
    window.addEventListener("orientationchange", handleOrientationChange);

    return () => {
      clearBlurTimer();
      vv?.removeEventListener("resize", handleResize);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
      window.removeEventListener("orientationchange", handleOrientationChange);
    };
  }, []);

  // Centralized dismissal for the expandable More menu (outside pointer/tap, Escape, focus-outside, conflict, route change, Back)
  const moreMenuInteractive =
    moreOpen && !(suppressed || hasOpenModal || legalOpen || keyboardOpen);

  useFloatingDismiss({
    open: moreMenuInteractive,
    refs: [menuPanelRef, moreButtonRef],
    onDismiss: (reason) => {
      closeMore(reason === "escape");
    },
  });

  useBackNavigationLayer(moreMenuInteractive, () => {
    closeMore(false);
    return "close";
  });

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const panel = menuPanelRef.current;
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])')
    );
    if (items.length === 0) return;

    const currentIdx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(currentIdx + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(currentIdx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleOpenLegal = (doc: LegalDocId) => {
    closeMore(false);
    setLegalDoc(doc);
    setLegalOpen(true);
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
      detachBackNavigationSentinels();
      closeMore(false);
      notifyInfo("Signed out", {
        description: "Cached content was cleared from this browser.",
      });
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

  const isMoreRouteActive =
    isRouteMatch(pathname, "/quiz") ||
    isRouteMatch(pathname, "/memorize") ||
    isRouteMatch(pathname, "/mistakes") ||
    isRouteMatch(pathname, "/bookmarks") ||
    isRouteMatch(pathname, "/settings") ||
    isRouteMatch(pathname, "/terms") ||
    isRouteMatch(pathname, "/privacy");

  const activePrimaryIndex = PRIMARY_DOCK_ITEMS.findIndex((item) =>
    isRouteMatch(pathname, item.href, item.matchExact)
  );

  // Indicator travels smoothly to More (index 4) when More is open or on a More route
  const activeSlotIndex = moreOpen
    ? 4
    : activePrimaryIndex >= 0
      ? activePrimaryIndex
      : 4;

  const isMoreVisuallyActive = moreOpen || isMoreRouteActive;
  const dockHidden = suppressed || hasOpenModal || legalOpen || keyboardOpen;
  const menuVisible = moreOpen && !dockHidden;

  return (
    <>
      {/* Subtle tap-outside dismissal scrim for the More menu (absorbs taps so background destructive actions aren't accidentally triggered) */}
      {menuVisible ? (
        <div
          aria-hidden="true"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            closeMore(false);
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            closeMore(false);
          }}
          className="fixed inset-0 z-30 bg-black/15 dark:bg-black/30 transition-opacity duration-150 lg:hidden"
        />
      ) : null}

      {/* Adaptive Floating Dock Region (Mobile, Tablet & iPad only; Desktop uses collapsible sidebar) */}
      <div
        data-folion-floating-dock="true"
        data-hidden={dockHidden ? "true" : "false"}
        aria-hidden={dockHidden || undefined}
        className={cn(
          "pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 transition-[opacity,transform] ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden",
          keyboardOpen ? "duration-150" : "duration-250",
          "bottom-[max(14px,env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px))] sm:bottom-[max(18px,env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px))]",
          dockHidden
            ? "translate-y-[calc(100%+32px)] opacity-0"
            : "translate-y-0 opacity-100"
        )}
      >
        <div className="relative w-full max-w-[344px] sm:max-w-[368px]">
          {/* Expandable More Menu anchored cleanly above the More icon */}
          <div
            ref={menuPanelRef}
            id="folion-more-menu"
            role="menu"
            aria-label="More workspace navigation"
            aria-hidden={!menuVisible}
            onKeyDown={handleMenuKeyDown}
            className={cn(
              "folio-dock-menu absolute bottom-[calc(100%+12px)] right-0 w-[min(248px,calc(100vw-24px))] max-h-[min(68dvh,456px)] overflow-y-auto rounded-[20px] border border-border/90 dark:border-white/[0.09] p-1.5 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.22)] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.68)] origin-bottom-right transition-[opacity,transform] will-change-[opacity,transform] motion-reduce:transition-none",
              menuVisible
                ? "pointer-events-auto duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] translate-y-0 scale-100 opacity-100"
                : "pointer-events-none duration-150 ease-in translate-y-2 scale-[0.96] opacity-0"
            )}
          >
            {/* Primary Study Destinations */}
            <div className="space-y-0.5">
              {MORE_STUDY_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isRouteMatch(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    data-requires-online={item.href === "/import" ? "" : undefined}
                    role="menuitem"
                    tabIndex={menuVisible ? 0 : -1}
                    aria-current={active ? "page" : undefined}
                    onClick={() => handleRouteLinkClick(item.href)}
                    className={cn(
                      "group flex min-h-[42px] w-full items-center justify-between gap-3 rounded-[13px] px-3 py-2 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-brand-soft text-brand-text"
                        : "text-foreground/85 hover:bg-surface-subtle hover:text-foreground"
                    )}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={cn(
                          "h-[18px] w-[18px] shrink-0 transition-colors",
                          active
                            ? "text-brand"
                            : "text-subtle-foreground group-hover:text-foreground"
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                      />
                    ) : null}
                  </Link>
                );
              })}
            </div>

            <div className="my-1.5 border-t border-border/75" role="separator" />

            {/* Account & Workspace Preferences */}
            <div className="space-y-0.5">
              <Link
                href="/settings"
                prefetch={false}
                role="menuitem"
                tabIndex={menuVisible ? 0 : -1}
                aria-current={isRouteMatch(pathname, "/settings") ? "page" : undefined}
                onClick={() => handleRouteLinkClick("/settings")}
                className={cn(
                  "group flex min-h-[42px] w-full items-center justify-between gap-3 rounded-[13px] px-3 py-2 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isRouteMatch(pathname, "/settings")
                    ? "bg-brand-soft text-brand-text"
                    : "text-foreground/85 hover:bg-surface-subtle hover:text-foreground"
                )}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <SettingsIcon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0 transition-colors",
                      isRouteMatch(pathname, "/settings")
                        ? "text-brand"
                        : "text-subtle-foreground group-hover:text-foreground"
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">Settings</span>
                </span>
                {isRouteMatch(pathname, "/settings") ? (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                  />
                ) : null}
              </Link>
            </div>

            <div className="my-1.5 border-t border-border/75" role="separator" />

            {/* Legal Documents */}
            <div className="space-y-0.5">
              <button
                type="button"
                role="menuitem"
                tabIndex={menuVisible ? 0 : -1}
                onClick={() => handleOpenLegal("terms")}
                className="group flex min-h-[42px] w-full items-center gap-3 rounded-[13px] px-3 py-2 text-left text-[13.5px] font-medium text-foreground/85 transition-colors duration-150 hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <LegalDocumentIcon
                  className="h-[18px] w-[18px] shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">Terms &amp; Conditions</span>
              </button>

              <button
                type="button"
                role="menuitem"
                tabIndex={menuVisible ? 0 : -1}
                onClick={() => handleOpenLegal("privacy")}
                className="group flex min-h-[42px] w-full items-center gap-3 rounded-[13px] px-3 py-2 text-left text-[13.5px] font-medium text-foreground/85 transition-colors duration-150 hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <PrivacyDocIcon
                  className="h-[18px] w-[18px] shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">Privacy Policy</span>
              </button>
            </div>

            <div className="my-1.5 border-t border-border/75" role="separator" />

            {/* Destructive Session Action */}
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              aria-busy={signingOut || undefined}
              tabIndex={menuVisible ? 0 : -1}
              onClick={() => {
                closeMore(false);
                setLogoutConfirmOpen(true);
              }}
              className="group flex min-h-[42px] w-full items-center gap-3 rounded-[13px] px-3 py-2 text-left text-[13.5px] font-medium text-destructive-text transition-colors duration-150 hover:bg-destructive-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:opacity-60"
            >
              {signingOut ? (
                <Loader2
                  className="h-[18px] w-[18px] shrink-0 animate-spin text-destructive-text"
                  aria-hidden="true"
                />
              ) : (
                <LogoutIcon
                  className="h-[18px] w-[18px] shrink-0 text-destructive-text"
                  aria-hidden="true"
                />
              )}
              <span className="truncate">
                {signingOut ? "Signing out..." : "Logout"}
              </span>
            </button>
          </div>

          {/* Floating Dock Bar */}
          <nav
            aria-label="Primary navigation"
            className={cn(
              "folio-dock-surface relative h-[60px] sm:h-[62px] w-full overflow-hidden rounded-[26px] border border-border/90 dark:border-white/[0.08] px-1.5 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.16),0_2px_8px_-2px_rgba(0,0,0,0.08)] dark:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.6),0_1px_0_0_rgba(255,255,255,0.06)_inset]",
              dockHidden ? "pointer-events-none" : "pointer-events-auto"
            )}
          >
            {/* Smoothly gliding active indicator track (ambient aura + sleek bottom accent bar) */}
            <div className="pointer-events-none absolute inset-y-0 inset-x-1.5">
              <div
                aria-hidden="true"
                style={{
                  transform: `translate3d(${activeSlotIndex * 100}%, 0, 0)`,
                }}
                className="relative flex h-full w-1/5 items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
              >
                {/* Soft non-boxy radial illumination behind active icon */}
                <span className="h-9 w-9 rounded-full bg-brand/14 dark:bg-brand/20 blur-[10px]" />
                {/* Refined active bar beneath the selected icon */}
                <span className="absolute bottom-[7px] h-[2.5px] w-5 rounded-full bg-brand transition-opacity duration-200" />
              </div>
            </div>

            {/* 5 Icon-Only Equal-Width Navigation Slots */}
            <div className="relative z-10 grid h-full grid-cols-5 items-center">
              {PRIMARY_DOCK_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  !moreOpen &&
                  isRouteMatch(pathname, item.href, item.matchExact);
                return (
                  <IconTooltip
                    key={item.id}
                    label={item.label}
                    side="top"
                    disabled={isCoarsePointer || dockHidden}
                  >
                    <Link
                      href={item.href}
                      prefetch={false}
                      tabIndex={dockHidden ? -1 : 0}
                      aria-label={item.label}
                      aria-current={active ? "page" : undefined}
                      onClick={() =>
                        handleRouteLinkClick(item.href, item.matchExact)
                      }
                      className="group flex h-full min-h-[48px] w-full items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <Icon
                        className={cn(
                          "h-[22px] w-[22px] transition-[color,transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-95",
                          active
                            ? "-translate-y-[1.5px] scale-[1.09] text-brand-text opacity-100"
                            : "translate-y-0 scale-100 text-subtle-foreground/85 opacity-85 group-hover:text-foreground group-hover:opacity-100"
                        )}
                        aria-hidden="true"
                      />
                    </Link>
                  </IconTooltip>
                );
              })}

              {/* 5th Slot: More Expandable Menu Trigger */}
              <IconTooltip
                label="More"
                side="top"
                disabled={isCoarsePointer || moreOpen || dockHidden}
              >
                <button
                  ref={moreButtonRef}
                  type="button"
                  tabIndex={dockHidden ? -1 : 0}
                  aria-label="More navigation options"
                  aria-haspopup="menu"
                  aria-expanded={menuVisible}
                  aria-controls="folion-more-menu"
                  onClick={toggleMore}
                  className="group flex h-full min-h-[48px] w-full items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                >
                  <MoreIcon
                    className={cn(
                      "h-[22px] w-[22px] transition-[color,transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-95",
                      isMoreVisuallyActive
                        ? "-translate-y-[1.5px] scale-[1.09] text-brand-text opacity-100"
                        : "translate-y-0 scale-100 text-subtle-foreground/85 opacity-85 group-hover:text-foreground group-hover:opacity-100"
                    )}
                    aria-hidden="true"
                  />
                </button>
              </IconTooltip>
            </div>
          </nav>
        </div>
      </div>

      {/* Legal Center Dialog launched seamlessly from More menu */}
      <LegalCenterDialog
        open={legalOpen}
        onOpenChange={setLegalOpen}
        initialDoc={legalDoc}
      />

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
        onConfirm={handleLogout}
      />
    </>
  );
}
