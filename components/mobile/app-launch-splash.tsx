"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

const SPLASH_SEEN_KEY = "folion:launch_splash_seen";
const MIN_PWA_SPLASH_MS = 1050;
const EXIT_TRANSITION_MS = 460;
const MAX_FAILSAFE_MS = 4500;

const PAGE_1_BACK_PATH =
  "M 33 96 C 33 69 44 55 68 47.5 L 149 19 C 158 15.8 164 19.5 164 28.5 L 164 176 L 56 204 L 38 192.5 C 34.4 190 33 187.2 33 182.5 Z";
const PAGE_2_MID_PATH =
  "M 53 108 C 53 84 64 72 89 65.5 L 189 40.5 C 197.8 38.3 202 42.2 202 51 L 202 184 L 86 224 L 58 205.5 C 54.4 203.1 53 200.2 53 195.5 Z";
const PAGE_3_LOWER_LOBE_PATH =
  "M 132.5 161 C 136.5 156 143 153.5 151 152 L 188 145.5 C 194.2 144.4 197 147.8 197 154 L 197 168 C 197 183 186 192 164 195.5 L 143 199.5 C 138.2 200.5 135 202.5 132.5 206 Z";
const PAGE_3_FRONT_F_PATH =
  "M 84 136 C 84 108 96 95 124 89 L 211 69.5 C 218.5 67.8 222 71.2 222 79 L 222 108 C 222 119 214.5 125 202 127.4 L 166 133.5 C 144 137 133 144 133 164 L 133 206 L 97 231 C 89.2 236 84 231.5 84 222 Z";

type SplashWindow = Window & {
  __FOLION_SPLASH_START__?: number;
};

/**
 * Calm, luxury slow-heartbeat Folion launch overlay exclusively for installed
 * iPhone/iPad standalone PWAs (native Android uses an identical hardware-accelerated
 * overlay in MainActivity.java before the WebView even connects).
 *
 * Hidden via critical CSS (`display: none`) on all ordinary desktop and mobile
 * web browsers — zero visual impact outside installed standalone app launches.
 */
export function AppLaunchSplash() {
  const pathname = usePathname();
  const uid = React.useId().replace(/:/g, "");

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    if (root.dataset.folionPwaSplash !== "active") return;

    // If a standalone PWA landed momentarily on the marketing landing DOM before
    // redirecting to /login, keep the calm heartbeat up until /login paints.
    if (pathname === "/" && document.getElementById("landing-main")) {
      return;
    }

    let cancelled = false;
    let dismissTimer: number | null = null;
    let cleanupTimer: number | null = null;

    const finishDismiss = () => {
      if (cancelled) return;
      if (root.dataset.folionPwaSplash !== "active") return;

      root.dataset.folionPwaSplash = "exiting";
      try {
        window.sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
      } catch {
        // Ignore storage errors in private contexts
      }

      cleanupTimer = window.setTimeout(() => {
        delete root.dataset.folionPwaSplash;
      }, EXIT_TRANSITION_MS + 40);
    };

    const startedAt =
      (window as SplashWindow).__FOLION_SPLASH_START__ ?? Date.now();
    const remainingMs = Math.max(0, MIN_PWA_SPLASH_MS - (Date.now() - startedAt));

    // Wait for two painted frames so the login panel or workspace is fully composited underneath
    const raf1 = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        dismissTimer = window.setTimeout(finishDismiss, remainingMs);
      });
    });

    const failsafeTimer = window.setTimeout(finishDismiss, MAX_FAILSAFE_MS);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      if (dismissTimer !== null) window.clearTimeout(dismissTimer);
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer);
      window.clearTimeout(failsafeTimer);
    };
  }, [pathname]);

  return (
    <div
      id="folion-pwa-splash"
      aria-hidden="true"
      className="folio-app-launch-splash"
    >
      <div className="folio-app-launch-stage">
        <div className="folio-app-launch-aura" />
        <svg
          viewBox="0 0 256 256"
          className="folio-app-launch-emblem"
          focusable="false"
        >
          <defs>
            <linearGradient
              id={`${uid}-p1`}
              x1="15%"
              y1="10%"
              x2="78%"
              y2="92%"
            >
              <stop offset="0%" stopColor="#9d7af0" />
              <stop offset="52%" stopColor="#7d56df" />
              <stop offset="100%" stopColor="#5c36c4" />
            </linearGradient>
            <linearGradient
              id={`${uid}-p2`}
              x1="18%"
              y1="14%"
              x2="82%"
              y2="90%"
            >
              <stop offset="0%" stopColor="#c2a5fb" />
              <stop offset="54%" stopColor="#9a76ef" />
              <stop offset="100%" stopColor="#734cd8" />
            </linearGradient>
            <linearGradient
              id={`${uid}-lobe`}
              x1="12%"
              y1="14%"
              x2="88%"
              y2="88%"
            >
              <stop offset="0%" stopColor="#d9c1fc" />
              <stop offset="100%" stopColor="#bc9bf6" />
            </linearGradient>
            <linearGradient
              id={`${uid}-p3`}
              x1="20%"
              y1="16%"
              x2="78%"
              y2="94%"
            >
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="58%" stopColor="#f5effe" />
              <stop offset="100%" stopColor="#e6d8fc" />
            </linearGradient>
          </defs>
          <path d={PAGE_1_BACK_PATH} fill={`url(#${uid}-p1)`} />
          <path d={PAGE_2_MID_PATH} fill={`url(#${uid}-p2)`} />
          <path d={PAGE_3_LOWER_LOBE_PATH} fill={`url(#${uid}-lobe)`} />
          <path d={PAGE_3_FRONT_F_PATH} fill={`url(#${uid}-p3)`} />
        </svg>
      </div>
    </div>
  );
}
