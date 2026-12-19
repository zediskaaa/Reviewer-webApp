import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getVerifiedAuthState } from "@/lib/supabase/auth";
import {
  APP_SHELL_COOKIE,
  extractEntrySignalsFromHeaders,
  resolveUnauthenticatedRootSurface,
} from "@/lib/routing/entry-policy";
import { WorkspaceProvider } from "@/components/providers/workspace-provider";
import { AppShell } from "@/components/layout/app-shell";
import { OverviewBento } from "@/components/dashboard/overview-bento";
import { EditorialLandingPage } from "@/components/landing/editorial-landing-page";
import { resolveLatestAndroidRelease } from "@/lib/mobile/android-release";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    absolute: "folionz — Your study materials. One clear place.",
  },
  description:
    "Your notes, flashcards, and practice quizzes. One thoughtfully organized personal study workspace for structured reviewer notes, spaced recall, and focused exam prep.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "https://folionz.vercel.app/",
    siteName: "folionz",
    title: "folionz — Your study materials. One clear place.",
    description:
      "Your notes, flashcards, and practice quizzes. One thoughtfully organized space for learning.",
    images: [
      {
        url: "/folion-logo.png",
        width: 256,
        height: 256,
        alt: "folionz official emblem",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "folionz — Your study materials. One clear place.",
    description:
      "Your notes, flashcards, and practice quizzes. One thoughtfully organized space for learning.",
    images: ["/folion-logo.png"],
  },
};

export default async function RootPage({
  searchParams,
}: {
  searchParams?: Promise<{ source?: string | string[] }>;
}) {
  const auth = await getVerifiedAuthState();

  if (auth.status === "suspended") {
    redirect("/login?error=suspended");
  }

  if (auth.status === "unverified") {
    const emailQuery = auth.email
      ? `?email=${encodeURIComponent(auth.email)}`
      : "";
    redirect(`/verify-email${emailQuery}`);
  }

  if (auth.status === "verified" && auth.userId) {
    if (auth.isAdmin) {
      redirect("/admin");
    }

    return (
      <WorkspaceProvider
        userId={auth.userId}
        legalConsent={auth.legalConsent}
      >
        <AppShell>
          <OverviewBento />
        </AppShell>
      </WorkspaceProvider>
    );
  }

  // Defense-in-depth entry check matching proxy.ts: installed Android app and
  // installed iPhone/iPad PWAs proceed directly to login while desktop and
  // mobile browsers see the responsive public landing page.
  const [headerStore, cookieStore, resolvedSearch] = await Promise.all([
    headers(),
    cookies(),
    searchParams ?? Promise.resolve(undefined),
  ]);
  const rawSource = resolvedSearch?.source;
  const sourceParam = Array.isArray(rawSource) ? rawSource[0] : rawSource;
  const decision = resolveUnauthenticatedRootSurface(
    extractEntrySignalsFromHeaders(
      headerStore,
      cookieStore.get(APP_SHELL_COOKIE)?.value ?? null,
      sourceParam ?? null
    )
  );
  if (decision.surface === "login") {
    redirect("/login");
  }

  const androidRelease = await resolveLatestAndroidRelease();
  return <EditorialLandingPage androidRelease={androidRelease} />;
}
