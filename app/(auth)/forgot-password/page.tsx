"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSiteUrl } from "@/lib/supabase/env";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { useResendCooldown } from "@/hooks/use-resend-cooldown";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ForgotValues = z.infer<typeof forgotPasswordSchema>;

function ForgotPasswordContent() {
  const searchParams = useSearchParams();
  const isExpired = searchParams.get("error") === "invalid_or_expired";

  const [sentNotice, setSentNotice] = React.useState<string | null>(null);
  const [rateError, setRateError] = React.useState<string | null>(null);
  const { remaining, isCoolingDown, startCooldown } = useResendCooldown(
    "folio:cooldown:forgot_password"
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

    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo: `${getSiteUrl()}/auth/confirm?type=recovery`,
    });

    if (error && error.message.toLowerCase().includes("rate limit")) {
      setRateError("Too many reset requests. Please wait a minute before trying again.");
      startCooldown(60);
      return;
    }

    // Generic message prevents account enumeration
    setSentNotice(
      "If an account exists for that email address, a password reset link has been sent."
    );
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
            That password reset link is invalid or expired. Request a new link below.
          </span>
        </div>
      ) : null}

      {sentNotice ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-text"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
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
          <Label htmlFor="forgot-email">Email address</Label>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
          {errors.email ? (
            <p className="text-xs text-destructive-text">{errors.email.message}</p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={isSubmitting || isCoolingDown}
          className="w-full min-h-[44px]"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Sending reset link...
            </>
          ) : isCoolingDown ? (
            `Request again in ${remaining}s`
          ) : (
            "Send reset link"
          )}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <ForgotPasswordContent />
    </React.Suspense>
  );
}
