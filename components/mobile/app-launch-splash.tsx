"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { prefersReducedMotion } from "@/lib/ui/motion";
import { playSound } from "@/lib/audio/sound-engine";

const SPLASH_SEEN_KEY = "folion:launch_splash_seen";
const SPLASH_LOGO_SIZE_PX = 120;
const MIN_PWA_SPLASH_MS = 780;
const REDUCED_MOTION_MIN_MS = 220;
const EXIT_TRANSITION_MS = 380;
const REDUCED_EXIT_MS = 180;
const MAX_FAILSAFE_MS = 5000;

type SplashWindow = Window & {
  __FOLION_SPLASH_START__?: number;
};

function findVisibleBrandMarkRect(): DOMRect | null {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }
  const nodes = document.querySelectorAll<HTMLElement>("[data-folion-brand-mark]");
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (
      rect.width >= 24 &&
      rect.height >= 24 &&
      rect.width <= 96 &&
      rect.bottom > 0 &&
      rect.top < window.innerHeight &&
      rect.right > 0 &&
      rect.left < window.innerWidth
    ) {
      return rect;
    }
  }
  return null;
}

/**
 * Refined 3-stage Folionz launch intro exclusively for installed iPhone/iPad
 * standalone PWAs (native Android uses an identical hardware-accelerated intro
 * in MainActivity.java before the WebView connects).
 *
 * Uses the exact complete official Folionz rounded-square purple logo asset
 * (`/icons/folionz-splash-logo.png`, locally precached in `sw.js` and preloaded
 * in `layout.tsx`) — never an isolated F symbol. Hidden via critical CSS on all
 * ordinary desktop and mobile browsers, and never replayed on warm returns.
 */
export function AppLaunchSplash() {
  const pathname = usePathname();
  const splashRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    if (root.dataset.folionPwaSplash !== "active") return;

    // If a standalone PWA momentarily landed on the marketing landing DOM before
    // redirecting to /login, keep the intro up until /login paints.
    if (pathname === "/" && document.getElementById("landing-main")) {
      return;
    }

    // Attempt Folionz's signature startup chime once per cold launch.
    // Strictly honors platform autoplay rules: if the browser/OS suspends audio
    // prior to a gesture, the intro proceeds silently with zero added delay.
    playSound("appIntro", {
      dedupeKey: "folionz-cold-launch-intro",
      dedupeWindowMs: 60_000,
      allowBeforeGesture: true,
    });

    let cancelled = false;
    let dismissTimer: number | null = null;
    let cleanupTimer: number | null = null;

    const finishDismiss = () => {
      if (cancelled) return;
      if (root.dataset.folionPwaSplash !== "active") return;

      const reduced = prefersReducedMotion();
      const el = splashRef.current;

      // Stage 3 — Coordinated handoff toward the rendered header BrandMark when visible
      if (el && !reduced) {
        const targetRect = findVisibleBrandMarkRect();
        if (targetRect) {
          const dx =
            targetRect.left + targetRect.width / 2 - window.innerWidth / 2;
          const dy =
            targetRect.top + targetRect.height / 2 - window.innerHeight / 2;
          const scale = Math.max(
            0.25,
            Math.min(0.85, targetRect.width / SPLASH_LOGO_SIZE_PX)
          );
          el.style.setProperty("--splash-exit-dx", `${dx.toFixed(1)}px`);
          el.style.setProperty("--splash-exit-dy", `${dy.toFixed(1)}px`);
          el.style.setProperty("--splash-exit-scale", scale.toFixed(3));
        }
      }

      root.dataset.folionPwaSplash = "exiting";
      try {
        window.sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
      } catch {
        // Ignore storage errors in private contexts
      }

      const exitMs = reduced ? REDUCED_EXIT_MS : EXIT_TRANSITION_MS;
      cleanupTimer = window.setTimeout(() => {
        delete root.dataset.folionPwaSplash;
      }, exitMs + 40);
    };

    const waitForReady = async () => {
      const waitSurface = new Promise<void>((resolve) => {
        const isReady = () =>
          Boolean(
            document.querySelector(
              "[data-folion-app-header], header.folio-app-header, main[data-folion-workspace-main], .folio-auth-grid, #offline-title"
            )
          );
        if (isReady()) {
          resolve();
          return;
        }
        const deadline = Date.now() + 3000;
        let raf = 0;
        const poll = () => {
          if (cancelled || isReady() || Date.now() >= deadline) {
            resolve();
            return;
          }
          raf = window.requestAnimationFrame(poll);
        };
        raf = window.requestAnimationFrame(poll);
        window.setTimeout(() => {
          if (raf) window.cancelAnimationFrame(raf);
          resolve();
        }, 3050);
      });

      const fontReady =
        typeof document.fonts?.ready?.then === "function"
          ? Promise.race([
              document.fonts.ready.catch(() => {}),
              new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
            ])
          : Promise.resolve();

      await Promise.all([fontReady, waitSurface]);
      if (cancelled) return;

      const startedAt =
        (window as SplashWindow).__FOLION_SPLASH_START__ ?? Date.now();
      const minDuration = prefersReducedMotion()
        ? REDUCED_MOTION_MIN_MS
        : MIN_PWA_SPLASH_MS;
      const remainingMs = Math.max(0, minDuration - (Date.now() - startedAt));

      // Wait for two painted frames so the login panel or workspace is composited underneath
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (cancelled) return;
          dismissTimer = window.setTimeout(finishDismiss, remainingMs);
        });
      });
    };

    void waitForReady();
    const failsafeTimer = window.setTimeout(finishDismiss, MAX_FAILSAFE_MS);

    return () => {
      cancelled = true;
      if (dismissTimer !== null) window.clearTimeout(dismissTimer);
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer);
      window.clearTimeout(failsafeTimer);
    };
  }, [pathname]);

  return (
    <div
      ref={splashRef}
      id="folion-pwa-splash"
      aria-hidden="true"
      className="folio-app-launch-splash"
    >
      <div className="folio-app-launch-stage">
        <div className="folio-app-launch-aura" />
        <div className="folio-app-launch-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/folionz-splash-logo.png"
            alt=""
            width={120}
            height={120}
            loading="eager"
            decoding="sync"
            className="folio-app-launch-logo"
          />
          <span className="folio-app-launch-sweep" />
        </div>
      </div>
    </div>
  );
}
