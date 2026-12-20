import { headers } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { hasSupabaseSecretKey } from "@/lib/supabase/env";
import {
  getMissingBrevoDeliveryVars,
  sendBrevoEmail,
  type BrevoConfig,
  type SendBrevoEmailResult,
} from "@/lib/email/brevo";
import {
  buildActivateAccountTemplate,
  buildVerifyEmailTemplate,
} from "@/lib/email/templates";

// Server-side helpers shared by sign-up, resend, and admin-created accounts.

const MAX_LOOKUP_PAGES = 10;
const LOOKUP_BATCH_SIZE = 500;

export async function resolveServerSiteUrl(): Promise<string> {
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

export async function findAuthUserByEmail(
  normalizedEmail: string
): Promise<User | null> {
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

export function getBrevoDeliveryConfigError(): string | null {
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

/** Emails the link and the code that confirm an address. */
export async function sendConfirmationEmail(params: {
  to: string;
  kind: "verify" | "activate";
  linkType: "signup" | "magiclink" | "invite";
  tokenHash: string;
  code: string;
  siteUrl: string;
  config?: BrevoConfig;
}): Promise<SendBrevoEmailResult> {
  const confirmUrl = `${params.siteUrl}/auth/confirm?token_hash=${encodeURIComponent(
    params.tokenHash
  )}&type=${params.linkType}`;
  const build =
    params.kind === "activate"
      ? buildActivateAccountTemplate
      : buildVerifyEmailTemplate;
  const template = build(confirmUrl, params.code);

  return sendBrevoEmail(
    {
      to: params.to,
      subject: template.subject,
      htmlContent: template.htmlContent,
      textContent: template.textContent,
      tags: [
        "folionz",
        params.kind === "activate" ? "activate-account" : "verify-email",
      ],
    },
    params.config
  );
}
