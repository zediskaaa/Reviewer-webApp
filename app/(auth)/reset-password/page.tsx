"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
import { Skeleton } from "@/components/ui/skeleton";
import { LegalConsentField } from "@/components/legal/legal-consent-field";
import { LEGAL_VERSIONS } from "@/lib/legal/policies";

type ResetValues = z.infer<typeof resetPasswordSchema>;

function ResetPasswordContent() {
  // Set when the account was created by an administrator
  const isActivating = useSearchParams().get("activate") === "1";
  const [acceptedLegal, setAcceptedLegal] = React.useState(false);
  const [legalError, setLegalError] = React.useState<string>();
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
    if (isActivating && !acceptedLegal) {
      setLegalError(
        "You must agree to the Terms and Conditions and acknowledge the Privacy Policy."
      );
      return;
    }
    submitLockRef.current = true;
    setPhase("submitting");
    setFormError(null);

    try {
      const supabase = createClient();

      const { error } = await supabase.auth.updateUser({
        password: values.password,
        ...(isActivating
          ? {
              data: {
                needs_activation: false,
                legal_consent: {
                  terms_version: LEGAL_VERSIONS.terms,
                  privacy_version: LEGAL_VERSIONS.privacy,
                  accepted_at: new Date().toISOString(),
                },
              },
            }
          : {}),
      });

      if (error) {
        submitLockRef.current = false;
        setPhase("idle");
        setFormError(
          getFriendlyErrorMessage(
            error.message,
            isActivating
              ? "Your activation link may have expired. Request a new email and try again."
              : "Your recovery link may have expired. Request a new password reset link."
          )
        );
        return;
      }

      if (isActivating) {
        setPhase("redirecting");
        startNavigationProgress();
        navigateAcrossAuthBoundary("/?verified=1");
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
      title={isActivating ? "Activate account" : "Reset password"}
      desktopTitle={
        isActivating ? "Activate your account." : "Choose a new password."
      }
      description={
        isActivating
          ? "Your email is verified. Choose a password to finish setting up your account."
          : undefined
      }
      footer={
        isActivating ? undefined : (
          <>
            Need a fresh link?{" "}
            <Link
              href="/forgot-password"
              className="font-medium text-brand-text hover:underline underline-offset-4"
            >
              Request password reset
            </Link>
          </>
        )
      }
    >
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-destructive/40 px-4 py-3 text-sm text-destructive-text"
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
            {isActivating ? "Password" : "New password"}{" "}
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
            {isActivating ? "Confirm password" : "Confirm new password"}{" "}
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

        {isActivating ? (
          <LegalConsentField
            id="activate-legal-consent"
            lead="By activating your account"
            checked={acceptedLegal}
            onCheckedChange={(checked) => {
              setAcceptedLegal(checked);
              if (checked) setLegalError(undefined);
            }}
            disabled={isLocked}
            error={legalError}
          />
        ) : null}

        <Button
          type="submit"
          size="lg"
          disabled={isLocked}
          loading={isLocked}
          loadingText={
            isActivating
              ? "Activating account..."
              : phase === "redirecting"
                ? "Returning to sign in..."
                : "Updating password..."
          }
          className="w-full min-h-[44px]"
        >
          {isActivating ? "Activate account" : "Update password"}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <React.Suspense
      fallback={<Skeleton className="h-[340px] w-full rounded-[24px]" />}
    >
      <ResetPasswordContent />
    </React.Suspense>
  );
}
