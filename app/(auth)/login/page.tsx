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
  resolveAuthenticatedDestination,
} from "@/lib/supabase/auth-helpers";
import { loginSchema } from "@/lib/validation/schemas";
import { notifySuccess } from "@/lib/ui/toast";
import { flushNativeAuthCookies } from "@/lib/mobile/native-cookies";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import type { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { LegalCenterDialog } from "@/components/legal/legal-center-dialog";
import type { LegalDocId } from "@/lib/legal/policies";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type LoginValues = z.infer<typeof loginSchema>;
type LoginPhase =
  | "idle"
  | "authenticating"
  | "redirecting_workspace"
  | "redirecting_admin"
  | "redirecting_verify";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const errorParam = searchParams.get("error");
  const resetSuccess = searchParams.get("reset") === "1";
  const deletedSuccess = searchParams.get("deleted") === "1";

  const initialBannerError =
    errorParam === "suspended"
      ? "Your account has been suspended. Contact an administrator if you believe this is an error."
      : errorParam === "session_expired"
        ? "Your session expired. Sign in again to continue."
        : null;

  const [formError, setFormError] = React.useState<string | null>(initialBannerError);
  const [phase, setPhase] = React.useState<LoginPhase>("idle");
  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");

  // Synchronous ref guard prevents double-clicks / rapid Enter key spamming before React re-renders
  const submitLockRef = React.useRef(false);

  // If the browser restores /login from Back/Forward Cache, unlock the form cleanly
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

  // Recover seamlessly if a signed-in user landed on /login (e.g., WebView bfcache or
  // reconnect after offline) without making unauthenticated visitors perform network calls.
  React.useEffect(() => {
    if (errorParam || resetSuccess || deletedSuccess) return;
    let cancelled = false;

    const recoverExistingSession = async () => {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (cancelled || !session) return;

        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();
        if (cancelled || error || !user) return;
        if (isUserSuspended(user) || !isUserEmailVerified(user)) return;

        flushNativeAuthCookies();
        const adminAccount = isAdminUser(user);
        const destination = resolveAuthenticatedDestination(user, nextParam);
        submitLockRef.current = true;
        setPhase(adminAccount ? "redirecting_admin" : "redirecting_workspace");
        startNavigationProgress();
        navigateAcrossAuthBoundary(destination);
      } catch {
        // Stay on /login if session check fails
      }
    };

    void recoverExistingSession();
    return () => {
      cancelled = true;
    };
  }, [errorParam, resetSuccess, deletedSuccess, nextParam]);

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

  const isLocked = isSubmitting || phase !== "idle";

  const beginRedirect = React.useCallback(
    (
      destination: string,
      nextPhase:
        | "redirecting_workspace"
        | "redirecting_admin"
        | "redirecting_verify",
      options?: { hardNavigation?: boolean }
    ) => {
      setPhase(nextPhase);
      startNavigationProgress();

      if (options?.hardNavigation !== false) {
        navigateAcrossAuthBoundary(destination);
        return;
      }

      router.replace(destination);
    },
    [router]
  );

  const onSubmit = async (values: LoginValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setPhase("authenticating");
    setFormError(null);

    try {
      const supabase = createClient();

      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("email not confirmed")) {
          beginRedirect(
            `/verify-email?email=${encodeURIComponent(values.email)}`,
            "redirecting_verify",
            { hardNavigation: false }
          );
          return;
        }
        if (msg.includes("banned") || msg.includes("suspended")) {
          submitLockRef.current = false;
          setPhase("idle");
          setFormError(
            "Your account has been suspended. Contact an administrator for assistance."
          );
          return;
        }
        submitLockRef.current = false;
        setPhase("idle");
        setFormError("Invalid email address or password.");
        return;
      }

      const user = data.user;
      if (!user) {
        submitLockRef.current = false;
        setPhase("idle");
        setFormError("Unable to complete sign in. Please try again.");
        return;
      }

      if (isUserSuspended(user)) {
        await supabase.auth.signOut();
        submitLockRef.current = false;
        setPhase("idle");
        setFormError(
          "Your account has been suspended. Contact an administrator for assistance."
        );
        return;
      }

      if (!isUserEmailVerified(user)) {
        beginRedirect(
          `/verify-email?email=${encodeURIComponent(values.email)}`,
          "redirecting_verify"
        );
        return;
      }

      const adminAccount = isAdminUser(user);
      const destination = resolveAuthenticatedDestination(user, nextParam);

      // Flush auth cookies to Android WebView SQLite immediately before full-document navigation
      flushNativeAuthCookies();
      notifySuccess("Signed in");
      beginRedirect(
        destination,
        adminAccount ? "redirecting_admin" : "redirecting_workspace"
      );
    } catch {
      submitLockRef.current = false;
      setPhase("idle");
      setFormError(
        "Unable to reach the authentication server. Check your connection and try again."
      );
    }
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
            aria-disabled={isLocked || undefined}
            tabIndex={isLocked ? -1 : undefined}
            className={cn(
              "font-medium text-brand-text hover:underline underline-offset-4",
              isLocked && "pointer-events-none opacity-55"
            )}
          >
            Create an account
          </Link>
        </>
      }
    >
      {deletedSuccess && !formError && phase === "idle" ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-text"
        >
          <SuccessIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Your account and associated study data have been permanently deleted.
          </span>
        </div>
      ) : null}

      {resetSuccess && !formError && phase === "idle" ? (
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
            disabled={isLocked}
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
              aria-disabled={isLocked || undefined}
              tabIndex={isLocked ? -1 : undefined}
              className={cn(
                "text-xs font-medium text-brand-text hover:underline",
                isLocked && "pointer-events-none opacity-55"
              )}
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Enter your password"
            disabled={isLocked}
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
          disabled={isLocked}
          loading={isLocked}
          loadingText={
            phase === "redirecting_admin"
              ? "Opening admin console..."
              : phase === "redirecting_workspace"
                ? "Opening workspace..."
                : phase === "redirecting_verify"
                  ? "Redirecting..."
                  : "Signing in..."
          }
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
