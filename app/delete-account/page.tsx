import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldAlert, Trash2 } from "lucide-react";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import { LEGAL_ENTITY } from "@/lib/legal/policies";
import { BrandMark } from "@/components/ui/brand-mark";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";

export const metadata: Metadata = {
  title: "Delete Account",
  description:
    "How to permanently delete your Folionz account and all associated cloud and local study data.",
};

export default async function DeleteAccountPage() {
  const auth = await getVerifiedAuthState();
  const isSignedIn = auth.status === "verified";
  const isAdmin = isSignedIn && auth.isAdmin;
  const settingsDeleteHref = isSignedIn
    ? "/settings?deleteAccount=1"
    : "/login?next=%2Fsettings%3FdeleteAccount%3D1";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header
        data-folion-nav-header="true"
        className="folio-app-header sticky top-0 z-20 border-b border-border bg-background"
      >
        <div className="folio-page-gutter-x mx-auto flex max-w-3xl items-center justify-between gap-4 py-3.5">
          <Link
            href={isAdmin ? "/admin" : isSignedIn ? "/" : "/login"}
            prefetch={false}
            className="inline-flex items-center gap-2.5 rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark size="sm" />
            <span className="font-editorial text-[26px] leading-none tracking-[-0.02em]">
              folion<span className="text-brand">z</span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={isAdmin ? "/admin" : isSignedIn ? "/settings" : "/login"}
              prefetch={false}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-strong px-4 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-[390px]:hidden">Back</span>
              <span className="hidden min-[390px]:inline">
                {isAdmin
                  ? "Back to Admin Console"
                  : isSignedIn
                    ? "Back to Settings"
                    : "Back to Sign in"}
              </span>
            </Link>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      <main className="folio-page-gutter-x mx-auto max-w-3xl space-y-8 pt-10 pb-[calc(2.5rem+var(--folion-safe-bottom))] sm:pt-14 sm:pb-[calc(3.5rem+var(--folion-safe-bottom))]">
        <section className="space-y-3">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            Account &amp; Data Deletion · Folionz
          </p>
          <h1 className="font-editorial text-[34px] sm:text-[44px] font-normal leading-[1.05] tracking-[-0.015em]">
            Delete your Folionz account
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            You can permanently delete your {LEGAL_ENTITY.appName} account and
            associated study data at any time — directly inside the Android app,
            iPhone/iPad PWA, or from any web browser using this page.
          </p>
        </section>

        {/* Primary self-service deletion */}
        <section className="rounded-[24px] border border-border bg-surface p-6 sm:p-7">
          <div className="flex items-start gap-3.5">
            <div className="space-y-2">
              <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em]">
                Instant self-service account deletion
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Follow these steps to permanently delete your account immediately
                without waiting for manual support review:
              </p>
            </div>
          </div>

          <ol className="mt-5 divide-y divide-border border-t border-border text-sm [&>li]:py-4 text-foreground">
            <li className="flex gap-3">
              <span className="w-6 shrink-0 font-editorial text-[24px] leading-none text-brand-text tabular-nums">
                1
              </span>
              <span>
                Open{" "}
                <strong className="font-medium">
                  Settings → Account → Delete account
                </strong>{" "}
                (or select the button below to jump straight there).
              </span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 shrink-0 font-editorial text-[24px] leading-none text-brand-text tabular-nums">
                2
              </span>
              <span>
                Enter your current account password to verify ownership.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 shrink-0 font-editorial text-[24px] leading-none text-brand-text tabular-nums">
                3
              </span>
              <span>
                Type <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-xs font-medium">DELETE</code>{" "}
                and confirm{" "}
                <strong className="font-medium">Delete permanently</strong>.
              </span>
            </li>
          </ol>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {isAdmin ? (
              <p className="text-sm text-muted-foreground">
                You are currently signed in to an administrator account.
                Administrator accounts do not have a personal study workspace
                and cannot be self-deleted from workspace Settings.
              </p>
            ) : (
              <>
                <Link
                  href={settingsDeleteHref}
                  prefetch={false}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-destructive px-5 py-2.5 text-sm font-medium text-destructive-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {isSignedIn
                    ? "Open Delete Account in Settings"
                    : "Sign in to delete account"}
                </Link>

                {!isSignedIn ? (
                  <Link
                    href="/forgot-password"
                    prefetch={false}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border-strong px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Forgot password? Reset first
                  </Link>
                ) : null}
              </>
            )}
          </div>
        </section>

        {/* Data deleted vs retained */}
        <section className="space-y-4">
          <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em]">
            What data is deleted and what may temporarily remain
          </h2>

          <div className="border-y border-border">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-[0.16em] text-muted-foreground">
                  <th className="py-4 pr-5 align-top font-medium">Data Category</th>
                  <th className="py-4 pr-5 align-top font-medium">Deletion Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/80">
                <tr>
                  <td className="py-4 pr-5 align-top font-medium">
                    Account &amp; Authentication Record
                  </td>
                  <td className="py-4 align-top text-muted-foreground">
                    Permanently deleted immediately from Supabase Auth (email,
                    password hash, consent metadata, active sessions).
                  </td>
                </tr>
                <tr>
                  <td className="py-4 pr-5 align-top font-medium">
                    Subjects, Topics, Reviewers, Questions &amp; Flashcards
                  </td>
                  <td className="py-4 align-top text-muted-foreground">
                    Permanently cascade-deleted immediately from PostgreSQL.
                  </td>
                </tr>
                <tr>
                  <td className="py-4 pr-5 align-top font-medium">
                    Uploaded Study Images &amp; Subject Covers
                  </td>
                  <td className="py-4 align-top text-muted-foreground">
                    Permanently purged immediately from private Cloudflare R2
                    storage and any legacy Supabase Storage bucket objects.
                  </td>
                </tr>
                <tr>
                  <td className="py-4 pr-5 align-top font-medium">
                    Device-Local Study Progress &amp; Offline Caches
                  </td>
                  <td className="py-4 align-top text-muted-foreground">
                    Cleared automatically on the current device (bookmarks,
                    mistakes, quiz history, drafts, IndexedDB cache, and Service
                    Worker caches). Uninstalling the app or clearing site data
                    removes local data on any other signed-in device.
                  </td>
                </tr>
                <tr>
                  <td className="py-4 pr-5 align-top font-medium">
                    Automated Infrastructure Backups &amp; Logs
                  </td>
                  <td className="py-4 align-top text-muted-foreground">
                    May persist temporarily in automated database backup
                    snapshots or short-lived operational server logs maintained
                    by Supabase and Vercel until overwritten on standard
                    provider rotation schedules (typically 7–30 days).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Alternate request without app / password */}
        <section className="border-t border-border pt-7 text-sm leading-relaxed text-muted-foreground">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <p className="font-medium text-foreground">
                Uninstalled the app or unable to sign in?
              </p>
              <p>
                You do not need the Android app installed to delete your
                account. Reset your password via{" "}
                <Link
                  href="/forgot-password"
                  className="font-medium text-brand-text hover:underline underline-offset-4"
                >
                  Forgot password
                </Link>{" "}
                to complete instant deletion above, or contact{" "}
                {LEGAL_ENTITY.privacyEmail ? (
                  <a
                    href={`mailto:${LEGAL_ENTITY.privacyEmail}?subject=Folionz%20Account%20Deletion%20Request`}
                    className="font-medium text-brand-text hover:underline underline-offset-4"
                  >
                    {LEGAL_ENTITY.privacyEmail}
                  </a>
                ) : (
                  <span>
                    the {LEGAL_ENTITY.operatorName} through the official
                    distribution channel
                  </span>
                )}{" "}
                from the email address registered on your account.
              </p>
              <p className="pt-1 text-xs">
                Related policies:{" "}
                <Link
                  href="/privacy"
                  className="font-medium text-brand-text hover:underline underline-offset-4"
                >
                  Privacy Policy
                </Link>{" "}
                ·{" "}
                <Link
                  href="/terms"
                  className="font-medium text-brand-text hover:underline underline-offset-4"
                >
                  Terms &amp; Conditions
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
