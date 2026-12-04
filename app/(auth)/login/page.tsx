"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ErrorIcon, SuccessIcon } from "@/components/icons/folion-icons";
import { createClient } from "@/lib/supabase/client";
import {
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
  sanitizeRedirectPath,
} from "@/lib/supabase/auth-helpers";
import { loginSchema } from "@/lib/validation/schemas";
import { notifySuccess } from "@/lib/ui/toast";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { LegalCenterDialog } from "@/components/legal/legal-center-dialog";
import type { LegalDocId } from "@/lib/legal/policies";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

type LoginValues = z.infer<typeof loginSchema>;

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const errorParam = searchParams.get("error");
  const resetSuccess = searchParams.get("reset") === "1";

  const initialBannerError =
    errorParam === "suspended"
      ? "Your account has been suspended. Contact an administrator if you believe this is an error."
      : errorParam === "session_expired"
        ? "Your session expired. Sign in again to continue."
        : null;

  const [formError, setFormError] = React.useState<string | null>(initialBannerError);
  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");

  const openLegal = (doc: LegalDocId) => {
    setLegalDoc(doc);
    setLegalOpen(true);
  };

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginValues) => {
    setFormError(null);
    const supabase = createClient();

    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("email not confirmed")) {
        router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
        return;
      }
      if (msg.includes("banned") || msg.includes("suspended")) {
        setFormError(
          "Your account has been suspended. Contact an administrator for assistance."
        );
        return;
      }
      setFormError("Invalid email address or password.");
      return;
    }

    const user = data.user;
    if (!user) {
      setFormError("Unable to complete sign in. Please try again.");
      return;
    }

    if (isUserSuspended(user)) {
      await supabase.auth.signOut();
      setFormError(
        "Your account has been suspended. Contact an administrator for assistance."
      );
      return;
    }

    if (!isUserEmailVerified(user)) {
      router.replace(`/verify-email?email=${encodeURIComponent(values.email)}`);
      return;
    }

    const safeNext = sanitizeRedirectPath(nextParam, "/");
    const destination =
      safeNext.startsWith("/admin") && !isAdminUser(user) ? "/" : safeNext;

    notifySuccess("Signed in");
    router.replace(destination);
    router.refresh();
  };

  return (
    <AuthShell
      title="Sign in"
      desktopTitle="Welcome back."
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-medium text-brand-text hover:underline underline-offset-4"
          >
            Create an account
          </Link>
        </>
      }
    >
      {resetSuccess && !formError ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-text"
        >
          <SuccessIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Your password has been updated. Sign in with your new password.</span>
        </div>
      ) : null}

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
          <Label htmlFor="login-email">
            Email address{" "}
            <span className="text-destructive-text" aria-hidden="true">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
          {errors.email ? (
            <p className="text-xs text-destructive-text">{errors.email.message}</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="login-password">
              Password{" "}
              <span className="text-destructive-text" aria-hidden="true">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </Label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-brand-text hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Enter your password"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
          />
          {errors.password ? (
            <p className="text-xs text-destructive-text">
              {errors.password.message}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          loadingText="Signing in..."
          className="w-full min-h-[44px]"
        >
          Sign in
        </Button>

        <p className="pt-0.5 text-center text-xs text-muted-foreground">
          <a
            href="/terms"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                openLegal("terms");
              }
            }}
            className="rounded-sm transition-colors hover:text-foreground hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Terms &amp; Conditions
          </a>
          <span className="mx-2 text-subtle-foreground" aria-hidden="true">
            ·
          </span>
          <a
            href="/privacy"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                openLegal("privacy");
              }
            }}
            className="rounded-sm transition-colors hover:text-foreground hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Privacy Policy
          </a>
        </p>
      </form>

      <LegalCenterDialog
        open={legalOpen}
        onOpenChange={setLegalOpen}
        initialDoc={legalDoc}
      />
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <Skeleton className="h-[380px] w-full rounded-[22px]" />
      }
    >
      <LoginFormContent />
    </React.Suspense>
  );
}
