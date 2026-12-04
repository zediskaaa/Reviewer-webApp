"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { registerAccountAction } from "@/features/auth/actions";
import { registerSchema } from "@/lib/validation/schemas";
import { notifySuccess } from "@/lib/ui/toast";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import type { LegalDocId } from "@/lib/legal/policies";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { ErrorIcon } from "@/components/icons/folion-icons";
import { LegalCenterDialog } from "@/components/legal/legal-center-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type RegisterValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [phase, setPhase] = React.useState<"idle" | "submitting" | "redirecting">("idle");
  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");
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

  const openLegal = (doc: LegalDocId) => {
    setLegalDoc(doc);
    setLegalOpen(true);
  };

  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: "",
      password: "",
      confirmPassword: "",
      acceptedLegal: false,
    },
  });

  const isLocked = isSubmitting || phase !== "idle";

  const onSubmit = async (values: RegisterValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setPhase("submitting");
    setFormError(null);

    try {
      const result = await registerAccountAction(values);

      if (!result.ok) {
        submitLockRef.current = false;
        setPhase("idle");
        setFormError(
          result.error ??
            "Unable to process registration right now. Check your email format and password requirements."
        );
        return;
      }

      setPhase("redirecting");
      startNavigationProgress();
      notifySuccess("Verification email sent", {
        description: "Check your inbox to activate your workspace.",
      });
      router.push(
        `/verify-email?email=${encodeURIComponent(values.email.trim())}`
      );
    } catch {
      submitLockRef.current = false;
      setPhase("idle");
      setFormError(
        "Unable to complete registration right now. Check your connection and try again."
      );
    }
  };

  return (
    <AuthShell
      title="Create account"
      desktopTitle="Create an account."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-text hover:underline underline-offset-4"
          >
            Sign in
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
          <Label htmlFor="register-email">
            Email address{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            disabled={isLocked}
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
          {errors.email ? (
            <p className="text-xs text-destructive-text">{errors.email.message}</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="register-password">
            Password{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <PasswordInput
            id="register-password"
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
          <Label htmlFor="register-confirm-password">
            Confirm password{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <PasswordInput
            id="register-confirm-password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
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

        <div className="space-y-1.5 pt-0.5">
          <Controller
            control={control}
            name="acceptedLegal"
            render={({ field }) => (
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id="register-legal-consent"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  disabled={isLocked}
                  aria-invalid={Boolean(errors.acceptedLegal)}
                  aria-describedby={
                    errors.acceptedLegal ? "register-legal-error" : undefined
                  }
                  className="mt-0.5"
                />
                <label
                  htmlFor="register-legal-consent"
                  className="text-xs leading-relaxed text-muted-foreground select-none cursor-pointer"
                >
                  By creating an account, you agree to our{" "}
                  <a
                    href="/terms"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        openLegal("terms");
                      }
                    }}
                    className="font-medium text-brand-text hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    Terms and Conditions
                  </a>{" "}
                  and acknowledge our{" "}
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        openLegal("privacy");
                      }
                    }}
                    className="font-medium text-brand-text hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    Privacy Policy
                  </a>
                  .
                </label>
              </div>
            )}
          />
          {errors.acceptedLegal ? (
            <p
              id="register-legal-error"
              className="pl-7 text-xs text-destructive-text"
            >
              {errors.acceptedLegal.message}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={isLocked}
          loading={isLocked}
          loadingText={
            phase === "redirecting" ? "Redirecting..." : "Creating account..."
          }
          className="w-full min-h-[44px]"
        >
          Create account
        </Button>
      </form>

      <LegalCenterDialog
        open={legalOpen}
        onOpenChange={setLegalOpen}
        initialDoc={legalDoc}
      />
    </AuthShell>
  );
}
