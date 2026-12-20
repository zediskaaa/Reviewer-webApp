import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdminUser: vi.fn(),
  listUsers: vi.fn(),
  generateLink: vi.fn(),
  deleteUser: vi.fn(),
  sendBrevoEmail: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock("@/lib/r2/client", () => ({ deleteAllUserR2Objects: vi.fn() }));
vi.mock("@/lib/supabase/env", () => ({ hasSupabaseSecretKey: () => true }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    auth: {
      admin: {
        listUsers: mocks.listUsers,
        generateLink: mocks.generateLink,
        deleteUser: mocks.deleteUser,
      },
    },
  }),
}));
vi.mock("@/lib/email/brevo", async (original) => ({
  ...(await original<typeof import("@/lib/email/brevo")>()),
  sendBrevoEmail: mocks.sendBrevoEmail,
}));

import { createUserAction } from "@/features/admin/user-actions";
import { resetEmailRateLimits } from "@/lib/email/rate-limit";
import { needsAccountActivation } from "@/lib/supabase/auth-helpers";

const EMAIL = "student@example.com";
const account = (extra: object = {}) => ({
  id: "u1",
  email: EMAIL,
  app_metadata: {},
  user_metadata: {},
  ...extra,
});

describe("administrator-created accounts", () => {
  beforeEach(() => {
    resetEmailRateLimits();
    vi.stubEnv("BREVO_API_KEY", "test");
    vi.stubEnv("BREVO_SENDER_EMAIL", "no-reply@folionz.example");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://folionz.example");
    mocks.requireAdminUser.mockResolvedValue({ userId: "admin", email: null });
    mocks.listUsers.mockResolvedValue({ data: { users: [] }, error: null });
    mocks.generateLink.mockResolvedValue({
      data: {
        user: account(),
        properties: { hashed_token: "hash", email_otp: "482913" },
      },
      error: null,
    });
    mocks.sendBrevoEmail.mockResolvedValue({ ok: true, messageId: "m" });
  });

  it("creates the account and emails a link and code to activate it", async () => {
    const result = await createUserAction(" Student@Example.com ");
    expect(result.ok).toBe(true);
    expect(mocks.generateLink).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "invite",
        email: EMAIL,
        options: expect.objectContaining({ data: { needs_activation: true } }),
      })
    );
    const email = mocks.sendBrevoEmail.mock.calls[0]![0];
    expect(email.to).toBe(EMAIL);
    expect(email.subject).toContain("Activate");
    expect(email.textContent).toContain(
      "https://folionz.example/auth/confirm?token_hash=hash&type=invite"
    );
    expect(email.textContent).toContain("482913");
  });

  it("sends a fresh email when the account exists but is unverified", async () => {
    mocks.listUsers.mockResolvedValue({
      data: { users: [account()] },
      error: null,
    });
    const result = await createUserAction(EMAIL);
    expect(result.ok).toBe(true);
    expect(mocks.generateLink.mock.calls[0]![0].type).toBe("magiclink");
  });

  it("refuses verified and suspended accounts, and anyone but an admin", async () => {
    const verified = { email_confirmed_at: "2026-12-01T00:00:00Z" };
    for (const extra of [
      verified,
      { ...verified, app_metadata: { suspended: true } },
    ]) {
      mocks.listUsers.mockResolvedValue({
        data: { users: [account(extra)] },
        error: null,
      });
      expect((await createUserAction(EMAIL)).ok).toBe(false);
    }
    mocks.requireAdminUser.mockRejectedValue(new Error("No access"));
    expect((await createUserAction(EMAIL)).ok).toBe(false);
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it("removes a new account when its email fails, but never an existing one", async () => {
    mocks.sendBrevoEmail.mockResolvedValue({ ok: false, error: "down" });
    expect((await createUserAction(EMAIL)).ok).toBe(false);
    expect(mocks.deleteUser).toHaveBeenCalledTimes(1);

    mocks.listUsers.mockResolvedValue({
      data: { users: [account()] },
      error: null,
    });
    expect((await createUserAction(EMAIL)).ok).toBe(false);
    expect(mocks.deleteUser).toHaveBeenCalledTimes(1);
  });

  it("asks for a password only until activation is finished", () => {
    const flag = (needs_activation: boolean, app_metadata = {}) =>
      needsAccountActivation({ app_metadata, user_metadata: { needs_activation } });
    expect(flag(true)).toBe(true);
    expect(flag(false)).toBe(false);
    expect(flag(true, { role: "admin" })).toBe(false);
    expect(needsAccountActivation(null)).toBe(false);
  });
});
