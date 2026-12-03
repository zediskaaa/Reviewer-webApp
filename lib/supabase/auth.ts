import type { JwtPayload } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface AdminAuthResult {
  isAuthenticated: boolean;
  isAdmin: boolean;
  userId: string | null;
  email: string | null;
}

/**
 * Verifies administrator privileges strictly from trusted server-managed JWT `app_metadata`.
 * Never inspects editable `user_metadata` or client-supplied role flags.
 */
export function isAdminClaims(
  claims: JwtPayload | Record<string, unknown> | null | undefined
): boolean {
  if (!claims || typeof claims !== "object") return false;
  const appMeta = (claims as Record<string, unknown>).app_metadata;
  if (!appMeta || typeof appMeta !== "object") return false;
  return (appMeta as Record<string, unknown>).role === "admin";
}

export async function getAdminAuth(): Promise<AdminAuthResult> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims) {
    return {
      isAuthenticated: false,
      isAdmin: false,
      userId: null,
      email: null,
    };
  }

  const claims = data.claims as Record<string, unknown>;
  const admin = isAdminClaims(claims);

  return {
    isAuthenticated: true,
    isAdmin: admin,
    userId: typeof claims.sub === "string" ? claims.sub : null,
    email: typeof claims.email === "string" ? claims.email : null,
  };
}

export async function requireAdmin(): Promise<{ userId: string; email: string | null }> {
  const auth = await getAdminAuth();
  if (!auth.isAuthenticated || !auth.isAdmin || !auth.userId) {
    throw new Error("Unauthorized: Administrator access is required.");
  }
  return { userId: auth.userId, email: auth.email };
}
