"use client";

import * as React from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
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

  return (
    <section
      id="download"
      aria-labelledby="download-heading"
      className="scroll-mt-20 border-t border-[var(--landing-border)]"
    >
      <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
        <ScrollReveal variant="rise" className="max-w-[38rem]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--landing-accent-text)]">
            Study Anywhere
          </p>
          <h2
            id="download-heading"
            className="font-landing-display mt-3.5 text-[1.95rem] font-extrabold leading-[1.12] tracking-[-0.035em] text-[var(--landing-ink)] sm:text-[2.65rem]"
          >
            Folion on{" "}
            <span className="font-editorial font-normal italic tracking-[-0.015em] text-[var(--landing-accent)] dark:text-[var(--landing-lavender)]">
              Android, iPhone &amp; iPad.
            </span>
          </h2>
          <p className="mt-4 text-[15px] leading-[1.72] text-[var(--landing-muted)] sm:text-[16px]">
            Use the same private account, synced subjects, reviewer notes,
            flashcards, and quiz bank across every device—opening directly to
            your workspace when installed.
          </p>
        </ScrollReveal>

        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
          {/* Android Direct Signed APK Card */}
          <ScrollReveal variant="rise" delayMs={60}>
            <div className="flex h-full flex-col justify-between rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-7 sm:p-8">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--landing-accent-soft)] text-[var(--landing-accent-text)]">
                      <AndroidRobotIcon className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-landing-display text-lg font-bold tracking-[-0.02em] text-[var(--landing-ink)]">
                        Download App for Android
                      </h3>
                      <p className="text-xs text-[var(--landing-subtle)]">
                        Signed release APK · Android 7.0+ (API 24–36)
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center rounded-full border border-[var(--landing-border)] bg-[var(--landing-canvas)] px-3 py-1 text-[11.5px] font-medium tabular-nums text-[var(--landing-muted)]">
                    v{release.versionName}
                    {formattedSize ? ` · ${formattedSize}` : ""}
                  </span>
                </div>

                <p className="mt-5 text-[14px] leading-[1.68] text-[var(--landing-muted)]">
                  Install the native Android application shell backed by
                  Folion&apos;s secure production workspace, complete with
                  system Back navigation, offline fallback screen, and synced
                  light/dark system bars.
                </p>

                <ol className="mt-5 space-y-2.5 border-t border-[var(--landing-border)] pt-5 text-[13.5px] text-[var(--landing-muted)]">
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--landing-accent-soft)] text-[11px] font-semibold text-[var(--landing-accent-text)]">
                      1
                    </span>
                    <span>
                      Tap <strong className="font-medium text-[var(--landing-ink)]">Download for Android</strong> to get the latest signed APK build automatically updated on every release.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--landing-accent-soft)] text-[11px] font-semibold text-[var(--landing-accent-text)]">
                      2
                    </span>
                    <span>
                      Open the downloaded <code className="rounded bg-[var(--landing-canvas)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--landing-ink)]">.apk</code> file and allow your browser to install apps if Android prompts you.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--landing-accent-soft)] text-[11px] font-semibold text-[var(--landing-accent-text)]">
                      3
                    </span>
                    <span>
                      Launch <strong className="font-medium text-[var(--landing-ink)]">Folion</strong> from your Home Screen and sign in directly to your workspace.
                    </span>
                  </li>
                </ol>
              </div>

              <div className="mt-7 space-y-3 border-t border-[var(--landing-border)] pt-6">
                <div className="flex flex-wrap items-center gap-3">
                  {release.available ? (
                    <a
                      href="/api/download/android"
                      className="group inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-6 text-[14.5px] font-semibold text-[var(--landing-cta-fg)] shadow-[0_14px_28px_-14px_rgba(37,28,50,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--landing-cta-hover)] active:translate-y-0 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-surface)]"
                    >
                      <Download
                        className="h-4 w-4 transition-transform duration-200 group-hover:translate-y-0.5 motion-reduce:transform-none"
                        aria-hidden="true"
                      />
                      <span>Download for Android</span>
                    </a>
                  ) : (
                    <a
                      href={release.releaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--landing-border-strong)] bg-[var(--landing-canvas)] px-6 text-[14.5px] font-semibold text-[var(--landing-ink)] transition-colors hover:border-[var(--landing-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Android APK releases</span>
                      <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                    </a>
                  )}

                  {formattedDate ? (
                    <span className="text-xs text-[var(--landing-subtle)]">
                      Updated {formattedDate}
                    </span>
                  ) : !release.available ? (
                    <span className="text-xs text-[var(--landing-subtle)]">
                      Auto-publishes on next GitHub release build
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[var(--landing-subtle)]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--landing-accent-text)]" aria-hidden="true" />
                    <span>HTTPS-only · Minimal permissions (Internet only)</span>
                  </span>
                  {release.sha256 ? (
                    <span
                      className="font-mono text-[11px]"
                      title={`SHA-256: ${release.sha256}`}
                    >
                      SHA-256: {release.sha256.slice(0, 12)}…
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </ScrollReveal>

          {/* iPhone & iPad Installable PWA Card */}
          <ScrollReveal variant="rise" delayMs={120}>
            <div className="flex h-full flex-col justify-between rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-7 sm:p-8">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--landing-accent-soft)] text-[var(--landing-accent-text)]">
                      <Smartphone className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-landing-display text-lg font-bold tracking-[-0.02em] text-[var(--landing-ink)]">
                        Install on iPhone &amp; iPad
                      </h3>
                      <p className="text-xs text-[var(--landing-subtle)]">
                        Safari Progressive Web App · No IPA required
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center rounded-full border border-[var(--landing-border)] bg-[var(--landing-canvas)] px-3 py-1 text-[11.5px] font-medium text-[var(--landing-muted)]">
                    Standalone PWA
                  </span>
                </div>

                <p className="mt-5 text-[14px] leading-[1.68] text-[var(--landing-muted)]">
                  Apple officially supports adding web apps directly to your
                  Home Screen in Safari. Once added, Folion launches full-screen
                  with its official icon and enters your workspace directly.
                </p>

                <ol className="mt-5 space-y-3 border-t border-[var(--landing-border)] pt-5 text-[13.5px] text-[var(--landing-muted)]">
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--landing-accent-soft)] text-[11px] font-semibold text-[var(--landing-accent-text)]">
                      1
                    </span>
                    <span>
                      Open <strong className="font-medium text-[var(--landing-ink)]">folionz.vercel.app</strong> in{" "}
                      <strong className="font-medium text-[var(--landing-ink)]">Safari</strong> on your iPhone or iPad.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--landing-accent-soft)] text-[11px] font-semibold text-[var(--landing-accent-text)]">
                      2
                    </span>
                    <span className="inline-flex flex-wrap items-center gap-1">
                      Tap the{" "}
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--landing-border)] bg-[var(--landing-canvas)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--landing-ink)]">
                        <Share className="h-3 w-3" aria-hidden="true" />
                        Share
                      </span>{" "}
                      button, then choose{" "}
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--landing-border)] bg-[var(--landing-canvas)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--landing-ink)]">
                        <PlusSquare className="h-3 w-3" aria-hidden="true" />
                        Add to Home Screen
                      </span>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--landing-accent-soft)] text-[11px] font-semibold text-[var(--landing-accent-text)]">
                      3
                    </span>
                    <span>
                      Tap <strong className="font-medium text-[var(--landing-ink)]">Add</strong>, then open{" "}
                      <strong className="font-medium text-[var(--landing-ink)]">Folion</strong> from your Home Screen to study in standalone mode.
                    </span>
                  </li>
                </ol>
              </div>

              <div className="mt-7 border-t border-[var(--landing-border)] pt-6">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[var(--landing-subtle)]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-[var(--landing-accent-text)]"
                      aria-hidden="true"
                    />
                    <span>Full-screen safe-area layout</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-[var(--landing-accent-text)]"
                      aria-hidden="true"
                    />
                    <span>Automatic web updates</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-[var(--landing-accent-text)]"
                      aria-hidden="true"
                    />
                    <span>No private data in SW cache</span>
                  </span>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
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
              <span>Get Folion Android app</span>
            </>
          ) : (
            <>
              <PlusSquare className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
              <span>Add Folion to Home Screen</span>
            </>
          )}
        </button>
      </div>

      <AdaptiveSheet
        open={open}
        onOpenChange={setOpen}
        title={
          platform === "android"
            ? "Install Folion for Android"
            : "Add Folion to Home Screen"
        }
        description={
          platform === "android"
            ? "Download the signed Folion Android app to launch directly into your study workspace."
            : "Install Folion as a standalone app from Safari — no IPA file needed."
        }
        size="sm"
      >
        {platform === "android" ? (
          <div className="space-y-4">
            <ol className="space-y-2.5 text-sm text-muted-foreground">
              <li>
                1. Download the signed Folion APK{" "}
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
                3. Open <strong className="font-medium text-foreground">Folion</strong>{" "}
                from your Home Screen and sign in.
              </li>
            </ol>

            {release && !release.available ? (
              <a
                href={release.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                View Android releases
              </a>
            ) : (
              <a
                href="/api/download/android"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground transition-opacity hover:opacity-90"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download APK for Android
              </a>
            )}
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
