"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createClient } from "@/lib/supabase/client";
import { resetPasswordSchema } from "@/lib/validation/schemas";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifySuccess } from "@/lib/ui/toast";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { ErrorIcon } from "@/components/icons/folion-icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type ResetValues = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [formError, setFormError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: ResetValues) => {
    setFormError(null);
    const supabase = createClient();

    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });

    if (error) {
      setFormError(
        getFriendlyErrorMessage(
          error.message,
          "Your recovery link may have expired. Request a new password reset link."
        )
      );
      return;
    }

    await supabase.auth.signOut();
    notifySuccess("Password updated", {
      description: "Sign in with your new password.",
    });
    router.replace("/login?reset=1");
  };

  return (
    <AuthShell
      title="Reset password"
      desktopTitle="Choose a new password."
      footer={
        <>
          Need a fresh link?{" "}
          <Link
            href="/forgot-password"
            className="font-medium text-brand-text hover:underline underline-offset-4"
          >
            Request password reset
          </Link>
        </>
      }
    >
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          <ErrorIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="reset-password">
            New password{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
          />
          <p className="text-xs text-subtle-foreground">
            Use at least 8 characters with uppercase, lowercase, and a number.
          </p>
          {errors.password ? (
            <p className="text-xs text-destructive-text">
              {errors.password.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="reset-confirm-password">
            Confirm new password{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <PasswordInput
            id="reset-confirm-password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.confirmPassword)}
            {...register("confirmPassword")}
          />
          {errors.confirmPassword ? (
            <p className="text-xs text-destructive-text">
              {errors.confirmPassword.message}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          loadingText="Updating password..."
          className="w-full min-h-[44px]"
        >
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}
