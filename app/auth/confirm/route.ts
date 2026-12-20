import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ACCOUNT_ACTIVATION_PATH,
  isAdminUser,
  isUserSuspended,
  needsAccountActivation,
  resolveAuthenticatedDestination,
} from "@/lib/supabase/auth-helpers";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "email",
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
]);

function redirectNoStore(target: URL): NextResponse {
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");

  const type =
    rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)
      ? (rawType as EmailOtpType)
      : null;

  const supabase = await createServerSupabaseClient();

  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (!error) {
      if (isUserSuspended(data.user)) {
        await supabase.auth.signOut();
        const suspendedTarget = request.nextUrl.clone();
        suspendedTarget.pathname = "/login";
        suspendedTarget.search = "?error=suspended";
        return redirectNoStore(suspendedTarget);
      }

      const target = request.nextUrl.clone();
      target.search = "";
      if (type === "recovery") {
        target.pathname = "/reset-password";
      } else {
        const destination = needsAccountActivation(data.user)
          ? ACCOUNT_ACTIVATION_PATH
          : resolveAuthenticatedDestination(data.user, rawNext);
        const [path, query] = destination.split("?");
        target.pathname = path || (isAdminUser(data.user) ? "/admin" : "/");
        target.search = query
          ? `?${query}`
          : isAdminUser(data.user)
            ? ""
            : "?verified=1";
      }
      return redirectNoStore(target);
    }
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (isUserSuspended(data.user)) {
        await supabase.auth.signOut();
        const suspendedTarget = request.nextUrl.clone();
        suspendedTarget.pathname = "/login";
        suspendedTarget.search = "?error=suspended";
        return redirectNoStore(suspendedTarget);
      }

      const target = request.nextUrl.clone();
      target.search = "";
      if (type === "recovery") {
        target.pathname = "/reset-password";
      } else {
        const destination = needsAccountActivation(data.user)
          ? ACCOUNT_ACTIVATION_PATH
          : resolveAuthenticatedDestination(data.user, rawNext);
        const [path, query] = destination.split("?");
        target.pathname = path || (isAdminUser(data.user) ? "/admin" : "/");
        target.search = query
          ? `?${query}`
          : isAdminUser(data.user)
            ? ""
            : "?verified=1";
      }
      return redirectNoStore(target);
    }
  }

  // Handle expired or invalid confirmation / recovery links gracefully
  const errorTarget = request.nextUrl.clone();
  errorTarget.search = "";
  if (type === "recovery") {
    errorTarget.pathname = "/forgot-password";
    errorTarget.searchParams.set("error", "invalid_or_expired");
  } else {
    errorTarget.pathname = "/verify-email";
    errorTarget.searchParams.set("error", "invalid_or_expired");
  }
  return redirectNoStore(errorTarget);
}
