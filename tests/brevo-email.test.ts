import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getMissingBrevoDeliveryVars,
  sendBrevoEmail,
} from "@/lib/email/brevo";
import {
  buildActivateAccountTemplate,
  buildResetPasswordTemplate,
  buildVerifyEmailTemplate,
} from "@/lib/email/templates";
import {
  checkEmailRateLimit,
  resetEmailRateLimits,
} from "@/lib/email/rate-limit";

describe("Brevo email templates", () => {
  it("renders verify email and password reset HTML + plain text with escaped URLs", () => {
    const confirmUrl =
      'https://folion.example/auth/confirm?token_hash=abc123&type=signup&x="quote"';
    const verify = buildVerifyEmailTemplate(confirmUrl, "482913");

    expect(verify.subject).toContain("Verify your email");
    expect(verify.subject).toContain("folionz");
    expect(verify.htmlContent).toContain("Verify your email address");
    expect(verify.htmlContent).not.toContain("folion<span style=\"color:#7357F6;\">.</span>");
    expect(verify.htmlContent).toContain("folion<span style=\"color:#7357F6;\">z</span>");
    expect(verify.htmlContent).toContain(
      "https://folion.example/auth/confirm?token_hash=abc123&amp;type=signup&amp;x=&quot;quote&quot;"
    );
    expect(verify.textContent).toContain(confirmUrl);

    const resetUrl =
      "https://folion.example/auth/confirm?token_hash=rec999&type=recovery";
    const reset = buildResetPasswordTemplate(resetUrl);

    expect(reset.subject).toContain("Reset your password");
    expect(reset.htmlContent).toContain("Reset your password");
    expect(reset.htmlContent).toContain(
      "https://folion.example/auth/confirm?token_hash=rec999&amp;type=recovery"
    );
    expect(reset.textContent).toContain(resetUrl);

    const activate = buildActivateAccountTemplate(confirmUrl, "482913");
    for (const email of [verify, activate]) {
      expect(email.htmlContent).toContain("482913");
      expect(email.textContent).toContain("482913");
      expect(email.htmlContent).toContain("https://folion.example/verify-email");
    }
    // Brevo rewrites linked addresses to a tracking domain, so none are linked
    for (const email of [verify, activate, reset]) {
      expect(email.htmlContent).not.toMatch(/<a\s/i);
    }
  });
});

describe("Brevo REST API v3 client", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("sends POST /v3/smtp/email with exact api-key header and returns messageId", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messageId: "<msg-123@brevo>" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      })
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const result = await sendBrevoEmail(
      {
        to: "student@example.com",
        subject: "Verify your email address — folionz",
        htmlContent: "<p>Verify</p>",
        textContent: "Verify",
        tags: ["folionz", "verify-email"],
      },
      {
        apiKey: "xkeysib-test-key",
        senderEmail: "no-reply@folionz.example",
        senderName: "folionz",
      }
    );

    expect(result).toEqual({ ok: true, messageId: "<msg-123@brevo>" });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      "api-key": "xkeysib-test-key",
      "content-type": "application/json",
    });

    const body = JSON.parse(String(init.body));
    expect(body.sender).toEqual({
      name: "folionz",
      email: "no-reply@folionz.example",
    });
    expect(body.to).toEqual([{ email: "student@example.com" }]);
    expect(body.tags).toEqual(["folionz", "verify-email"]);
  });

  it("surfaces Brevo API errors cleanly without throwing", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "unauthorized",
          message: "Key not found",
        }),
        { status: 401 }
      )
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const result = await sendBrevoEmail(
      {
        to: "student@example.com",
        subject: "Reset your password — folionz",
        htmlContent: "<p>Reset</p>",
        textContent: "Reset",
      },
      {
        apiKey: "bad-key",
        senderEmail: "no-reply@folionz.example",
        senderName: "folionz",
      }
    );

    expect(result).toEqual({
      ok: false,
      error: "Key not found",
      statusCode: 401,
    });
  });

  it("reports missing required env vars for strict Brevo-only auth delivery", () => {
    expect(
      getMissingBrevoDeliveryVars({
        brevoApiKey: "",
        brevoSenderEmail: "",
        hasSupabaseSecretKey: false,
      })
    ).toEqual(["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "SUPABASE_SECRET_KEY"]);

    expect(
      getMissingBrevoDeliveryVars({
        brevoApiKey: "xkeysib-123",
        brevoSenderEmail: "no-reply@folion.app",
        hasSupabaseSecretKey: true,
      })
    ).toEqual([]);
  });
});

describe("Server-side auth email rate limiter", () => {
  beforeEach(() => {
    resetEmailRateLimits();
  });

  it("enforces cooldown windows and returns remaining retry seconds", () => {
    const first = checkEmailRateLimit("recovery:test@example.com", {
      maxAttempts: 1,
      windowMs: 60_000,
    });
    expect(first.allowed).toBe(true);

    const second = checkEmailRateLimit("recovery:test@example.com", {
      maxAttempts: 1,
      windowMs: 60_000,
    });
    expect(second.allowed).toBe(false);
    expect(second.retryAfterSeconds).toBeGreaterThan(0);
    expect(second.retryAfterSeconds).toBeLessThanOrEqual(60);

    // Different email has its own independent bucket
    const other = checkEmailRateLimit("recovery:other@example.com", {
      maxAttempts: 1,
      windowMs: 60_000,
    });
    expect(other.allowed).toBe(true);
  });
});
