import type { AuthError, User } from "@supabase/supabase-js";
import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * 400 days — maximum persistent cookie lifetime allowed by RFC 6265bis and
 * Chromium / Android WebView / Safari, ensuring Supabase auth cookies never
 * degrade into short-lived browser-session cookies that vanish on app restart.
 */
export const PERSISTENT_AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

/**
 * Unified first-party cookie options shared across browser, server, and proxy
 * Supabase clients so all auth writes share identical scope and persistence.
 */
export function getAuthCookieOptions(isSecure: boolean): CookieOptionsWithName {
  return {
    path: "/",
    sameSite: "lax",
    httpOnly: false,
    maxAge: PERSISTENT_AUTH_COOKIE_MAX_AGE,
    ...(isSecure ? { secure: true } : {}),
  };
}

/**
 * Returns true strictly for transient network / gateway / 5xx auth lookup
 * errors that are safe to retry once without ever masking revoked, suspended,
 * or missing sessions (400/401/403/AuthSessionMissingError).
 */
export function isRetryableAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    name?: unknown;
    status?: unknown;
    message?: unknown;
  };
  if (candidate.name === "AuthSessionMissingError") {
    return false;
  }
  if (candidate.name === "AuthRetryableFetchError") {
    return true;
  }
  if (
    typeof candidate.status === "number" &&
    (candidate.status === 0 || candidate.status >= 500)
  ) {
    return true;
  }
  if (
    candidate.name === "TypeError" &&
    typeof candidate.message === "string" &&
    /fetch|network|timeout|econnreset|etimedout/i.test(candidate.message)
  ) {
    return true;
  }
  return false;
}

export interface AuthGetUserLike {
  auth: {
    getUser: () => Promise<{
      data: { user: User | null };
      error: AuthError | null;
    }>;
  };
}

/**
 * Runs `supabase.auth.getUser()` with a single brief retry strictly on
 * retryable transient network/5xx errors so momentary Wi-Fi <-> cellular
 * handoffs or upstream blips do not falsely bounce signed-in users to `/login`.
 */
export async function getUserWithTransientRetry(
  supabase: AuthGetUserLike,
  retryDelayMs = 250
): Promise<{
  data: { user: User | null };
  error: AuthError | null;
}> {
  const first = await supabase.auth.getUser();
  if (first.data.user || !first.error || !isRetryableAuthError(first.error)) {
    return first;
  }

  if (retryDelayMs > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs));
  }

  return supabase.auth.getUser();
}
