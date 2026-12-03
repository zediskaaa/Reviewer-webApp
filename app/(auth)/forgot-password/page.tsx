"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { requestPasswordResetAction } from "@/features/auth/actions";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { useResendCooldown } from "@/hooks/use-resend-cooldown";
import { notifySuccess } from "@/lib/ui/toast";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

type ForgotValues = z.infer<typeof forgotPasswordSchema>;

function ForgotPasswordContent() {
  const searchParams = useSearchParams();
  const isExpired = searchParams.get("error") === "invalid_or_expired";

  const [sentNotice, setSentNotice] = React.useState<string | null>(null);
  const [rateError, setRateError] = React.useState<string | null>(null);
  const { remaining, isCoolingDown, startCooldown } = useResendCooldown(
    "folion:cooldown:forgot_password"
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotValues) => {
    if (isCoolingDown) return;
    setRateError(null);
    setSentNotice(null);

    const result = await requestPasswordResetAction({ email: values.email });

    if (!result.ok) {
      setRateError(
        result.error ??
          "Unable to send password reset link right now. Please try again."
      );
      if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
        startCooldown(result.retryAfterSeconds);
      }
      return;
    }

    setSentNotice(
      result.message ??
        "If an account exists for that email address, a password reset link has been sent."
    );
    notifySuccess("Reset link requested");
    startCooldown(60);
  };

  return (
    <AuthShell
      title="Forgot password"
      description="Enter your account email and we will send a secure password reset link."
      footer={
        <>
          Remember your password?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-text hover:underline"
          >
            Back to sign in
          </Link>
        </>
      }
    >
      {isExpired ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            That password reset link is invalid or expired. Request a new link
            below.
          </span>
        </div>
      ) : null}

      {sentNotice ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-text"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{sentNotice}</span>
        </div>
      ) : null}

      {rateError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          {rateError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="forgot-email">
            Email address{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
          {errors.email ? (
            <p className="text-xs text-destructive-text">
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          loadingText="Sending reset link..."
          disabled={isCoolingDown}
          className="w-full min-h-[44px]"
        >
          {isCoolingDown ? `Request again in ${remaining}s` : "Send reset link"}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <Skeleton className="h-[360px] w-full max-w-[440px] rounded-[24px]" />
        </div>
      }
    >
      <ForgotPasswordContent />
    </React.Suspense>
  );
}
