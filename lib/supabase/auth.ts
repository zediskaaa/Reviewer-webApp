import type { User } from "@supabase/supabase-js";
import { getUserWithTransientRetry } from "@/lib/supabase/cookie-options";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  isAdminRoutePath,
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
  resolveAuthenticatedDestination,
  sanitizeRedirectPath,
} from "@/lib/supabase/auth-helpers";
import {
  parseLegalConsent,
  type LegalConsentRecord,
} from "@/lib/legal/policies";

export {
  isAdminRoutePath,
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
  resolveAuthenticatedDestination,
  sanitizeRedirectPath,
};

export type SessionStatus =
  | "unauthenticated"
  | "suspended"
  | "unverified"
  | "verified";

export interface VerifiedAuthState {
  status: SessionStatus;
  user: User | null;
  userId: string | null;
  email: string | null;
  isAdmin: boolean;
  legalConsent: LegalConsentRecord | null;
}

/**
 * Performs a server-confirmed user lookup via `supabase.auth.getUser()`
 * so suspended, deleted, or revoked sessions are caught immediately.
 */
export async function getVerifiedAuthState(): Promise<VerifiedAuthState> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await getUserWithTransientRetry(supabase);

  if (error || !data.user) {
    return {
      status: "unauthenticated",
      user: null,
      userId: null,
      email: null,
      isAdmin: false,
      legalConsent: null,
    };
  }

  const user = data.user;
  const admin = isAdminUser(user);
  const legalConsent = parseLegalConsent(
    user.user_metadata as Record<string, unknown> | undefined
  );

  if (isUserSuspended(user)) {
    return {
      status: "suspended",
      user,
      userId: user.id,
      email: user.email ?? null,
      isAdmin: false,
      legalConsent,
    };
  }

  if (!isUserEmailVerified(user)) {
    return {
      status: "unverified",
      user,
      userId: user.id,
      email: user.email ?? null,
      isAdmin: false,
      legalConsent,
    };
  }

  return {
    status: "verified",
    user,
    userId: user.id,
    email: user.email ?? null,
    isAdmin: admin,
    legalConsent,
  };
}

export async function requireVerifiedUser(): Promise<{
  userId: string;
  email: string | null;
  isAdmin: boolean;
}> {
  const auth = await getVerifiedAuthState();
  if (auth.status === "suspended") {
    throw new Error("Your account has been suspended.");
  }
  if (auth.status === "unverified") {
    throw new Error("Please verify your email address before continuing.");
  }
  if (auth.status !== "verified" || !auth.userId) {
    throw new Error("Authentication required.");
  }
  return {
    userId: auth.userId,
    email: auth.email,
    isAdmin: auth.isAdmin,
  };
}

export async function requireWorkspaceUser(): Promise<{
  userId: string;
  email: string | null;
}> {
  const auth = await requireVerifiedUser();
  if (auth.isAdmin) {
    throw new Error("Administrator accounts do not have a study workspace.");
  }
  return { userId: auth.userId, email: auth.email };
}

export async function requireAdminUser(): Promise<{
  userId: string;
  email: string | null;
}> {
  const auth = await requireVerifiedUser();
  if (!auth.isAdmin) {
    throw new Error("Administrator access is required.");
  }
  return { userId: auth.userId, email: auth.email };
}
