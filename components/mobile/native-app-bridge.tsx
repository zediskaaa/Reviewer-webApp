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

function persistAppShellCookie(value: "android" | "ios" | "pwa"): void {
  if (typeof document === "undefined") return;
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${APP_SHELL_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in restricted contexts
  }
}

/**
 * Coordinates native Capacitor capabilities on Android and iOS (Android
 * hardware/gesture Back, status bar theming, Keyboard viewport metrics, in-app
 * browser for external links, deep-link routing, and splash dismissal) as well
 * as standalone iOS/iPadOS PWA shell cookie persistence.
 *
 * Zero-cost no-op on ordinary desktop and mobile web browsers.
 */
export function NativeAppBridge() {
  const { theme, resolvedTheme } = useTheme();
  const pathname = usePathname();
  const nativeSplashDismissedRef = React.useRef(false);

  // 1. Detect installed native Capacitor shell or standalone iOS/iPadOS PWA once on mount
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    if (Capacitor.isNativePlatform()) {
      const shell = Capacitor.getPlatform() === "ios" ? "ios" : "android";
      (window as Window & { __FOLION_APP_SHELL__?: string }).__FOLION_APP_SHELL__ =
        shell;
      document.documentElement.dataset.folionShell = shell;
      persistAppShellCookie(shell);
      return;
    }

    if (isInstalledAppShellClient()) {
      document.documentElement.dataset.folionShell = "pwa";
      persistAppShellCookie("pwa");
    }
  }, []);

  // 2. Sync native status bar, WebView background & persisted theme preference
  React.useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
    let cancelled = false;
    const dark = resolvedTheme === "dark";

    const nativeBridge = (
      window as Window & {
        FolionNativeSplash?: {
          syncTheme?: (isDark: boolean) => void;
          syncThemeWithPreference?: (isDark: boolean, preference: string) => void;
          hasNativeSafeInsets?: () => boolean;
        };
      }
    ).FolionNativeSplash;

    if (typeof nativeBridge?.syncThemeWithPreference === "function") {
      nativeBridge.syncThemeWithPreference(dark, theme);
    } else {
      nativeBridge?.syncTheme?.(dark);
    }

    // iOS draws the page edge to edge with env(safe-area-inset-*), and the
    // call above already styled the status bar.
    if (Capacitor.getPlatform() === "ios") return;

    const syncStatusBarAndSafeArea = async () => {
      try {
        const { StatusBar, Style } = await import("@capacitor/status-bar");
        if (cancelled) return;

        await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
        await StatusBar.setStyle({
          style: dark ? Style.Dark : Style.Light,
        }).catch(() => {});
        await StatusBar.setBackgroundColor({
          color: dark ? "#0A0A0A" : "#F4F2FB",
        }).catch(() => {});

        if (cancelled) return;

        // If native MainActivity already physically inset the WebView below the status
        // bar, keep the CSS fallback at 0px to guarantee zero double padding.
        if (nativeBridge?.hasNativeSafeInsets?.() === true) {
          document.documentElement.style.setProperty(
            "--folion-status-bar-inset-top",
            "0px"
          );
          return;
        }

        // Runtime safeguard for already-installed APKs or OEM Android 15/16 edge-to-edge
        // shells where the WebView spans behind the status bar: apply exact dp height via
        // CSS max() (which automatically deduplicates against env() / --safe-area-inset-top).
        const info = await StatusBar.getInfo().catch(() => null);
        if (cancelled) return;

        const statusBarDp =
          typeof info?.height === "number" && info.height > 0
            ? Math.round(info.height)
            : 0;
        const viewportSpanDiff =
          window.screen.height > 0 && window.innerHeight > 0
            ? window.screen.height - window.innerHeight
            : Infinity;
        const isFullScreenUnderStatusBar =
          Boolean(info?.overlays) ||
          (statusBarDp > 0 &&
            viewportSpanDiff < Math.max(12, statusBarDp * 0.6));

        document.documentElement.style.setProperty(
          "--folion-status-bar-inset-top",
          isFullScreenUnderStatusBar && statusBarDp > 0
            ? `${statusBarDp}px`
            : "0px"
        );
      } catch {
        // Ignore when StatusBar plugin is unavailable
      }
    };

    void syncStatusBarAndSafeArea();

    return () => {
      cancelled = true;
    };
  }, [theme, resolvedTheme]);

  // 2b. Coordinate native 3-stage intro dismissal once destination UI is fully painted
  React.useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
    if (nativeSplashDismissedRef.current) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;

    const findBrandTarget = (): {
      hasTarget: boolean;
      centerXRatio: number;
      centerYRatio: number;
      targetSizeDp: number;
    } => {
      const nodes = document.querySelectorAll<HTMLElement>("[data-folion-brand-mark]");
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (
          rect.width >= 24 &&
          rect.height >= 24 &&
          rect.width <= 96 &&
          rect.bottom > 0 &&
          rect.top < vh &&
          rect.right > 0 &&
          rect.left < vw
        ) {
          return {
            hasTarget: true,
            centerXRatio: (rect.left + rect.width / 2) / vw,
            centerYRatio: (rect.top + rect.height / 2) / vh,
            targetSizeDp: rect.width,
          };
        }
      }
      return {
        hasTarget: false,
        centerXRatio: 0.5,
        centerYRatio: 0.5,
        targetSizeDp: 0,
      };
    };

    const isDestinationSurfaceReady = (): boolean => {
      if (pathname === "/" && document.getElementById("landing-main")) {
        return false;
      }
      return Boolean(
        document.querySelector(
          "[data-folion-app-header], header.folio-app-header, .folio-auth-grid, #offline-title"
        ) ||
          (pathname !== "/" && pathname !== "/login" && document.querySelector("main"))
      );
    };

    const waitForDestinationSurface = (): Promise<void> => {
      if (isDestinationSurfaceReady()) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const deadline = Date.now() + 3500;
        let pollRaf = 0;
        const check = () => {
          if (cancelled || isDestinationSurfaceReady() || Date.now() >= deadline) {
            resolve();
            return;
          }
          pollRaf = window.requestAnimationFrame(check);
        };
        pollRaf = window.requestAnimationFrame(check);
        window.setTimeout(() => {
          if (pollRaf) window.cancelAnimationFrame(pollRaf);
          resolve();
        }, 3550);
      });
    };

    const signalNativeReady = async () => {
      if (pathname === "/" && document.getElementById("landing-main")) {
        return;
      }

      // Wait for fonts, initial document layout, AND the actual workspace/auth DOM surface
      // so the official Folionz logo stays visible until the destination UI is painted.
      const waitDocumentLoad =
        document.readyState === "complete"
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              const timer = window.setTimeout(() => {
                window.removeEventListener("load", onLoad);
                resolve();
              }, 900);
              const onLoad = () => {
                window.clearTimeout(timer);
                resolve();
              };
              window.addEventListener("load", onLoad, { once: true });
            });

      const waitFonts =
        typeof document.fonts?.ready?.then === "function"
          ? Promise.race([
              document.fonts.ready.catch(() => {}),
              new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
            ])
          : Promise.resolve();

      await Promise.all([waitDocumentLoad, waitFonts, waitForDestinationSurface()]);
      if (cancelled || nativeSplashDismissedRef.current) return;

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          if (cancelled || nativeSplashDismissedRef.current) return;
          if (pathname === "/" && document.getElementById("landing-main")) {
            return;
          }
          nativeSplashDismissedRef.current = true;

          const nativeSplashBridge = (
            window as Window & {
              FolionNativeSplash?: {
                dismiss?: () => void;
                dismissToTarget?: (
                  centerXRatio: number,
                  centerYRatio: number,
                  targetSizeDp: number,
                  hasTarget: boolean
                ) => void;
              };
            }
          ).FolionNativeSplash;

          const target = findBrandTarget();
          if (typeof nativeSplashBridge?.dismissToTarget === "function") {
            nativeSplashBridge.dismissToTarget(
              target.centerXRatio,
              target.centerYRatio,
              target.targetSizeDp,
              target.hasTarget
            );
          } else {
            nativeSplashBridge?.dismiss?.();
          }
        });
      });
    };

    void signalNativeReady();

    return () => {
      cancelled = true;
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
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

    // Open external https:// links in Chrome Custom Tabs (Android) or Safari View (iOS)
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
