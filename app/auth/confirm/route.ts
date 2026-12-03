import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeRedirectPath } from "@/lib/supabase/auth-helpers";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "email",
  "signup",
  "recovery",
  "email_change",
]);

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
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (!error) {
      const target = request.nextUrl.clone();
      target.search = "";
      if (type === "recovery") {
        target.pathname = "/reset-password";
      } else {
        const safeNext = sanitizeRedirectPath(rawNext, "/");
        const [path, query] = safeNext.split("?");
        target.pathname = path || "/";
        target.search = query ? `?${query}` : "?verified=1";
      }
      return NextResponse.redirect(target);
    }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = request.nextUrl.clone();
      target.search = "";
      if (type === "recovery") {
        target.pathname = "/reset-password";
      } else {
        const safeNext = sanitizeRedirectPath(rawNext, "/");
        const [path, query] = safeNext.split("?");
        target.pathname = path || "/";
        target.search = query ? `?${query}` : "?verified=1";
      }
      return NextResponse.redirect(target);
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
  return NextResponse.redirect(errorTarget);
}
