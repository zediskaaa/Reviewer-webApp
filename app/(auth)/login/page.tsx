"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
  sanitizeRedirectPath,
} from "@/lib/supabase/auth-helpers";
import { loginSchema } from "@/lib/validation/schemas";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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

    router.replace(destination);
    router.refresh();
  };

  return (
    <AuthShell
      title="Sign in"
      description="Access your private subjects, reviewer notes, and practice quizzes."
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-medium text-brand-text hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      {resetSuccess ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-text"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Your password has been updated. Sign in with your new password.</span>
        </div>
      ) : null}

      {formError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          {formError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="login-email">Email address</Label>
          <Input
            id="login-email"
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

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="login-password">Password</Label>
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
          disabled={isSubmitting}
          className="w-full min-h-[44px]"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <LoginFormContent />
    </React.Suspense>
  );
}
