"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createClient } from "@/lib/supabase/client";
import { resetPasswordSchema } from "@/lib/validation/schemas";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifySuccess } from "@/lib/ui/toast";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { ErrorIcon } from "@/components/icons/folion-icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type ResetValues = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const [formError, setFormError] = React.useState<string | null>(null);
  const [phase, setPhase] = React.useState<"idle" | "submitting" | "redirecting">("idle");
  const submitLockRef = React.useRef(false);

  React.useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        submitLockRef.current = false;
        setPhase("idle");
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const isLocked = isSubmitting || phase !== "idle";

  const onSubmit = async (values: ResetValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setPhase("submitting");
    setFormError(null);

    try {
      const supabase = createClient();

      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        submitLockRef.current = false;
        setPhase("idle");
        setFormError(
          getFriendlyErrorMessage(
            error.message,
            "Your recovery link may have expired. Request a new password reset link."
          )
        );
        return;
      }

      await supabase.auth.signOut();
      setPhase("redirecting");
      startNavigationProgress();
      notifySuccess("Password updated", {
        description: "Sign in with your new password.",
      });
      navigateAcrossAuthBoundary("/login?reset=1");
    } catch {
      submitLockRef.current = false;
      setPhase("idle");
      setFormError(
        "Unable to update password right now. Check your connection and try again."
      );
    }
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

      <form
        onSubmit={(event) => {
          if (submitLockRef.current) {
            event.preventDefault();
            return;
          }
          void handleSubmit(onSubmit)(event);
        }}
        aria-busy={isLocked}
        className="space-y-4"
        noValidate
      >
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
            disabled={isLocked}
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
            disabled={isLocked}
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
          disabled={isLocked}
          loading={isLocked}
          loadingText={
            phase === "redirecting" ? "Returning to sign in..." : "Updating password..."
          }
          className="w-full min-h-[44px]"
        >
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}
