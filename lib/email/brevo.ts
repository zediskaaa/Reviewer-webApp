export interface BrevoConfig {
  apiKey: string;
  senderEmail: string;
  senderName: string;
}

export interface SendBrevoEmailInput {
  to: string;
  subject: string;
  htmlContent: string;
  textContent: string;
  tags?: string[];
}

export type SendBrevoEmailResult =
  | { ok: true; messageId: string | null }
  | { ok: false; error: string; statusCode?: number };

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const BREVO_TIMEOUT_MS = 10_000;

export function hasBrevoApiKey(): boolean {
  if (typeof window !== "undefined") return false;
  return Boolean(process.env.BREVO_API_KEY?.trim());
}

/**
 * Lists any server environment variables still required for strict Brevo-only
 * auth email delivery (zero fallback to Supabase's built-in mailer).
 */
export function getMissingBrevoDeliveryVars(env: {
  brevoApiKey?: string;
  brevoSenderEmail?: string;
  hasSupabaseSecretKey: boolean;
}): string[] {
  const missing: string[] = [];
  if (!env.brevoApiKey?.trim()) missing.push("BREVO_API_KEY");
  if (!env.brevoSenderEmail?.trim()) missing.push("BREVO_SENDER_EMAIL");
  if (!env.hasSupabaseSecretKey) missing.push("SUPABASE_SECRET_KEY");
  return missing;
}

export function getBrevoConfig(): BrevoConfig | null {
  if (typeof window !== "undefined") {
    throw new Error("Brevo configuration is strictly server-only.");
  }

  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "folionz";

  if (!apiKey || !senderEmail) {
    return null;
  }

  return { apiKey, senderEmail, senderName };
}

/**
 * Sends a transactional email directly via Brevo REST API v3.
 * Strictly server-only; never exposes BREVO_API_KEY to browser bundles.
 */
export async function sendBrevoEmail(
  input: SendBrevoEmailInput,
  configOverride?: BrevoConfig
): Promise<SendBrevoEmailResult> {
  if (typeof window !== "undefined") {
    throw new Error("sendBrevoEmail must only be executed on the server.");
  }

  const config = configOverride ?? getBrevoConfig();
  if (!config) {
    return {
      ok: false,
      error:
        "Brevo email is not fully configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL in your server environment.",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), BREVO_TIMEOUT_MS);

  try {
    const response = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": config.apiKey,
      },
      body: JSON.stringify({
        sender: {
          name: config.senderName,
          email: config.senderEmail,
        },
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.htmlContent,
        textContent: input.textContent,
        ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
      }),
      signal: controller.signal,
    });

    const rawBody = await response.text();
    let parsed: { messageId?: string; message?: string; code?: string } | null =
      null;
    try {
      parsed = rawBody
        ? (JSON.parse(rawBody) as {
            messageId?: string;
            message?: string;
            code?: string;
          })
        : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const detail =
        parsed?.message ||
        parsed?.code ||
        `Brevo API responded with HTTP ${response.status}`;
      return {
        ok: false,
        error: detail,
        statusCode: response.status,
      };
    }

    return {
      ok: true,
      messageId: parsed?.messageId ?? null,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "Brevo email request timed out."
        : err instanceof Error
          ? err.message
          : "Network error while contacting Brevo.";
    return { ok: false, error: message };
  } finally {
    clearTimeout(timeoutId);
  }
}
