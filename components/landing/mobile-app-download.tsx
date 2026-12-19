"use client";

import * as React from "react";
import {
  Download,
  PlusSquare,
  Smartphone,
} from "lucide-react";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { notifySuccess } from "@/lib/ui/toast";
import { isInstalledAppShellClient } from "@/lib/routing/entry-policy";
import {
  formatApkFileSize,
  type AndroidReleaseInfo,
} from "@/lib/mobile/android-release-shared";
import { cn } from "@/lib/utils";

function AndroidRobotIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M7.5 8.5L5.8 5.6M16.5 8.5L18.2 5.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M5.5 14.5C5.5 10.634 8.41 7.5 12 7.5C15.59 7.5 18.5 10.634 18.5 14.5V16.5C18.5 17.328 17.828 18 17 18H7C6.172 18 5.5 17.328 5.5 16.5V14.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="9.6" cy="12.75" r="1" fill="currentColor" />
      <circle cx="14.4" cy="12.75" r="1" fill="currentColor" />
    </svg>
  );
}

function formatReleaseDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

interface MobileAppDownloadSectionProps {
  release: AndroidReleaseInfo;
}

export function MobileAppDownloadSection({
  release,
}: MobileAppDownloadSectionProps) {
  const formattedSize = formatApkFileSize(release.sizeBytes);
  const formattedDate = formatReleaseDate(release.updatedAt);

  return <section id="download" aria-labelledby="download-heading" className="scroll-mt-32 border-t border-[var(--landing-border)]">
    <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-24 lg:px-10">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--landing-accent-text)]">Take your workspace with you</p>
      <h2 id="download-heading" className="mt-4 font-landing-display text-3xl font-bold tracking-tight sm:text-4xl">At your desk. On your way.</h2>
      <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--landing-muted)]">Use Folionz in your browser, download it for Android, or add it to your iPhone or iPad Home Screen.</p>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <div className="rounded-3xl border border-[var(--landing-border)] bg-[var(--landing-surface)] p-6 sm:p-8">
          <AndroidRobotIcon className="h-7 w-7 text-[var(--landing-accent-text)]" />
          <h3 className="mt-5 text-xl font-bold">Android</h3>
          <p className="mt-2 text-sm leading-relaxed text-[var(--landing-muted)]">Open your study workspace from your Home Screen.</p>
          <a href="/api/download/android" download="Folionz-Android.apk" className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-6 text-sm font-semibold text-[var(--landing-cta-fg)] hover:bg-[var(--landing-cta-hover)]"><Download className="h-4 w-4" aria-hidden="true" />Download for Android</a>
          <details className="mt-5 text-sm text-[var(--landing-muted)]"><summary className="flex min-h-11 cursor-pointer items-center font-medium text-[var(--landing-accent-text)]">Installation &amp; release details</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed"><li>Download and open the APK file.</li><li>Allow installation from your browser if Android asks.</li><li>Open Folionz and sign in.</li></ol>
            <p className="mt-4 text-xs leading-relaxed">Android 7.0 or later. Version {release.versionName}{formattedSize ? " / " + formattedSize : ""}{formattedDate ? " / Updated " + formattedDate : ""}</p>
          </details>
        </div>
        <div className="rounded-3xl border border-[var(--landing-border)] bg-[var(--landing-surface)] p-6 sm:p-8">
          <Smartphone className="h-7 w-7 text-[var(--landing-accent-text)]" aria-hidden="true" />
          <h3 className="mt-5 text-xl font-bold">iPhone &amp; iPad</h3>
          <p className="mt-2 text-sm leading-relaxed text-[var(--landing-muted)]">Add the web app to your Home Screen using Safari. No App Store download needed.</p>
          <details className="mt-6 text-sm text-[var(--landing-muted)]"><summary className="inline-flex min-h-12 cursor-pointer items-center rounded-full border border-[var(--landing-border-strong)] px-6 font-semibold text-[var(--landing-ink)]">How to install on iPhone &amp; iPad</summary>
            <ol className="mt-5 list-decimal space-y-3 pl-5 leading-relaxed"><li>Open folionz.vercel.app in Safari.</li><li>Tap Share, then Add to Home Screen. You may need to scroll through the available actions.</li><li>Tap Add, then open Folionz and sign in.</li></ol>
          </details>
        </div>
      </div>
      <details className="mt-8 rounded-2xl border border-[var(--landing-border)] px-5 text-sm text-[var(--landing-muted)]"><summary className="flex min-h-14 cursor-pointer items-center font-medium text-[var(--landing-ink)]">What works across devices and offline?</summary>
        <div className="max-w-3xl space-y-3 pb-6 leading-relaxed"><p>Sign in to the same account to access your saved subjects, reviewers, and question bank. Study progress, bookmarks, and drafts are stored on each device.</p><p>Previously downloaded materials can be used offline for reading and practice. Sign in and let your device prepare them while online first. Adding, editing, and importing materials requires a connection.</p><p>Offline copies are stored in your browser on this device. Use a device you trust, especially when studying personal material.</p></div>
      </details>
    </div>
  </section>;
}

type MobileBrowserPlatform = "android" | "ios" | "hidden";

function subscribeNoop(): () => void {
  return () => {};
}

function getMobileBrowserPlatformSnapshot(): MobileBrowserPlatform {
  if (typeof window === "undefined") return "hidden";
  if (isInstalledAppShellClient()) return "hidden";

  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "android";
  if (
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  ) {
    return "ios";
  }
  return "hidden";
}

function getMobileBrowserPlatformServerSnapshot(): MobileBrowserPlatform {
  return "hidden";
}

/**
 * Compact mobile-browser helper rendered inside AuthShell ONLY when visiting
 * in an ordinary mobile browser (never inside the installed Android app or
 * installed iPhone/iPad standalone PWA).
 */
export function MobileInstallPromptLink({
  className,
}: {
  className?: string;
}) {
  const platform = React.useSyncExternalStore(
    subscribeNoop,
    getMobileBrowserPlatformSnapshot,
    getMobileBrowserPlatformServerSnapshot
  );
  const [open, setOpen] = React.useState(false);
  const [release, setRelease] = React.useState<{
    available: boolean;
    versionName: string;
    sizeBytes: number | null;
    releaseUrl: string;
  } | null>(null);

  const handleOpen = () => {
    setOpen(true);
    if (!release && platform === "android") {
      void fetch("/api/download/android?meta=1")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data === "object") {
            setRelease({
              available: Boolean(data.available),
              versionName:
                typeof data.versionName === "string"
                  ? data.versionName
                  : "1.0.0",
              sizeBytes:
                typeof data.sizeBytes === "number" ? data.sizeBytes : null,
              releaseUrl:
                typeof data.releaseUrl === "string"
                  ? data.releaseUrl
                  : "https://github.com/zediskaaa/Reviewer-webApp/releases/tag/android-latest",
            });
          }
        })
        .catch(() => {});
    }
  };

  if (platform === "hidden") return null;

  const formattedSize = formatApkFileSize(release?.sizeBytes);

  return (
    <>
      <div className={cn("mt-3 flex justify-center", className)}>
        <button
          type="button"
          onClick={handleOpen}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle/60 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          {platform === "android" ? (
            <>
              <Download className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
              <span>Get Folionz Android app</span>
            </>
          ) : (
            <>
              <PlusSquare className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
              <span>Add Folionz to Home Screen</span>
            </>
          )}
        </button>
      </div>

      <AdaptiveSheet
        open={open}
        onOpenChange={setOpen}
        title={
          platform === "android"
            ? "Install Folionz for Android"
            : "Add Folionz to Home Screen"
        }
        description={
          platform === "android"
            ? "Download the signed Folionz Android app to launch directly into your study workspace."
            : "Install Folionz as a standalone app from Safari — no IPA file needed."
        }
        size="sm"
      >
        {platform === "android" ? (
          <div className="space-y-4">
            <ol className="space-y-2.5 text-sm text-muted-foreground">
              <li>
                1. Download the signed Folionz APK{" "}
                {release?.versionName
                  ? `(v${release.versionName}${
                      formattedSize ? ` · ${formattedSize}` : ""
                    })`
                  : ""}
                .
              </li>
              <li>
                2. Open the downloaded file and approve installation from your
                browser if prompted by Android.
              </li>
              <li>
                3. Open <strong className="font-medium text-foreground">Folionz</strong>{" "}
                from your Home Screen and sign in.
              </li>
            </ol>

            <a
              href="/api/download/android"
              download="Folionz-Android.apk"
              onClick={() => {
                notifySuccess("Downloading Folionz for Android", {
                  description: "Open the downloaded APK file to install.",
                });
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground transition-opacity hover:opacity-90"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download APK for Android
            </a>
          </div>
        ) : (
          <ol className="space-y-3 text-sm text-muted-foreground">
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
                1
              </span>
              <span>
                Open this page in <strong className="font-medium text-foreground">Safari</strong> on your iPhone or iPad.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
                2
              </span>
              <span>
                Tap the <strong className="font-medium text-foreground">Share</strong> icon in Safari&apos;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
                3
              </span>
              <span>
                Scroll down, tap <strong className="font-medium text-foreground">Add to Home Screen</strong>, and confirm <strong className="font-medium text-foreground">Add</strong>.
              </span>
            </li>
          </ol>
        )}
      </AdaptiveSheet>
    </>
  );
}
