import type { User } from "@supabase/supabase-js";

const ALLOWED_REDIRECT_PREFIXES = [
  "/",
  "/subjects",
  "/reviewers",
  "/quiz",
  "/flashcards",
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

export function isUserEmailVerified(
  user: Pick<User, "email_confirmed_at"> | null | undefined
): boolean {
  return Boolean(user?.email_confirmed_at);
}
