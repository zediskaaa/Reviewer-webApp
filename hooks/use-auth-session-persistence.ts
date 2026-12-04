"use client";

import * as React from "react";
import { Capacitor } from "@capacitor/core";
import type { AuthChangeEvent } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { flushNativeAuthCookies } from "@/lib/mobile/native-cookies";

const PERSIST_ON_EVENTS = new Set<AuthChangeEvent>([
  "INITIAL_SESSION",
  "SIGNED_IN",
  "SIGNED_OUT",
  "TOKEN_REFRESHED",
  "USER_UPDATED",
]);

/**
 * Keeps the authenticated Supabase browser session fresh and persisted across
 * long client-side study sessions (where IndexedDB cache serves content with
 * zero Supabase queries), mobile network switches, and Android WebView restarts.
 *
 * - Eagerly initializes the singleton Supabase browser client so GoTrue's
 *   Web-Locked `autoRefreshToken` ticker stays active.
 * - Immediately flushes Chromium WebView cookies to Android SQLite on mount
 *   (capturing any `Set-Cookie` rotation performed by `proxy.ts`), on every
 *   token refresh/sign-in event, and whenever the app moves to background.
 * - Restarts auto-refresh when regaining connectivity (`online`) or returning
 *   to foreground in Capacitor Android (`appStateChange`), preventing stale
 *   access-token races on the next navigation.
 */
export function useAuthSessionPersistence(enabled = true): void {
  React.useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const supabase = createClient();
    let disposed = false;
    let removeAppStateListener: (() => void) | null = null;

    // Persist any auth cookies written server-side by proxy.ts during cold launch
    flushNativeAuthCookies();

    if (document.visibilityState === "visible") {
      void supabase.auth.startAutoRefresh().catch(() => {});
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: AuthChangeEvent) => {
      if (PERSIST_ON_EVENTS.has(event)) {
        flushNativeAuthCookies();
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushNativeAuthCookies();
      }
    };

    const handlePageHide = () => {
      flushNativeAuthCookies();
    };

    const handleOnline = () => {
      if (document.visibilityState === "visible") {
        void supabase.auth.startAutoRefresh().catch(() => {});
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("online", handleOnline);

    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/app")
        .then(async ({ App }) => {
          if (disposed) return;
          const handle = await App.addListener("appStateChange", ({ isActive }) => {
            if (isActive) {
              void supabase.auth.startAutoRefresh().catch(() => {});
            } else {
              flushNativeAuthCookies();
            }
          });
          if (disposed) {
            void handle.remove();
          } else {
            removeAppStateListener = () => {
              void handle.remove();
            };
          }
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("online", handleOnline);
      removeAppStateListener?.();
    };
  }, [enabled]);
}
