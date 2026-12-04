"use server";

import { headers } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { hasSupabaseSecretKey } from "@/lib/supabase/env";
import {
  isUserEmailVerified,
  isUserSuspended,
} from "@/lib/supabase/auth-helpers";
import {
  getBrevoConfig,
  getMissingBrevoDeliveryVars,
  sendBrevoEmail,
} from "@/lib/email/brevo";
import {
  buildResetPasswordTemplate,
  buildVerifyEmailTemplate,
} from "@/lib/email/templates";
import { checkEmailRateLimit } from "@/lib/email/rate-limit";
import {
  forgotPasswordSchema,
  registerSchema,
} from "@/lib/validation/schemas";
import { LEGAL_VERSIONS } from "@/lib/legal/policies";

export interface AuthEmailActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  retryAfterSeconds?: number;
  provider?: "brevo";
}

const MAX_LOOKUP_PAGES = 10;
const LOOKUP_BATCH_SIZE = 500;

async function resolveServerSiteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (
    configured &&
    (configured.startsWith("https://") || configured.startsWith("http://"))
  ) {
    return configured.replace(/\/+$/, "");
  }

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") || "http";
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

async function findAuthUserByEmail(normalizedEmail: string): Promise<User | null> {
  const adminClient = createAdminSupabaseClient();

  for (let page = 1; page <= MAX_LOOKUP_PAGES; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: LOOKUP_BATCH_SIZE,
    });

    if (error) return null;

    const batch = data.users ?? [];
    const match = batch.find(
      (u) => u.email?.trim().toLowerCase() === normalizedEmail
    );
    if (match) return match;

    if (batch.length < LOOKUP_BATCH_SIZE) break;
  }

  return null;
}

function getBrevoDeliveryConfigError(): string | null {
  const missing = getMissingBrevoDeliveryVars({
    brevoApiKey: process.env.BREVO_API_KEY,
    brevoSenderEmail: process.env.BREVO_SENDER_EMAIL,
    hasSupabaseSecretKey: hasSupabaseSecretKey(),
  });

  if (missing.length === 0) return null;

  return `Brevo email delivery is required, but ${missing.join(", ")} ${
    missing.length === 1 ? "is" : "are"
  } not configured on the server.`;
}

function isDuplicateEmailError(message: string | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("already been registered") ||
    lower.includes("already exists") ||
    lower.includes("duplicate")
  );
}

/**
 * Registers a new user account and sends the verification email exclusively via
 * Brevo API v3 (using Supabase Auth Admin `generateLink` silently on the server so
 * password hashing and OTP verification stay secure without ever sending Supabase's
 * built-in email).
 */
export async function registerAccountAction(input: {
  email: string;
  password: string;
  confirmPassword: string;
  acceptedLegal: boolean;
}): Promise<AuthEmailActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Check your email format and password requirements.",
    };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const password = parsed.data.password;

  const rate = checkEmailRateLimit(`register:${email}`, {
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      error: "Too many registration attempts. Please wait before trying again.",
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  const configError = getBrevoDeliveryConfigError();
  const brevoConfig = getBrevoConfig();
  if (configError || !brevoConfig) {
    const message =
      configError ??
      "Brevo email delivery is required, but BREVO_API_KEY and BREVO_SENDER_EMAIL are not configured on the server.";
    console.error("[Auth/Brevo Register]", message);
    return { ok: false, error: message };
  }

  const siteUrl = await resolveServerSiteUrl();
  const adminClient = createAdminSupabaseClient();
  const acceptedAt = new Date().toISOString();
  const { data, error } = await adminClient.auth.admin.generateLink({
    type: "signup",
    email,
    password,
    options: {
      data: {
        legal_consent: {
          terms_version: LEGAL_VERSIONS.terms,
          privacy_version: LEGAL_VERSIONS.privacy,
          accepted_at: acceptedAt,
        },
      },
      redirectTo: `${siteUrl}/auth/confirm?type=signup`,
    },
  });

  if (error) {
    if (isDuplicateEmailError(error.message)) {
      // Prevent account enumeration: do not reveal whether the email is already registered.
      // If the existing account is unverified and not suspended, quietly resend a fresh verification link via Brevo.
      const existingUser = await findAuthUserByEmail(email);
      if (
        existingUser &&
        !isUserEmailVerified(existingUser) &&
        !isUserSuspended(existingUser)
      ) {
        const resendLink = await adminClient.auth.admin.generateLink({
          type: "magiclink",
          email,
          options: {
            redirectTo: `${siteUrl}/auth/confirm?type=magiclink`,
          },
        });
        const tokenHash = resendLink.data?.properties?.hashed_token;
        if (!resendLink.error && tokenHash) {
          const confirmUrl = `${siteUrl}/auth/confirm?token_hash=${encodeURIComponent(
            tokenHash
          )}&type=magiclink`;
          const template = buildVerifyEmailTemplate(confirmUrl);
          await sendBrevoEmail(
            {
              to: email,
              subject: template.subject,
              htmlContent: template.htmlContent,
              textContent: template.textContent,
              tags: ["folionz", "verify-email"],
            },
            brevoConfig
          );
        }
      }
      return { ok: true, provider: "brevo" };
    }

    console.error("[Auth/Brevo Register] generateLink error:", error.message);
    return {
      ok: false,
      error:
        "Unable to process registration right now. Check your email format and password requirements.",
    };
  }

  const tokenHash = data?.properties?.hashed_token;
  const createdUserId = data?.user?.id;
  if (!tokenHash || !createdUserId) {
    return {
      ok: false,
      error: "Unable to generate a verification link right now.",
    };
  }

  const confirmUrl = `${siteUrl}/auth/confirm?token_hash=${encodeURIComponent(
    tokenHash
  )}&type=signup`;
  const template = buildVerifyEmailTemplate(confirmUrl);

  const delivery = await sendBrevoEmail(
    {
      to: email,
      subject: template.subject,
      htmlContent: template.htmlContent,
      textContent: template.textContent,
      tags: ["folionz", "verify-email"],
    },
    brevoConfig
  );

  if (!delivery.ok) {
    console.error("[Auth/Brevo Register] Brevo delivery failed:", delivery.error);
    // Roll back the brand-new unverified user so they are not stranded without a verification email
    await adminClient.auth.admin.deleteUser(createdUserId, false);
    return {
      ok: false,
      error:
        "Could not send verification email via Brevo. Verify your Brevo API key and verified sender email, then try again.",
    };
  }

  return { ok: true, provider: "brevo" };
}

/**
 * Resends a verification email exclusively via Brevo API v3 strictly for existing,
 * unverified, non-suspended accounts. Never sends a link for already-verified accounts,
 * never enumerates account existence, and never falls back to Supabase's default mailer.
 */
export async function resendVerificationAction(input: {
  email: string;
}): Promise<AuthEmailActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const genericSuccess =
    "If an unverified account exists for this email, a fresh verification link has been sent.";

  const rate = checkEmailRateLimit(`resend:${email}`, {
    maxAttempts: 1,
    windowMs: 60 * 1000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      error:
        "Too many verification emails requested. Please wait before trying again.",
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  const configError = getBrevoDeliveryConfigError();
  const brevoConfig = getBrevoConfig();
  if (configError || !brevoConfig) {
    const message =
      configError ??
      "Brevo email delivery is required, but BREVO_API_KEY and BREVO_SENDER_EMAIL are not configured on the server.";
    console.error("[Auth/Brevo Resend]", message);
    return { ok: false, error: message };
  }

  const siteUrl = await resolveServerSiteUrl();
  const existingUser = await findAuthUserByEmail(email);

  // Strictly restrict resend links to existing, UNVERIFIED, non-suspended accounts
  if (
    !existingUser ||
    isUserEmailVerified(existingUser) ||
    isUserSuspended(existingUser)
  ) {
    return { ok: true, message: genericSuccess, provider: "brevo" };
  }

  const adminClient = createAdminSupabaseClient();
  const { data, error } = await adminClient.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: {
      redirectTo: `${siteUrl}/auth/confirm?type=magiclink`,
    },
  });

  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    console.error(
      "[Auth/Brevo Resend] generateLink error:",
      error?.message ?? "Missing hashed token"
    );
    return { ok: true, message: genericSuccess, provider: "brevo" };
  }

  const confirmUrl = `${siteUrl}/auth/confirm?token_hash=${encodeURIComponent(
    tokenHash
  )}&type=magiclink`;
  const template = buildVerifyEmailTemplate(confirmUrl);

  const delivery = await sendBrevoEmail(
    {
      to: email,
      subject: template.subject,
      htmlContent: template.htmlContent,
      textContent: template.textContent,
      tags: ["folionz", "verify-email"],
    },
    brevoConfig
  );

  if (!delivery.ok) {
    console.error("[Auth/Brevo Resend] Brevo delivery failed:", delivery.error);
    return {
      ok: false,
      error:
        "Could not send verification email via Brevo. Verify your Brevo configuration and try again.",
    };
  }

  return { ok: true, message: genericSuccess, provider: "brevo" };
}

/**
 * Generates a secure password recovery token on the server and delivers the reset
 * link exclusively through Brevo API v3. Always returns a non-enumerating message
 * and never falls back to Supabase's default mailer.
 */
export async function requestPasswordResetAction(input: {
  email: string;
}): Promise<AuthEmailActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const genericSuccess =
    "If an account exists for that email address, a password reset link has been sent.";

  const rate = checkEmailRateLimit(`recovery:${email}`, {
    maxAttempts: 1,
    windowMs: 60 * 1000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      error:
        "Too many reset requests. Please wait a minute before trying again.",
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  const configError = getBrevoDeliveryConfigError();
  const brevoConfig = getBrevoConfig();
  if (configError || !brevoConfig) {
    const message =
      configError ??
      "Brevo email delivery is required, but BREVO_API_KEY and BREVO_SENDER_EMAIL are not configured on the server.";
    console.error("[Auth/Brevo Recovery]", message);
    return { ok: false, error: message };
  }

  const siteUrl = await resolveServerSiteUrl();
  const adminClient = createAdminSupabaseClient();
  const { data, error } = await adminClient.auth.admin.generateLink({
    type: "recovery",
    email,
    options: {
      redirectTo: `${siteUrl}/auth/confirm?type=recovery`,
    },
  });

  // If account does not exist or is suspended, return generic success without sending email
  if (error || !data?.properties?.hashed_token || !data.user) {
    return { ok: true, message: genericSuccess, provider: "brevo" };
  }

  if (isUserSuspended(data.user)) {
    return { ok: true, message: genericSuccess, provider: "brevo" };
  }

  const resetUrl = `${siteUrl}/auth/confirm?token_hash=${encodeURIComponent(
    data.properties.hashed_token
  )}&type=recovery`;
  const template = buildResetPasswordTemplate(resetUrl);

  const delivery = await sendBrevoEmail(
    {
      to: email,
      subject: template.subject,
      htmlContent: template.htmlContent,
      textContent: template.textContent,
      tags: ["folionz", "password-reset"],
    },
    brevoConfig
  );

  if (!delivery.ok) {
    console.error(
      "[Auth/Brevo Recovery] Brevo delivery failed:",
      delivery.error
    );
    return {
      ok: false,
      error:
        "Could not send password reset email via Brevo. Verify your Brevo API key and verified sender email, then try again.",
    };
  }

  return { ok: true, message: genericSuccess, provider: "brevo" };
}
