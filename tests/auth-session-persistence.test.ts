import * as fs from "node:fs";
import * as path from "node:path";
import type { AuthError, User } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  PERSISTENT_AUTH_COOKIE_MAX_AGE,
  getAuthCookieOptions,
  getUserWithTransientRetry,
  isRetryableAuthError,
} from "@/lib/supabase/cookie-options";

const ROOT = process.cwd();

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("Persistent Supabase auth cookie options & transient retry helpers", () => {
  it("enforces 400-day persistent first-party cookie options on HTTPS and HTTP", () => {
    expect(PERSISTENT_AUTH_COOKIE_MAX_AGE).toBe(60 * 60 * 24 * 400);

    expect(getAuthCookieOptions(true)).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: false,
      maxAge: PERSISTENT_AUTH_COOKIE_MAX_AGE,
      secure: true,
    });

    const httpOpts = getAuthCookieOptions(false);
    expect(httpOpts).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: false,
      maxAge: PERSISTENT_AUTH_COOKIE_MAX_AGE,
    });
    expect("secure" in httpOpts).toBe(false);
  });

  it("classifies transient network/5xx auth errors as retryable while never masking invalid or missing sessions", () => {
    expect(
      isRetryableAuthError({ name: "AuthRetryableFetchError", status: 0 })
    ).toBe(true);
    expect(
      isRetryableAuthError({ name: "AuthApiError", status: 503 })
    ).toBe(true);
    expect(
      isRetryableAuthError({ name: "TypeError", message: "fetch failed" })
    ).toBe(true);

    expect(
      isRetryableAuthError({ name: "AuthSessionMissingError", status: 400 })
    ).toBe(false);
    expect(
      isRetryableAuthError({ name: "AuthApiError", status: 401 })
    ).toBe(false);
    expect(
      isRetryableAuthError({ name: "AuthApiError", status: 403 })
    ).toBe(false);
    expect(isRetryableAuthError(null)).toBe(false);
  });

  it("retries getUser once on transient fetch failure and recovers when the retry succeeds", async () => {
    const mockUser = { id: "user-123" } as User;
    const retryableErr = {
      name: "AuthRetryableFetchError",
      status: 503,
      message: "Service Unavailable",
    } as AuthError;

    const getUser = vi
      .fn()
      .mockResolvedValueOnce({ data: { user: null }, error: retryableErr })
      .mockResolvedValueOnce({ data: { user: mockUser }, error: null });

    const res = await getUserWithTransientRetry({ auth: { getUser } }, 0);
    expect(getUser).toHaveBeenCalledTimes(2);
    expect(res.data.user).toEqual(mockUser);
    expect(res.error).toBeNull();
  });

  it("fails fast without retrying when the session is genuinely missing or unauthorized", async () => {
    const missingErr = {
      name: "AuthSessionMissingError",
      status: 400,
      message: "Auth session missing!",
    } as AuthError;

    const getUser = vi
      .fn()
      .mockResolvedValueOnce({ data: { user: null }, error: missingErr });

    const res = await getUserWithTransientRetry({ auth: { getUser } }, 0);
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(res.data.user).toBeNull();
    expect(res.error).toEqual(missingErr);
  });
});

describe("End-to-end session persistence regression guards (Web, PWA, Android)", () => {
  it("applies unified persistent cookie options across browser, server, and proxy Supabase clients", () => {
    expect(readRepoFile("lib/supabase/client.ts")).toContain("getAuthCookieOptions");
    expect(readRepoFile("lib/supabase/server.ts")).toContain("getAuthCookieOptions");
    expect(readRepoFile("lib/supabase/proxy.ts")).toContain("getAuthCookieOptions");
  });

  it("prevents concurrent /api/* refresh-token storms in proxy.ts and uses transient retry", () => {
    const proxy = readRepoFile("lib/supabase/proxy.ts");
    const apiBypassIdx = proxy.indexOf('pathname.startsWith("/api/")');
    const getUserIdx = proxy.indexOf("getUserWithTransientRetry(supabase)");

    expect(apiBypassIdx).toBeGreaterThan(-1);
    expect(getUserIdx).toBeGreaterThan(-1);
    expect(apiBypassIdx).toBeLessThan(getUserIdx);
  });

  it("flushes Android WebView CookieManager on pause, stop, destroy, and JS bridge calls", () => {
    const mainActivity = readRepoFile(
      "android/app/src/main/java/app/folionz/android/MainActivity.java"
    );
    expect(mainActivity).toContain("public void onPause()");
    expect(mainActivity).toContain("public void onStop()");
    expect(mainActivity).toContain("flushWebViewCookies()");
    expect(mainActivity).toContain("public void flushCookies()");
  });

  it("keeps Supabase auto-refresh and native cookie flushing mounted in WorkspaceProvider, AdminShell, login, and image fetches", () => {
    expect(
      readRepoFile("components/providers/workspace-provider.tsx")
    ).toContain("useAuthSessionPersistence");
    expect(readRepoFile("components/admin/admin-shell.tsx")).toContain(
      "useAuthSessionPersistence"
    );

    const loginPage = readRepoFile("app/(auth)/login/page.tsx");
    expect(loginPage).toContain("flushNativeAuthCookies()");
    expect(loginPage).toContain("recoverExistingSession");

    const imageStorage = readRepoFile("lib/images/storage.ts");
    expect(imageStorage).toContain("createClient().auth.getSession()");
  });
});
