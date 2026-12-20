import type { User } from "@supabase/supabase-js";

const ALLOWED_REDIRECT_PREFIXES = [
  "/",
  "/subjects",
  "/reviewers",
  "/quiz",
  "/flashcards",
  "/memorize",
  "/mistakes",
  "/bookmarks",
  "/settings",
  "/reset-password",
  "/terms",
  "/privacy",
  "/delete-account",
  "/admin",
] as const;

/**
 * Validates redirect targets strictly against an internal path allowlist
 * to prevent open redirect attacks (e.g., //evil.com, https://evil.com, backslash tricks).
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/"
): string {
  if (!candidate || typeof candidate !== "string") return fallback;
  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("://") ||
    /[\r\n\t]/.test(trimmed)
  ) {
    return fallback;
  }

  const pathname = trimmed.split("?")[0]?.split("#")[0] ?? "";
  const allowed = ALLOWED_REDIRECT_PREFIXES.some(
    (prefix) =>
      pathname === prefix ||
      (prefix !== "/" && pathname.startsWith(`${prefix}/`))
  );

  return allowed ? trimmed : fallback;
}

export function isAdminRoutePath(pathname: string): boolean {
  const cleanPath = pathname.split("?")[0]?.split("#")[0] ?? "";
  return cleanPath === "/admin" || cleanPath.startsWith("/admin/");
}

/**
 * Checks trusted server-managed app_metadata.role === 'admin'.
 * Never inspects user-editable user_metadata.
 */
export function isAdminUser(
  user: Pick<User, "app_metadata"> | Record<string, unknown> | null | undefined
): boolean {
  if (!user || typeof user !== "object") return false;
  const appMeta = (user as Record<string, unknown>).app_metadata;
  if (!appMeta || typeof appMeta !== "object") return false;
  return (appMeta as Record<string, unknown>).role === "admin";
}

/**
 * Resolves the post-authentication destination strictly by account role:
 * - Administrator accounts have no personal study workspace and always land in `/admin`.
 * - Standard user accounts land in the study workspace and never inside `/admin`.
 */
export function resolveAuthenticatedDestination(
  user: Pick<User, "app_metadata"> | Record<string, unknown> | null | undefined,
  requestedNext?: string | null
): string {
  if (isAdminUser(user)) {
    const safeAdminNext = sanitizeRedirectPath(requestedNext, "/admin");
    return isAdminRoutePath(safeAdminNext) ? safeAdminNext : "/admin";
  }

  const safeWorkspaceNext = sanitizeRedirectPath(requestedNext, "/");
  return isAdminRoutePath(safeWorkspaceNext) ? "/" : safeWorkspaceNext;
}

export function isUserSuspended(
  user:
    | {
        banned_until?: string | null;
        app_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  if (user.app_metadata?.suspended === true) return true;
  if (
    typeof user.banned_until === "string" &&
    user.banned_until.trim().length > 0
  ) {
    const until = Date.parse(user.banned_until);
    if (!Number.isNaN(until) && until > Date.now()) {
      return true;
    }
  }
  return false;
}

/** Where the owner of an administrator-created account sets their password. */
export const ACCOUNT_ACTIVATION_PATH = "/reset-password?activate=1";

/**
 * True until the owner of an administrator-created account has chosen a
 * password and accepted the terms.
 */
export function needsAccountActivation(
  user: Pick<User, "app_metadata" | "user_metadata"> | null | undefined
): boolean {
  return (
    !isAdminUser(user) && user?.user_metadata?.needs_activation === true
  );
}

export function isUserEmailVerified(
  user: Pick<User, "email_confirmed_at"> | null | undefined
): boolean {
  return Boolean(user?.email_confirmed_at);
}
