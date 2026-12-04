"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { MailIcon } from "@/components/icons/folion-icons";
import { HeroLogoCenterpiece } from "@/components/landing/hero-logo-centerpiece";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { EditorialFeatureShowcases } from "@/components/landing/feature-showcases";
import { isInstalledAppShellClient } from "@/lib/routing/entry-policy";

const InteractiveLandingDemos = dynamic(
  () =>
    import("@/components/landing/interactive-demos").then(
      (mod) => mod.InteractiveLandingDemos
    ),
  {
    loading: () => (
      <section
        id="experience"
        aria-label="Loading interactive preview"
        className="border-t border-[var(--landing-border)]"
      >
        <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
          <div className="h-[440px] rounded-[28px] border border-[var(--landing-border)] bg-[var(--landing-surface)]" />
        </div>
      </section>
    ),
  }
);

const HERO_CHAPTER_INDEX = [
  { number: "01", label: "Organize", href: "#showcase-organize" },
  { number: "02", label: "Review", href: "#showcase-review" },
  { number: "03", label: "Remember", href: "#showcase-remember" },
  { number: "04", label: "Practice", href: "#showcase-practice" },
] as const;

const ABOUT_PRINCIPLES = [
  {
    label: "Private by architecture",
    body: "Subjects, reviewer notes, flashcards, and quiz records stay scoped strictly to your authenticated workspace.",
  },
  {
    label: "Built for deep study flow",
    body: "Move from reading structured notes in Focus Mode straight into spaced flashcards and targeted exam drills.",
  },
  {
    label: "Calm across light and dark",
    body: "Warm editorial daylight and calibrated deep charcoal dark mode switch seamlessly without interrupting concentration.",
  },
] as const;

export function EditorialLandingPage() {
  const router = useRouter();

  // Safety guard for installed standalone PWAs or future native mobile wrappers
  // so installed shells bypass the landing surface and enter /login cleanly.
  React.useEffect(() => {
    if (isInstalledAppShellClient()) {
      router.replace("/login");
    }
  }, [router]);

  return (
    <div className="folio-landing-surface relative min-h-screen selection:bg-[var(--landing-accent-soft)] selection:text-[var(--landing-accent-text)]">
      {/* Skip Navigation Link for Keyboard Users */}
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-[var(--landing-cta-bg)] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--landing-cta-fg)]"
      >
        Skip to content
      </a>

      {/* Soft Calibrated Top Ambient Luminance */}
      <div
        aria-hidden="true"
        style={{ background: "var(--landing-ambient-top)" }}
        className="pointer-events-none fixed inset-x-0 top-0 h-[520px]"
      />

      {/* =====================================================================
          NAVIGATION — Compact Minimal Editorial Header
          ===================================================================== */}
      <header className="sticky top-0 z-30 border-b border-[var(--landing-border)] bg-[var(--landing-canvas)]/84 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1180px] items-center justify-between gap-4 px-6 sm:px-10">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)]"
          >
            <BrandMark size="sm" />
            <span className="font-landing-display text-[19px] font-extrabold leading-none tracking-[-0.04em] text-[var(--landing-ink)]">
              folion<span className="text-[var(--landing-accent)]">z</span>
            </span>
          </Link>

          <nav
            aria-label="Primary landing navigation"
            className="hidden items-center gap-8 md:flex"
          >
            <a
              href="#features"
              className="text-[13.5px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Features
            </a>
            <a
              href="#experience"
              className="text-[13.5px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Experience
            </a>
            <a
              href="#about"
              className="text-[13.5px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              About
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggleButton size="iconSm" withTooltip />

            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-full px-3.5 text-[13.5px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Sign in
            </Link>

            <Link
              href="/register"
              className="group inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--landing-cta-bg)] px-4.5 text-[13.5px] font-semibold text-[var(--landing-cta-fg)] transition-all duration-200 hover:bg-[var(--landing-cta-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)]"
            >
              <span>Get started</span>
              <ArrowUpRight
                className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main">
        {/* ===================================================================
            HERO SECTION — Minimal Editorial Luxury Split Composition
            =================================================================== */}
        <section
          aria-labelledby="hero-heading"
          className="relative mx-auto max-w-[1180px] px-6 pt-12 pb-12 sm:px-10 sm:pt-18 sm:pb-16 lg:pt-22 lg:pb-18"
        >
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8">
            {/* Left Side: Expressive Editorial Typography */}
            <div className="order-2 text-center lg:order-1 lg:col-span-6 lg:text-left">
              <p className="folio-editorial-reveal-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--landing-subtle)]">
                Your Personal Study Workspace
              </p>

              <h1
                id="hero-heading"
                className="mt-6 text-[3.1rem] leading-[0.98] tracking-[-0.045em] text-[var(--landing-ink)] sm:text-[4.2rem] lg:text-[4.85rem]"
              >
                <span className="folio-line-mask">
                  <span className="folio-mask-line-1 font-landing-display font-extrabold">
                    Make room
                  </span>
                </span>
                <span className="folio-line-mask">
                  <span className="folio-mask-line-2 font-landing-display font-extrabold">
                    for what
                  </span>
                </span>
                <span className="folio-line-mask mt-0.5">
                  <span className="folio-mask-line-3 font-editorial text-[1.12em] font-normal italic leading-[0.96] tracking-[-0.015em] text-[var(--landing-accent)] dark:text-[var(--landing-lavender)]">
                    matters.
                  </span>
                </span>
              </h1>

              <p className="folio-editorial-reveal-3 mx-auto mt-7 max-w-[40ch] text-[16px] leading-[1.72] text-[var(--landing-muted)] sm:text-[17.5px] lg:mx-0">
                Your notes, flashcards, and practice quizzes. One thoughtfully
                organized space for learning.
              </p>

              <div className="folio-editorial-reveal-4 mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6 lg:justify-start">
                <Link
                  href="/register"
                  className="group inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-7 text-[15px] font-semibold text-[var(--landing-cta-fg)] shadow-[0_14px_30px_-14px_rgba(37,28,50,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--landing-cta-hover)] active:translate-y-0 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)] sm:w-auto"
                >
                  <span>Open your workspace</span>
                  <ArrowUpRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                    aria-hidden="true"
                  />
                </Link>

                <a
                  href="#features"
                  className="group inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 text-[14.5px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Explore features</span>
                  <ArrowDown
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-y-0.5 motion-reduce:transform-none"
                    aria-hidden="true"
                  />
                </a>
              </div>
            </div>

            {/* Right Side: Sculptural Dimensional Official Logo Centerpiece */}
            <div className="order-1 flex items-center justify-center lg:order-2 lg:col-span-6">
              <HeroLogoCenterpiece />
            </div>
          </div>

          {/* Editorial Chapter Index Strip (01 — Organize ... 04 — Practice) */}
          <nav
            aria-label="Study workflow overview"
            className="folio-editorial-reveal-5 mt-14 grid grid-cols-2 gap-4 border-t border-[var(--landing-border)] pt-6 sm:mt-18 sm:grid-cols-4"
          >
            {HERO_CHAPTER_INDEX.map((chapter) => (
              <a
                key={chapter.number}
                href={chapter.href}
                className="group flex items-center gap-2.5 py-1 text-[13px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="font-mono text-[11.5px] text-[var(--landing-subtle)] transition-colors group-hover:text-[var(--landing-accent-text)] tabular-nums">
                  {chapter.number}
                </span>
                <span
                  aria-hidden="true"
                  className="h-px w-3.5 bg-[var(--landing-border-strong)] transition-all duration-200 group-hover:w-5 group-hover:bg-[var(--landing-accent)]"
                />
                <span>{chapter.label}</span>
              </a>
            ))}
          </nav>
        </section>

        {/* ===================================================================
            PRODUCT INTRODUCTION (#about)
            =================================================================== */}
        <section
          id="about"
          aria-labelledby="about-heading"
          className="border-t border-[var(--landing-border)]"
        >
          <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
              <ScrollReveal variant="rise" className="lg:col-span-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--landing-subtle)]">
                  About folionz
                </p>
                <p className="mt-4 max-w-[28ch] text-sm leading-[1.7] text-[var(--landing-muted)]">
                  A personal study workspace built to remove friction between taking
                  clear notes and remembering them when it counts.
                </p>
              </ScrollReveal>

              <ScrollReveal variant="mask" delayMs={80} className="lg:col-span-8">
                <h2
                  id="about-heading"
                  className="font-landing-display text-[1.75rem] font-bold leading-[1.2] tracking-[-0.03em] text-[var(--landing-ink)] sm:text-[2.35rem]"
                >
                  Most study tools scatter your focus across disconnected apps.{" "}
                  <span className="font-editorial font-normal italic tracking-[-0.01em] text-[var(--landing-accent-text)]">
                    folionz brings your library together
                  </span>
                  —from structured subjects to spaced recall and exam rehearsal.
                </h2>

                <dl className="mt-12 grid grid-cols-1 gap-8 border-t border-[var(--landing-border)] pt-9 sm:grid-cols-3">
                  {ABOUT_PRINCIPLES.map((item) => (
                    <div key={item.label}>
                      <dt className="font-landing-display text-sm font-bold tracking-[-0.015em] text-[var(--landing-ink)]">
                        {item.label}
                      </dt>
                      <dd className="mt-2 text-[13.5px] leading-[1.68] text-[var(--landing-muted)]">
                        {item.body}
                      </dd>
                    </div>
                  ))}
                </dl>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* ===================================================================
            ALTERNATING EDITORIAL FEATURE SHOWCASES (#features)
            =================================================================== */}
        <EditorialFeatureShowcases />

        {/* ===================================================================
            INTERACTIVE LOCAL DEMONSTRATIONS (#experience)
            =================================================================== */}
        <InteractiveLandingDemos />

        {/* ===================================================================
            FINAL CALL TO ACTION
            =================================================================== */}
        <section
          aria-labelledby="closing-cta-heading"
          className="border-t border-[var(--landing-border)]"
        >
          <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
            <ScrollReveal variant="scale">
              <div className="relative overflow-hidden rounded-[30px] border border-[var(--landing-border)] bg-[var(--landing-surface)] px-7 py-16 text-center shadow-[0_28px_72px_-40px_rgba(37,28,50,0.22)] dark:shadow-[0_32px_78px_-34px_rgba(0,0,0,0.72)] sm:px-14 sm:py-22">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_56%_at_50%_0%,rgba(198,172,238,0.24),transparent_72%)] dark:bg-[radial-gradient(ellipse_62%_56%_at_50%_0%,rgba(166,133,232,0.16),transparent_72%)]"
                />

                <div className="relative z-10 mx-auto max-w-[34rem]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--landing-accent-text)]">
                    Begin Quietly
                  </p>
                  <h2
                    id="closing-cta-heading"
                    className="font-landing-display mt-4 text-[2.2rem] font-extrabold leading-[1.06] tracking-[-0.04em] text-[var(--landing-ink)] sm:text-[3.1rem]"
                  >
                    Ready when{" "}
                    <span className="font-editorial font-normal italic tracking-[-0.015em] text-[var(--landing-accent)] dark:text-[var(--landing-lavender)]">
                      you are.
                    </span>
                  </h2>
                  <p className="mx-auto mt-5 max-w-[42ch] text-[15px] leading-[1.72] text-[var(--landing-muted)] sm:text-[16px]">
                    Open your private study workspace and keep every subject,
                    reviewer note, flashcard, and practice quiz in one calm place.
                  </p>

                  <div className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row sm:gap-5">
                    <Link
                      href="/register"
                      className="group inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-7 text-[15px] font-semibold text-[var(--landing-cta-fg)] shadow-[0_14px_30px_-14px_rgba(37,28,50,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--landing-cta-hover)] active:translate-y-0 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-surface)] sm:w-auto"
                    >
                      <span>Open your workspace</span>
                      <ArrowUpRight
                        className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                        aria-hidden="true"
                      />
                    </Link>

                    <Link
                      href="/login"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full px-4 text-[14.5px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Already have an account? Sign in
                    </Link>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      {/* =====================================================================
          COMPACT EDITORIAL FOOTER
          ===================================================================== */}
      <footer className="border-t border-[var(--landing-border)]">
        <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 px-6 py-10 text-xs text-[var(--landing-subtle)] sm:px-10 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandMark size="sm" />
            <span className="font-landing-display text-[15px] font-extrabold tracking-[-0.03em] text-[var(--landing-ink)]">
              folion<span className="text-[var(--landing-accent)]">z</span>
            </span>
            <span aria-hidden="true" className="text-[var(--landing-border-strong)]">
              ·
            </span>
            <span>Your knowledge, organized.</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <a
              href="mailto:zediskaaa@gmail.com"
              className="inline-flex items-center gap-1.5 font-medium text-[var(--landing-muted)] transition-colors hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MailIcon className="h-3.5 w-3.5 text-[var(--landing-accent-text)]" />
              <span>zediskaaa@gmail.com</span>
            </a>
            <Link
              href="/terms"
              className="transition-colors hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Terms &amp; Conditions
            </Link>
            <Link
              href="/privacy"
              className="transition-colors hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Privacy Policy
            </Link>
            <Link
              href="/login"
              className="transition-colors hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="font-medium text-[var(--landing-ink)] transition-colors hover:text-[var(--landing-accent-text)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Get started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
