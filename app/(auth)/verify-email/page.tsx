"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Mail } from "lucide-react";
import { resendVerificationAction } from "@/features/auth/actions";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { useResendCooldown } from "@/hooks/use-resend-cooldown";
import { notifySuccess } from "@/lib/ui/toast";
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
  const [sending, setSending] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const { remaining, isCoolingDown, startCooldown } = useResendCooldown(
    "folion:cooldown:verify_email"
  );

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || isCoolingDown) return;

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
      notifySuccess("Verification email requested");
      startCooldown(60);
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell
      title="Verify your email"
      description="Open the confirmation link sent to your inbox to activate your private study workspace."
      footer={
        <>
          Already verified?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-text hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      {isLinkInvalid ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            That verification link is invalid or has expired. Request a new link
            below.
          </span>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-[16px] border border-border bg-surface-subtle p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
            <Mail className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Check your inbox (and spam folder) for a message from Folion. Click{" "}
            <strong className="font-medium text-foreground">
              Verify email address
            </strong>{" "}
            to complete setup.
          </p>
        </div>
      )}

      {statusMessage ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-text"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          {errorMessage}
        </div>
      ) : null}

      <form onSubmit={handleResend} className="space-y-4" noValidate>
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
            disabled={sending}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <Button
          type="submit"
          variant="outline"
          size="lg"
          loading={sending}
          loadingText="Sending verification email..."
          disabled={isCoolingDown}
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
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <Skeleton className="h-[380px] w-full max-w-[440px] rounded-[24px]" />
        </div>
      }
    >
      <VerifyEmailContent />
    </React.Suspense>
  );
}
