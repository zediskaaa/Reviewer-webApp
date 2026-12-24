import type { NextRequest } from "next/server";

/**
 * Header and cookie names reserved for future installed mobile / native app shells
 * (e.g., Capacitor, WebView, iOS/Android wrapper) so they can bypass the marketing
 * landing page deterministically without relying on fragile User-Agent sniffing.
 */
export const APP_SHELL_HEADER = "x-folion-app-shell";
export const APP_SHELL_COOKIE = "folion_app_shell";
export const FOLION_ANDROID_UA_TOKEN = "FolionAndroidApp";
export const FOLION_IOS_UA_TOKEN = "FolionIosApp";
export const PWA_START_SOURCE_PARAM = "pwa";

export type RootEntrySurface = "landing" | "login";

export type RootEntryReason =
  | "native-app-shell-header"
  | "native-app-shell-cookie"
  | "native-app-shell-ua"
  | "installed-pwa-start-url"
  | "web-browser";

export interface RootEntrySignals {
  /** Explicit signal injected by a native or installed mobile app shell. */
  appShellHeader?: string | null;
  /** Persistent cookie set by the installed Android/iOS app or standalone PWA. */
  appShellCookie?: string | null;
  /** Launch query parameter (`?source=pwa`) from the installed PWA manifest start_url. */
  sourceParam?: string | null;
  /** Structured Chromium Client Hint (`?1` for mobile handheld, `?0` for desktop/tablet). */
  secChUaMobile?: string | null;
  /** Request User-Agent string (used solely to detect Folion's native app shell tokens). */
  userAgent?: string | null;
}

export interface RootEntryDecision {
  surface: RootEntrySurface;
  reason: RootEntryReason;
}

const DISABLED_SHELL_VALUES = new Set(["", "0", "false", "no", "browser", "web"]);

function isTruthyAppShellSignal(value: string | null | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return !DISABLED_SHELL_VALUES.has(normalized);
}

/**
 * Determines whether an unauthenticated request to `/` should render the public
 * responsive landing page or bypass straight to `/login`.
 *
 * Only installed app shells bypass the landing page:
 * 1. Explicit native app-shell header (`x-folion-app-shell`)
 * 2. Explicit installed app-shell cookie (`folion_app_shell=android|ios|pwa`)
 * 3. Installed Capacitor app User-Agent (`FolionAndroidApp` or `FolionIosApp`)
 * 4. Installed iPhone/iPad PWA launch URL (`/?source=pwa`)
 * 5. All ordinary web browsers (mobile phones, tablets, iPads, desktops, crawlers)
 *    receive the responsive public landing page so visitors without the app can
 *    explore Folion, download the Android APK, or follow the iPhone/iPad PWA guide.
 */
export function resolveUnauthenticatedRootSurface(
  signals: RootEntrySignals
): RootEntryDecision {
  if (isTruthyAppShellSignal(signals.appShellHeader)) {
    return { surface: "login", reason: "native-app-shell-header" };
  }

  if (isTruthyAppShellSignal(signals.appShellCookie)) {
    return { surface: "login", reason: "native-app-shell-cookie" };
  }

  const ua = signals.userAgent ?? "";
  if (
    ua.includes(FOLION_ANDROID_UA_TOKEN) ||
    ua.includes(FOLION_IOS_UA_TOKEN)
  ) {
    return { surface: "login", reason: "native-app-shell-ua" };
  }

  if (signals.sourceParam?.trim().toLowerCase() === PWA_START_SOURCE_PARAM) {
    return { surface: "login", reason: "installed-pwa-start-url" };
  }

  return { surface: "landing", reason: "web-browser" };
}

export function extractEntrySignalsFromHeaders(
  headersLike: { get(name: string): string | null },
  appShellCookie?: string | null,
  sourceParam?: string | null
): RootEntrySignals {
  return {
    appShellHeader: headersLike.get(APP_SHELL_HEADER),
    appShellCookie: appShellCookie ?? null,
    sourceParam: sourceParam ?? null,
    secChUaMobile: headersLike.get("sec-ch-ua-mobile"),
    userAgent: headersLike.get("user-agent"),
  };
}

export function extractEntrySignalsFromRequest(
  request: NextRequest
): RootEntrySignals {
  return extractEntrySignalsFromHeaders(
    request.headers,
    request.cookies.get(APP_SHELL_COOKIE)?.value ?? null,
    request.nextUrl.searchParams.get("source")
  );
}

/**
 * Client-side runtime check for installed standalone PWA or future native bridge
 * globals so installed mobile shells bypass the landing page without relying on UA.
 */
export function isInstalledAppShellClient(): boolean {
  if (typeof window === "undefined") return false;

  const globalWindow = window as Window & {
    __FOLION_APP_SHELL__?: boolean | string;
    Capacitor?: { isNativePlatform?: () => boolean };
  };

  if (
    Boolean(globalWindow.__FOLION_APP_SHELL__) ||
    Boolean(globalWindow.Capacitor?.isNativePlatform?.())
  ) {
    return true;
  }

  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) {
    return true;
  }

  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  ) {
    return true;
  }

  return false;
}
