import { sanitizeRedirectPath } from "@/lib/supabase/auth-helpers";

const AUTH_BOUNDARY_PATHS = new Set(["/login", "/verify-email"]);

/**
 * Validates internal navigation targets used across authentication boundaries
 * (sign-in to workspace, sign-out to `/login`, or unverified redirect to `/verify-email`).
 *
 * Accepts all workspace/admin paths allowed by `sanitizeRedirectPath` plus `/login`
 * and `/verify-email`, while blocking external URLs, protocol-relative URLs,
 * backslashes, and header/control characters.
 */
export function sanitizeAuthBoundaryTarget(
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
  if (AUTH_BOUNDARY_PATHS.has(pathname)) {
    return trimmed;
  }

  return sanitizeRedirectPath(trimmed, fallback);
}

export interface AuthNavigationLocationLike {
  replace: (url: string) => void;
  assign?: (url: string) => void;
}

/**
 * Performs a clean full-document navigation across authentication boundaries
 * (sign-in, sign-out, recovery sign-out).
 *
 * Using `location.replace` instead of chaining `router.replace()` + `router.refresh()`
 * prevents Next.js App Router segment/route prefetch cache collisions, middleware/proxy
 * 307 mismatch suspense deadlocks (`unresolvedThenable` blank white screens), and stale
 * client-side session caches while keeping the current page painted until the fresh
 * server-rendered response arrives.
 */
export function navigateAcrossAuthBoundary(
  destination: string,
  locationLike?: AuthNavigationLocationLike | null
): string {
  const safeTarget = sanitizeAuthBoundaryTarget(destination, "/");
  const targetLocation =
    locationLike ?? (typeof window !== "undefined" ? window.location : null);

  if (targetLocation) {
    if (typeof targetLocation.replace === "function") {
      targetLocation.replace(safeTarget);
    } else if (typeof targetLocation.assign === "function") {
      targetLocation.assign(safeTarget);
    }
  }

  return safeTarget;
}
