"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Download } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { MailIcon } from "@/components/icons/folion-icons";
import { HeroLogoCenterpiece } from "@/components/landing/hero-logo-centerpiece";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { EditorialFeatureShowcases } from "@/components/landing/feature-showcases";
import { MobileAppDownloadSection } from "@/components/landing/mobile-app-download";
import { notifySuccess } from "@/lib/ui/toast";
import {
  FALLBACK_ANDROID_RELEASE,
  type AndroidReleaseInfo,
} from "@/lib/mobile/android-release-shared";
import { isInstalledAppShellClient } from "@/lib/routing/entry-policy";
import {
  LANDING_NAV_SECTIONS,
  resolveActiveLandingSection,
  type LandingSectionId,
  type SectionPositionMetric,
} from "@/lib/ui/landing-scroll-spy";
import {
  attachEditorialWheelScroll,
  cancelActiveSmoothScroll,
  smoothScrollToSection,
  smoothScrollToTop,
} from "@/lib/ui/smooth-scroll";
import { cn } from "@/lib/utils";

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
        className="scroll-mt-20 border-t border-[var(--landing-border)]"
      >
        <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
          <div className="h-[460px] rounded-[28px] border border-[var(--landing-border)] bg-[var(--landing-surface)]" />
        </div>
      </section>
    ),
  }
);

const ABOUT_PRINCIPLES = [
  {
    label: "Private by architecture",
    body: "Subjects, reviewer notes, flashcards, and quiz records stay isolated strictly to your authenticated workspace with row-level protection.",
  },
  {
    label: "Offline-ready local cache",
    body: "Reviewers, local drafts, mistakes, bookmarks, and SM-2 progress stay responsive in browser storage—even when your connection drops.",
  },
  {
    label: "Adaptive across devices & themes",
    body: "Switch effortlessly between daylight and deep charcoal dark mode, with a desktop workspace and floating mobile navigation dock.",
  },
] as const;

interface EditorialLandingPageProps {
  androidRelease?: AndroidReleaseInfo;
}

export function EditorialLandingPage({
  androidRelease = FALLBACK_ANDROID_RELEASE,
}: EditorialLandingPageProps) {
  const router = useRouter();
  const headerRef = React.useRef<HTMLElement | null>(null);
  const navRef = React.useRef<HTMLElement | null>(null);
  const indicatorRef = React.useRef<HTMLSpanElement | null>(null);
  const navItemRefs = React.useRef<
    Partial<Record<LandingSectionId, HTMLAnchorElement | null>>
  >({});

  // Locks scroll-spy updates briefly while a clicked nav link smoothly animates
  // so the sliding indicator never flickers across intermediate sections.
  const programmaticTargetRef = React.useRef<LandingSectionId | "top" | null>(
    null
  );

  const [activeSection, setActiveSection] =
    React.useState<LandingSectionId | null>(null);
  const activeSectionRef = React.useRef<LandingSectionId | null>(null);
  const scheduleEvaluateRef = React.useRef<() => void>(() => {});

  // Safety guard for installed standalone PWAs or future native mobile wrappers
  // so installed shells bypass the landing surface and enter /login cleanly.
  React.useEffect(() => {
    if (isInstalledAppShellClient()) {
      router.replace("/login");
    }
  }, [router]);

  // Attach silky framerate-independent manual wheel scrolling exclusively on the landing page
  React.useEffect(() => {
    return attachEditorialWheelScroll();
  }, []);

  // Update sliding underline directly on the DOM node (zero extra React re-renders)
  const syncIndicatorGeometry = React.useCallback(
    (sectionId: LandingSectionId | null) => {
      const indicatorEl = indicatorRef.current;
      if (!indicatorEl) return;

      if (!sectionId) {
        indicatorEl.style.opacity = "0";
        return;
      }
      const linkEl = navItemRefs.current[sectionId];
      if (!linkEl) return;

      indicatorEl.style.width = `${linkEl.offsetWidth}px`;
      indicatorEl.style.transform = `translate3d(${linkEl.offsetLeft}px, 0, 0)`;
      indicatorEl.style.opacity = "1";
    },
    []
  );

  React.useEffect(() => {
    activeSectionRef.current = activeSection;
    syncIndicatorGeometry(activeSection);
  }, [activeSection, syncIndicatorGeometry]);

  // Scroll-aware active section detection synchronized with actual scroll position
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    let rafId: number | null = null;

    const evaluateActiveSection = () => {
      rafId = null;
      if (programmaticTargetRef.current !== null) {
        return;
      }

      const headerHeight =
        headerRef.current?.getBoundingClientRect().height ?? 68;
      const currentScrollY = window.scrollY || window.pageYOffset || 0;
      const sections: SectionPositionMetric[] = [];

      for (const item of LANDING_NAV_SECTIONS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        sections.push({
          id: item.id,
          top: rect.top + currentScrollY,
        });
      }

      const next = resolveActiveLandingSection({
        scrollY: currentScrollY,
        viewportHeight: window.innerHeight,
        documentHeight: document.documentElement.scrollHeight,
        headerHeight,
        sections,
      });

      setActiveSection((prev) => (prev === next ? prev : next));
    };

    const scheduleEvaluate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(evaluateActiveSection);
    };
    scheduleEvaluateRef.current = scheduleEvaluate;

    const handleResize = () => {
      scheduleEvaluate();
      syncIndicatorGeometry(activeSectionRef.current);
    };

    // Sync initial hash navigation cleanly on load if present
    const initialHash = window.location.hash.replace(/^#/, "");
    if (
      initialHash === "features" ||
      initialHash === "experience" ||
      initialHash === "about" ||
      initialHash === "download"
    ) {
      window.requestAnimationFrame(() => {
        const headerHeight =
          headerRef.current?.getBoundingClientRect().height ?? 68;
        programmaticTargetRef.current = initialHash;
        setActiveSection(initialHash);
        smoothScrollToSection(initialHash, headerHeight, {
          onComplete: () => {
            programmaticTargetRef.current = null;
            scheduleEvaluate();
          },
          onInterrupt: () => {
            programmaticTargetRef.current = null;
            scheduleEvaluate();
          },
        });
      });
    } else {
      scheduleEvaluate();
    }

    window.addEventListener("scroll", scheduleEvaluate, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });

    // Re-evaluate once lazy-loaded InteractiveLandingDemos mounts & settles height
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(scheduleEvaluate);
      observer.observe(document.body);
    }

    return () => {
      cancelActiveSmoothScroll(false);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleEvaluate);
      window.removeEventListener("resize", handleResize);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScrollTopClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    programmaticTargetRef.current = "top";
    setActiveSection(null);
    smoothScrollToTop({
      onComplete: () => {
        programmaticTargetRef.current = null;
      },
      onInterrupt: () => {
        programmaticTargetRef.current = null;
        scheduleEvaluateRef.current();
      },
    });
  };

  const handleSectionLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: LandingSectionId
  ) => {
    event.preventDefault();
    const headerHeight =
      headerRef.current?.getBoundingClientRect().height ?? 68;
    programmaticTargetRef.current = sectionId;
    setActiveSection(sectionId);
    smoothScrollToSection(sectionId, headerHeight, {
      onComplete: () => {
        programmaticTargetRef.current = null;
      },
      onInterrupt: () => {
        programmaticTargetRef.current = null;
        scheduleEvaluateRef.current();
      },
    });
  };

  return (
    <div
      id="top"
      className="folio-landing-surface relative min-h-screen overflow-x-clip selection:bg-[var(--landing-accent-soft)] selection:text-[var(--landing-accent-text)]"
    >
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
          NAVIGATION — Compact Editorial Header + Scroll-Aware Sliding Indicator
          ===================================================================== */}
      <header
        ref={headerRef}
        data-folion-nav-header="true"
        className="folio-safe-top sticky top-0 z-30 border-b border-[var(--landing-border)] bg-[var(--landing-canvas)]/88 backdrop-blur-md"
      >
        <div className="mx-auto flex h-[60px] max-w-[1180px] items-center justify-between gap-2 px-4 min-[390px]:px-[18px] sm:h-[68px] sm:gap-4 sm:px-6 lg:px-10">
          <a
            href="#top"
            onClick={handleScrollTopClick}
            aria-label="folionz — Scroll to top"
            className="group inline-flex shrink-0 items-center gap-2 rounded-xl sm:gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)]"
          >
            <BrandMark size="sm" />
            <span className="font-landing-display text-[17.5px] font-extrabold leading-none tracking-[-0.04em] text-[var(--landing-ink)] transition-opacity duration-200 group-hover:opacity-85 sm:text-[19px]">
              folion<span className="text-[var(--landing-accent)]">z</span>
            </span>
          </a>

          <nav
            ref={navRef}
            aria-label="Primary landing navigation"
            className="relative hidden items-center gap-8 md:flex"
          >
            {LANDING_NAV_SECTIONS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  ref={(node) => {
                    navItemRefs.current[item.id] = node;
                  }}
                  href={`#${item.id}`}
                  aria-current={isActive ? "location" : undefined}
                  onClick={(event) => handleSectionLinkClick(event, item.id)}
                  className={cn(
                    "relative py-2 text-[13.5px] font-medium transition-colors duration-200 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "text-[var(--landing-ink)]"
                      : "text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                  )}
                >
                  {item.label}
                </a>
              );
            })}

            {/* Refined GPU-accelerated Sliding Active Tab Indicator */}
            <span
              ref={indicatorRef}
              aria-hidden="true"
              style={{
                width: "0px",
                transform: "translate3d(0px, 0, 0)",
                opacity: 0,
              }}
              className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-[var(--landing-accent)] transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            />
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <ThemeToggleButton size="iconSm" withTooltip />

            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5 sm:text-[13.5px]"
            >
              Sign in
            </Link>

            <Link
              href="/register"
              className="group inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-full bg-[var(--landing-cta-bg)] px-3.5 text-[13px] font-semibold text-[var(--landing-cta-fg)] transition-all duration-200 hover:bg-[var(--landing-cta-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)] sm:gap-1.5 sm:px-4.5 sm:text-[13.5px]"
            >
              <span>Get started</span>
              <ArrowUpRight
                className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>

        {/* Compact Mobile Section Navigation Bar (phones & small tablets) */}
        <nav
          aria-label="Mobile landing navigation"
          className="border-t border-[var(--landing-border)]/70 md:hidden"
        >
          <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-1 overflow-x-auto px-4 min-[390px]:px-[18px] py-1.5 sm:px-6 folio-no-scrollbar">
            {LANDING_NAV_SECTIONS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={isActive ? "location" : undefined}
                  onClick={(event) => handleSectionLinkClick(event, item.id)}
                  className={cn(
                    "inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-full px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-[var(--landing-accent-soft)] text-[var(--landing-accent-text)]"
                      : "text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                  )}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        </nav>
      </header>

      <main id="landing-main">
        {/* ===================================================================
            HERO SECTION — Pure Minimal Editorial Split Composition
            =================================================================== */}
        <section
          aria-labelledby="hero-heading"
          className="relative mx-auto flex max-w-[1180px] items-center px-4 min-[390px]:px-[18px] py-10 sm:px-6 sm:py-16 lg:min-h-[calc(100svh-68px)] lg:px-10 lg:py-24"
        >
          <div className="grid w-full grid-cols-1 items-center gap-7 sm:gap-10 lg:grid-cols-12 lg:gap-8">
            {/* Left Side: Pure Expressive Editorial Typography */}
            <div className="order-2 text-center lg:order-1 lg:col-span-6 lg:text-left">
              <h1
                id="hero-heading"
                className="text-[2.65rem] leading-[1.0] tracking-[-0.045em] text-[var(--landing-ink)] sm:text-[4.2rem] lg:text-[5.1rem]"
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

              <p className="folio-editorial-reveal-3 mx-auto mt-5 max-w-[40ch] text-[15px] leading-[1.7] text-[var(--landing-muted)] sm:mt-7 sm:text-[18px] sm:leading-[1.74] lg:mx-0">
                Your notes, flashcards, and practice quizzes. One thoughtfully
                organized space for learning.
              </p>

              <div className="folio-editorial-reveal-3 mt-7 flex flex-col items-stretch justify-center gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center lg:justify-start">
                <Link
                  href="/register"
                  className="group inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-6 text-[14.5px] font-semibold text-[var(--landing-cta-fg)] shadow-[0_14px_28px_-14px_rgba(37,28,50,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--landing-cta-hover)] active:translate-y-0 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)] sm:w-auto"
                >
                  <span>Open workspace</span>
                  <ArrowUpRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                    aria-hidden="true"
                  />
                </Link>

                <a
                  href="/api/download/android"
                  download="Folionz-Android.apk"
                  onClick={() => {
                    notifySuccess("Downloading Folionz for Android", {
                      description: `Folionz v${androidRelease.versionName} APK download started.`,
                    });
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-[var(--landing-border-strong)] bg-[var(--landing-surface)] px-5 text-[14px] font-medium text-[var(--landing-ink)] transition-colors duration-200 hover:border-[var(--landing-accent)] hover:text-[var(--landing-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download for Android</span>
                </a>
              </div>
            </div>

            {/* Right Side: Borderless 3-Layer Floating Official Logo Sculpture */}
            <div className="order-1 flex items-center justify-center lg:order-2 lg:col-span-6">
              <HeroLogoCenterpiece />
            </div>
          </div>
        </section>

        {/* ===================================================================
            01 — ALTERNATING AUTHENTIC FEATURE SHOWCASES (#features)
            =================================================================== */}
        <EditorialFeatureShowcases />

        {/* ===================================================================
            02 — INTERACTIVE REAL COMPONENT DEMONSTRATIONS (#experience)
            =================================================================== */}
        <InteractiveLandingDemos />

        {/* ===================================================================
            03 — PRODUCT ARCHITECTURE & PHILOSOPHY (#about)
            =================================================================== */}
        <section
          id="about"
          aria-labelledby="about-heading"
          className="scroll-mt-20 border-t border-[var(--landing-border)]"
        >
          <div className="mx-auto max-w-[1180px] px-4 min-[390px]:px-[18px] py-16 sm:px-6 lg:px-10 sm:py-32">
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
            04 — ANDROID APK DOWNLOAD & IPHONE / IPAD PWA INSTALL (#download)
            =================================================================== */}
        <MobileAppDownloadSection release={androidRelease} />

        {/* ===================================================================
            FINAL CALL TO ACTION
            =================================================================== */}
        <section
          aria-labelledby="closing-cta-heading"
          className="border-t border-[var(--landing-border)]"
        >
          <div className="mx-auto max-w-[1180px] px-4 min-[390px]:px-[18px] py-16 sm:px-6 lg:px-10 sm:py-32">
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
      <footer className="border-t border-[var(--landing-border)] pb-[var(--folion-safe-bottom)]">
        <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 px-4 min-[390px]:px-[18px] py-10 text-xs text-[var(--landing-subtle)] sm:px-6 lg:px-10 md:flex-row md:items-center">
          <a
            href="#top"
            onClick={handleScrollTopClick}
            aria-label="folionz — Scroll back to top"
            className="group inline-flex flex-wrap items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark size="sm" />
            <span className="font-landing-display text-[15px] font-extrabold tracking-[-0.03em] text-[var(--landing-ink)]">
              folion<span className="text-[var(--landing-accent)]">z</span>
            </span>
            <span aria-hidden="true" className="text-[var(--landing-border-strong)]">
              ·
            </span>
            <span>Your knowledge, organized.</span>
          </a>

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
              href="/delete-account"
              className="transition-colors hover:text-[var(--landing-ink)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Delete Account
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
