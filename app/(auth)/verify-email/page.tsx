"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ErrorIcon, MailIcon, SuccessIcon } from "@/components/icons/folion-icons";
import { resendVerificationAction } from "@/features/auth/actions";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { createClient } from "@/lib/supabase/client";
import {
  ACCOUNT_ACTIVATION_PATH,
  needsAccountActivation,
  resolveAuthenticatedDestination,
} from "@/lib/supabase/auth-helpers";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { useResendCooldown } from "@/hooks/use-resend-cooldown";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") ?? "";
  const isLinkInvalid = searchParams.get("error") === "invalid_or_expired";

  const [email, setEmail] = React.useState(initialEmail);
  const [code, setCode] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const { remaining, isCoolingDown, startCooldown } = useResendCooldown(
    "folion:cooldown:verify_email"
  );

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying || sending) return;

    setErrorMessage(null);
    setStatusMessage(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Enter a valid email address."
      );
      return;
    }
    if (!/^\d{6,10}$/.test(code)) {
      setErrorMessage("Enter the full code from your email.");
      return;
    }

    setVerifying(true);
    let leaving = false;
    try {
      const { data, error } = await createClient().auth.verifyOtp({
        email: parsed.data.email.toLowerCase(),
        token: code,
        type: "email",
      });
      if (error || !data.user) {
        setErrorMessage(
          "That code is incorrect or has expired. Check it, or send a new email below."
        );
        return;
      }

      leaving = true;
      startNavigationProgress();
      const home = resolveAuthenticatedDestination(data.user);
      navigateAcrossAuthBoundary(
        needsAccountActivation(data.user)
          ? ACCOUNT_ACTIVATION_PATH
          : home === "/"
            ? "/?verified=1"
            : home
      );
    } catch {
      setErrorMessage(
        "Unable to verify right now. Check your connection and try again."
      );
    } finally {
      if (!leaving) setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (sending || verifying || isCoolingDown) return;

    setErrorMessage(null);
    setStatusMessage(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Enter a valid email address."
      );
      return;
    }

    setSending(true);
    try {
      const result = await resendVerificationAction({
        email: parsed.data.email,
      });

      if (!result.ok) {
        setErrorMessage(
          result.error ?? "Unable to resend verification email right now."
        );
        if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
          startCooldown(result.retryAfterSeconds);
        }
        return;
      }

      setStatusMessage(
        result.message ??
          "If an unverified account exists for this email, a fresh verification link has been sent."
      );
      startCooldown(60);
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell
      title="Verify your email"
      desktopTitle="Verify your email."
      footer={
        <>
          Already verified?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-text hover:underline underline-offset-4"
          >
            Sign in
          </Link>
        </>
      }
    >
      {isLinkInvalid ? (
        !errorMessage && !statusMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-destructive/40 px-4 py-3 text-sm text-destructive-text"
          >
            <ErrorIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              That verification link is invalid or has expired. Send a new email
              below.
            </span>
          </div>
        ) : null
      ) : (
        <div className="flex items-start gap-3 rounded-[12px] border border-border bg-surface-subtle p-4">
          <MailIcon
            className="mt-0.5 h-6 w-6 shrink-0 text-brand-text"
            aria-hidden="true"
          />
          <p className="text-sm text-muted-foreground leading-relaxed">
            Check your inbox (and spam folder) for a message from folionz. Open
            the link in it, or enter its code here.
          </p>
        </div>
      )}

      {statusMessage ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] border border-success/40 px-4 py-3 text-sm text-success-text"
        >
          <SuccessIcon
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-destructive/40 px-4 py-3 text-sm text-destructive-text"
        >
          <ErrorIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <form onSubmit={handleVerify} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="verify-email-input">
            Email address{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="verify-email-input"
            type="email"
            autoComplete="email"
            value={email}
            disabled={sending || verifying}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="verify-code-input">Code from the email</Label>
          <Input
            id="verify-code-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            maxLength={10}
            disabled={verifying}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="tabular-nums tracking-[0.2em]"
          />
        </div>

        <Button
          type="submit"
          size="lg"
          loading={verifying}
          loadingText="Verifying..."
          disabled={sending}
          className="w-full min-h-[44px]"
        >
          Verify email
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => void handleResend()}
          size="lg"
          loading={sending}
          loadingText="Sending verification email..."
          disabled={isCoolingDown || verifying}
          className="w-full min-h-[44px]"
        >
          {isCoolingDown
            ? `Resend available in ${remaining}s`
            : "Resend verification email"}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense
      fallback={
        <Skeleton className="h-[340px] w-full rounded-[24px]" />
      }
    >
      <VerifyEmailContent />
    </React.Suspense>
  );
}
