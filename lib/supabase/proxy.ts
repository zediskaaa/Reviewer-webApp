import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  getAuthCookieOptions,
  getUserWithTransientRetry,
} from "@/lib/supabase/cookie-options";
import { getSupabaseEnv } from "@/lib/supabase/env";
import {
  isAdminRoutePath,
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
  needsAccountActivation,
  ACCOUNT_ACTIVATION_PATH,
  resolveAuthenticatedDestination,
  sanitizeRedirectPath,
} from "@/lib/supabase/auth-helpers";
import {
  APP_SHELL_COOKIE,
  extractEntrySignalsFromRequest,
  resolveUnauthenticatedRootSurface,
} from "@/lib/routing/entry-policy";

const PUBLIC_UNAUTH_ROUTES = new Set([
  "/terms",
  "/privacy",
  "/delete-account",
  "/offline",
]);

const PUBLIC_AUTH_ROUTES = new Set([
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

function applyCookies(source: NextResponse, target: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}

function createNoStoreRedirect(
  source: NextResponse,
  targetUrl: URL
): NextResponse {
  const response = NextResponse.redirect(targetUrl);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return applyCookies(source, response);
}

export async function updateAppSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;

  // Allow auth confirmation, signout handlers, public legal/account-deletion/offline pages,
  // and API routes directly:
  // - Public download routes require no auth.
  // - Protected `/api/assets/*` routes enforce `requireApiVerifiedUser()` themselves.
  // Skipping duplicate `getUser()` here prevents parallel image/asset fetches from racing
  // to rotate the same refresh token and interleaving chunked auth cookies.
  if (
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/") ||
    PUBLIC_UNAUTH_ROUTES.has(pathname)
  ) {
    return supabaseResponse;
  }

  const { url, publishableKey } = getSupabaseEnv();
  const isSecure =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";

  const supabase = createServerClient(url, publishableKey, {
    cookieOptions: getAuthCookieOptions(isSecure),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
        Object.entries(headers).forEach(([key, value]) =>
          supabaseResponse.headers.set(key, value)
        );
      },
    },
  });

  // Server-confirmed user lookup immediately catches suspended or revoked sessions,
  // with a single retry on transient network/5xx blips so flaky mobile data never
  // falsely logs out a signed-in user.
  const {
    data: { user },
  } = await getUserWithTransientRetry(supabase);

  const isAuthPage = PUBLIC_AUTH_ROUTES.has(pathname);
  const isAdminRoute = isAdminRoutePath(pathname);

  // 1. Suspended user: revoke cookies and redirect
  if (user && isUserSuspended(user)) {
    await supabase.auth.signOut();
    if (pathname !== "/login") {
      const target = request.nextUrl.clone();
      target.pathname = "/login";
      target.search = "?error=suspended";
      return createNoStoreRedirect(supabaseResponse, target);
    }
    return supabaseResponse;
  }

  // 2. Unauthenticated visitor
  if (!user) {
    if (pathname === "/") {
      const entryDecision = resolveUnauthenticatedRootSurface(
        extractEntrySignalsFromRequest(request)
      );
      if (entryDecision.surface === "login") {
        const target = request.nextUrl.clone();
        target.pathname = "/login";
        target.search = "";
        const redirectResponse = createNoStoreRedirect(supabaseResponse, target);
        if (entryDecision.reason === "installed-pwa-start-url") {
          redirectResponse.cookies.set(APP_SHELL_COOKIE, "pwa", {
            path: "/",
            maxAge: 60 * 60 * 24 * 365,
            sameSite: "lax",
            secure: request.nextUrl.protocol === "https:",
          });
        }
        return redirectResponse;
      }
      return supabaseResponse;
    }

    if (isAuthPage) return supabaseResponse;

    const target = request.nextUrl.clone();
    target.pathname = "/login";
    target.search = "";
    const safeNext = sanitizeRedirectPath(
      `${pathname}${request.nextUrl.search}`,
      "/"
    );
    if (safeNext !== "/") {
      target.searchParams.set("next", safeNext);
    }
    return createNoStoreRedirect(supabaseResponse, target);
  }

  // 3. Authenticated but email NOT verified
  if (!isUserEmailVerified(user)) {
    if (pathname === "/verify-email" || pathname === "/login") {
      return supabaseResponse;
    }
    const target = request.nextUrl.clone();
    target.pathname = "/verify-email";
    target.search = "";
    if (user.email) {
      target.searchParams.set("email", user.email);
    }
    return createNoStoreRedirect(supabaseResponse, target);
  }

  // Account created by an administrator: its owner sets a password first
  if (needsAccountActivation(user)) {
    if (
      pathname === "/reset-password" &&
      request.nextUrl.searchParams.get("activate") === "1"
    ) {
      return supabaseResponse;
    }
    return createNoStoreRedirect(
      supabaseResponse,
      new URL(ACCOUNT_ACTIVATION_PATH, request.nextUrl)
    );
  }

  // 4. Verified user visiting login / register / forgot-password -> send to role home
  if (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/verify-email"
  ) {
    const requestedNext = request.nextUrl.searchParams.get("next");
    const destination = resolveAuthenticatedDestination(user, requestedNext);
    const target = request.nextUrl.clone();
    const [destPath, destQuery] = destination.split("?");
    target.pathname = destPath || (isAdminUser(user) ? "/admin" : "/");
    target.search = destQuery ? `?${destQuery}` : "";
    return createNoStoreRedirect(supabaseResponse, target);
  }

  // 5. Role-separated routes:
  //    - Standard users cannot enter `/admin` routes.
  //    - Administrator accounts have no personal study workspace and stay inside `/admin`.
  if (isAdminRoute && !isAdminUser(user)) {
    const target = request.nextUrl.clone();
    target.pathname = "/";
    target.search = "";
    return createNoStoreRedirect(supabaseResponse, target);
  }

  if (isAdminUser(user) && !isAdminRoute && pathname !== "/reset-password") {
    const target = request.nextUrl.clone();
    target.pathname = "/admin";
    target.search = "";
    return createNoStoreRedirect(supabaseResponse, target);
  }

  return supabaseResponse;
}
