"use client";

/**
 * Forces Android WebView's Chromium CookieManager to persist in-memory auth
 * cookies to SQLite immediately so swiping away or background-killing the app
 * right after sign-in or refresh-token rotation never drops or desynchronizes
 * the session.
 *
 * Safe zero-cost no-op on desktop browsers, mobile browsers, and PWAs.
 */
export function flushNativeAuthCookies(): void {
  if (typeof window === "undefined") return;
  try {
    const bridge = (
      window as Window & {
        FolionNativeSplash?: {
          flushCookies?: () => void;
        };
      }
    ).FolionNativeSplash;
    bridge?.flushCookies?.();
  } catch {
    // Ignore in restricted WebView contexts
  }
}
