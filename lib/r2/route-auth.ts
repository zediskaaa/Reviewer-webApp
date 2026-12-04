import { NextResponse } from "next/server";
import { getVerifiedAuthState } from "@/lib/supabase/auth";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

export function jsonNoStore(
  body: unknown,
  init?: { status?: number; headers?: Record<string, string> }
) {
  return NextResponse.json(body, {
    status: init?.status ?? 200,
    headers: {
      ...PRIVATE_NO_STORE_HEADERS,
      ...(init?.headers ?? {}),
    },
  });
}

export async function requireApiVerifiedUser(): Promise<
  | { ok: true; userId: string; email: string | null; isAdmin: boolean }
  | { ok: false; response: NextResponse }
> {
  const auth = await getVerifiedAuthState();
  if (auth.status === "suspended") {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Your account has been suspended." },
        { status: 403 }
      ),
    };
  }
  if (auth.status === "unverified") {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Please verify your email address before managing files." },
        { status: 403 }
      ),
    };
  }
  if (auth.status !== "verified" || !auth.userId) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }
  if (auth.isAdmin) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Administrator accounts do not have a study workspace." },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    userId: auth.userId,
    email: auth.email,
    isAdmin: false,
  };
}
