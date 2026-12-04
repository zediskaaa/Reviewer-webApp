"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { useTheme } from "@/components/providers/theme-provider";
import { triggerTopBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import {
  APP_SHELL_COOKIE,
  isInstalledAppShellClient,
} from "@/lib/routing/entry-policy";

const PRODUCTION_HOSTNAMES = new Set(["folionz.vercel.app"]);

function persistAppShellCookie(value: "android" | "pwa"): void {
  if (typeof document === "undefined") return;
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${APP_SHELL_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in restricted contexts
  }
}

/**
 * Coordinates native Android Capacitor capabilities (hardware/gesture Back,
 * StatusBar theming, Keyboard viewport metrics, Chrome Custom Tabs for external
 * links, deep-link routing, and SplashScreen dismissal) as well as standalone
 * iOS/iPadOS PWA shell cookie persistence.
 *
 * Zero-cost no-op on ordinary desktop and mobile web browsers.
 */
export function NativeAppBridge() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();
  const nativeSplashDismissedRef = React.useRef(false);

  // 1. Detect installed native Capacitor shell or standalone iOS/iPadOS PWA once on mount
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    if (Capacitor.isNativePlatform()) {
      (window as Window & { __FOLION_APP_SHELL__?: string }).__FOLION_APP_SHELL__ =
        "android";
      document.documentElement.dataset.folionShell = "android";
      persistAppShellCookie("android");
      return;
    }

    if (isInstalledAppShellClient()) {
      document.documentElement.dataset.folionShell = "pwa";
      persistAppShellCookie("pwa");
    }
  }, []);

  // 2. Sync Android native StatusBar & edge-to-edge inset container with Folionz's active theme
  React.useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
    let cancelled = false;
    const dark = resolvedTheme === "dark";

    const nativeBridge = (
      window as Window & {
        FolionNativeSplash?: { syncTheme?: (isDark: boolean) => void };
      }
    ).FolionNativeSplash;
    nativeBridge?.syncTheme?.(dark);

    void import("@capacitor/status-bar")
      .then(async ({ StatusBar, Style }) => {
        if (cancelled) return;
        await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
        await StatusBar.setStyle({
          style: dark ? Style.Dark : Style.Light,
        }).catch(() => {});
        await StatusBar.setBackgroundColor({
          color: dark ? "#0E0E11" : "#F2F2F2",
        }).catch(() => {});
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [resolvedTheme]);

  // 2b. Dismiss native Android slow-heartbeat launch overlay once login/workspace paints
  React.useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
    if (nativeSplashDismissedRef.current) return;

    let cancelled = false;
    const raf1 = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (cancelled || nativeSplashDismissedRef.current) return;
        if (pathname === "/" && document.getElementById("landing-main")) {
          return;
        }
        nativeSplashDismissedRef.current = true;
        const nativeSplashBridge = (
          window as Window & {
            FolionNativeSplash?: { dismiss?: () => void };
          }
        ).FolionNativeSplash;
        nativeSplashBridge?.dismiss?.();
        void import("@capacitor/splash-screen")
          .then(({ SplashScreen }) => {
            if (!cancelled) {
              void SplashScreen.hide({ fadeOutDuration: 180 }).catch(() => {});
            }
          })
          .catch(() => {});
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
    };
  }, [pathname]);

  // 3. Bind Android Back button, Keyboard, Deep Links & External Browser
  React.useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;

    let disposed = false;
    const cleanups: Array<() => void> = [];

    // Hardware & gesture Back button -> Folion's centralized LIFO BackNavigationStack
    void import("@capacitor/app")
      .then(async ({ App }) => {
        if (disposed) return;

        const backHandle = await App.addListener("backButton", ({ canGoBack }) => {
          // 1. Unwind topmost registered Folion modal / nested editor / More Formatting / Focus Mode / sheet
          if (triggerTopBackNavigationLayer()) {
            return;
          }

          // 2. Dismiss any open Radix dialog / alertdialog / popover that isn't on the stack
          const openLayer = document.querySelector<HTMLElement>(
            '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-radix-popper-content-wrapper]'
          );
          if (openLayer) {
            document.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "Escape",
                code: "Escape",
                bubbles: true,
                cancelable: true,
              })
            );
            return;
          }

          // 3. Navigate back in SPA history when not on root workspace/admin/login
          const path = window.location.pathname;
          const isRootLandingOrHome =
            path === "/" || path === "/login" || path === "/admin";
          if (canGoBack && !isRootLandingOrHome && window.history.length > 1) {
            window.history.back();
            return;
          }

          // 4. Minimize cleanly to Android home screen instead of killing the process
          void App.minimizeApp().catch(() => {});
        });

        const urlHandle = await App.addListener("appUrlOpen", ({ url }) => {
          try {
            const parsed = new URL(url);
            if (
              parsed.protocol === "https:" &&
              PRODUCTION_HOSTNAMES.has(parsed.hostname)
            ) {
              const target = `${parsed.pathname}${parsed.search}${parsed.hash}`;
              window.location.assign(target || "/");
            }
          } catch {
            // Ignore malformed external intents
          }
        });

        if (disposed) {
          void backHandle.remove();
          void urlHandle.remove();
        } else {
          cleanups.push(() => {
            void backHandle.remove();
            void urlHandle.remove();
          });
        }
      })
      .catch(() => {});

    // Keyboard visibility metrics + keep active rich-text cursor/input scrolled into view
    void import("@capacitor/keyboard")
      .then(async ({ Keyboard }) => {
        if (disposed) return;

        const showHandle = await Keyboard.addListener("keyboardWillShow", (info) => {
          document.documentElement.style.setProperty(
            "--folion-keyboard-height",
            `${Math.max(0, Math.round(info.keyboardHeight))}px`
          );
          document.documentElement.dataset.keyboardOpen = "true";

          window.requestAnimationFrame(() => {
            const activeEl = document.activeElement as HTMLElement | null;
            if (
              activeEl &&
              (activeEl.tagName === "INPUT" ||
                activeEl.tagName === "TEXTAREA" ||
                activeEl.isContentEditable)
            ) {
              activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
            }
          });
        });

        const hideHandle = await Keyboard.addListener("keyboardWillHide", () => {
          document.documentElement.style.setProperty(
            "--folion-keyboard-height",
            "0px"
          );
          delete document.documentElement.dataset.keyboardOpen;
        });

        if (disposed) {
          void showHandle.remove();
          void hideHandle.remove();
        } else {
          cleanups.push(() => {
            void showHandle.remove();
            void hideHandle.remove();
            document.documentElement.style.removeProperty(
              "--folion-keyboard-height"
            );
            delete document.documentElement.dataset.keyboardOpen;
          });
        }
      })
      .catch(() => {});

    // Open external https:// links outside folionz in Android Chrome Custom Tabs
    const handleExternalLinkClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("/")) return;

      try {
        const parsed = new URL(rawHref, window.location.href);
        if (
          (parsed.protocol === "https:" || parsed.protocol === "http:") &&
          parsed.origin !== window.location.origin
        ) {
          event.preventDefault();
          void import("@capacitor/browser")
            .then(({ Browser }) => Browser.open({ url: parsed.toString() }))
            .catch(() => {
              window.open(parsed.toString(), "_blank", "noopener,noreferrer");
            });
        }
      } catch {
        // Let mailto: or standard handlers proceed naturally
      }
    };

    document.addEventListener("click", handleExternalLinkClick, true);
    cleanups.push(() => {
      document.removeEventListener("click", handleExternalLinkClick, true);
    });

    return () => {
      disposed = true;
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, []);

  return null;
}
