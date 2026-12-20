"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { LineArt } from "@/components/ui/spotlight";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { MailIcon } from "@/components/icons/folion-icons";
import { HeroLogoCenterpiece } from "@/components/landing/hero-logo-centerpiece";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { EditorialFeatureShowcases } from "@/components/landing/feature-showcases";
import { MobileAppDownloadSection } from "@/components/landing/mobile-app-download";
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
        <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-24">
          <div className="h-[460px] rounded-[24px] border border-[var(--landing-border)] bg-[var(--landing-surface)]" />
        </div>
      </section>
    ),
  }
);

const ABOUT_PRINCIPLES = [
  { label: "1. Get your AI Prompt", body: "Choose your question types in Smart Import and copy the prompt." },
  { label: "2. Use your AI tool", body: "Send the prompt and your notes, PDF, or slides to an external AI tool, such as ChatGPT, Gemini, or Claude." },
  { label: "3. Import and review", body: "Upload the generated JSON or structured TXT output, check the preview, and save it to your workspace." },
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
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-[var(--landing-cta-bg)] focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-[var(--landing-cta-fg)]"
      >
        Skip to content
      </a>

      {/* =====================================================================
          NAVIGATION — Compact Editorial Header + Scroll-Aware Sliding Indicator
          ===================================================================== */}
      <header
        ref={headerRef}
        data-folion-nav-header="true"
        className="folio-safe-top sticky top-0 z-30 border-b border-[var(--landing-border)] bg-[var(--landing-canvas)]"
      >
        <div className="mx-auto flex h-[60px] max-w-[1180px] items-center justify-between gap-2 px-4 min-[390px]:px-[18px] sm:h-[68px] sm:gap-4 sm:px-6 lg:px-10">
          <a
            href="#top"
            onClick={handleScrollTopClick}
            aria-label="folionz — Scroll to top"
            className="group inline-flex shrink-0 items-center gap-2 rounded-[12px] sm:gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)]"
          >
            <BrandMark size="sm" />
            <span className="font-editorial text-[24px] leading-none tracking-[-0.02em] text-[var(--landing-ink)]">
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
                    "relative py-2 text-sm font-medium transition-colors duration-200 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
              className="pointer-events-none absolute bottom-0 left-0 h-px bg-[var(--landing-accent)] transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            />
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <ThemeToggleButton size="iconSm" className="h-11 w-11" withTooltip />

            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium text-[var(--landing-muted)] transition-colors duration-200 hover:text-[var(--landing-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5 sm:text-[13.5px]"
            >
              Sign in
            </Link>

            <Link
              href="/register"
              className="group inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-full bg-[var(--landing-cta-bg)] px-3.5 text-[13px] font-medium text-[var(--landing-cta-fg)] transition-all duration-200 hover:bg-[var(--landing-cta-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--landing-canvas)] sm:gap-1.5 sm:px-4.5 sm:text-[13.5px]"
            >
              <span>Get started</span>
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
                    "inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "text-[var(--landing-ink)] underline decoration-[var(--landing-accent)] underline-offset-8"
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
          className="relative mx-auto flex max-w-[1180px] items-center px-4 min-[390px]:px-[18px] py-10 sm:px-6 sm:py-16 lg:min-h-[640px] lg:px-10 lg:py-20"
        >
          <div className="grid w-full grid-cols-1 items-center gap-7 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6 md:gap-8 lg:grid-cols-12 lg:gap-8">
            {/* Left Side: Pure Expressive Editorial Typography */}
            <div className="lg:col-span-7">
              <p className="folio-label mb-6">Your personal study workspace</p>
              <h1 id="hero-heading" className="font-editorial text-[48px] font-normal leading-none tracking-[-0.02em] text-[var(--landing-ink)] sm:text-[56px] md:text-[60px] lg:text-[64px] xl:text-[76px]">
                Your study materials.<br /><em className="text-[var(--landing-muted)]">One clear place.</em>
              </h1>
              <p className="mt-7 max-w-[46ch] text-[17px] leading-relaxed text-[var(--landing-muted)]">
                Bring reviewers, flashcards, and practice quizzes into one organized workspace. Keep your subjects together, remember what you learn, and see what needs more practice.
              </p>
            </div>

            {/* Right Side: Borderless 3-Layer Floating Official Logo Sculpture */}
            <div className="min-w-0 lg:col-span-5">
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
          <div className="mx-auto max-w-[1180px] px-4 min-[390px]:px-[18px] py-16 sm:px-6 lg:px-10 sm:py-24">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
              <ScrollReveal variant="rise" className="lg:col-span-4">
                <p className="folio-label">
                  Smart Import
                </p>
                <p className="mt-4 max-w-[28ch] text-sm leading-[1.7] text-[var(--landing-muted)]">
                  Start from your existing materials. Smart Import helps you bring AI-prepared study content into Folionz.
                </p>
              </ScrollReveal>

              <ScrollReveal variant="mask" delayMs={80} className="lg:col-span-8">
                <h2
                  id="about-heading"
                  className="font-editorial text-[36px] font-normal leading-[1.05] tracking-[-0.015em] text-[var(--landing-ink)] sm:text-[44px]"
                >
                  From your materials to a study set.<br />
                  <em className="text-[var(--landing-muted)]">With your AI tool in between.</em>
                </h2>

                <dl className="mt-12 grid grid-cols-1 gap-8 border-t border-[var(--landing-border)] pt-9 sm:grid-cols-3">
                  {ABOUT_PRINCIPLES.map((item) => (
                    <div key={item.label}>
                      <dt className="font-editorial text-[24px] leading-[1.1] text-[var(--landing-ink)]">
                        {item.label}
                      </dt>
                      <dd className="mt-2 text-sm leading-[1.68] text-[var(--landing-muted)]">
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
          <div className="mx-auto max-w-[1180px] px-4 min-[390px]:px-[18px] py-16 sm:px-6 lg:px-10 sm:py-24">
            <ScrollReveal variant="scale">
              <div className="folio-hero relative overflow-hidden rounded-[24px] p-7 sm:p-12">
                <LineArt
                  name="stack"
                  className="-right-20 -top-20 h-80 w-80 sm:h-[28rem] sm:w-[28rem]"
                />

                <div className="relative z-10 max-w-[40rem]">
                  <p className="folio-label mb-28 sm:mb-40">
                    Start with one subject
                  </p>
                  <h2
                    id="closing-cta-heading"
                    className="font-editorial text-[48px] font-normal leading-none tracking-[-0.02em] text-foreground sm:text-[64px]"
                  >
                    Ready when{" "}
                    <em>you are.</em>
                  </h2>
                  <p className="mt-5 max-w-[46ch] text-[15px] leading-[1.72] text-muted-foreground">
                    Create your study workspace and keep every subject,
                    reviewer note, flashcard, and practice quiz in one calm place.
                  </p>

                  <div className="mt-8 flex flex-col items-start gap-3.5 sm:flex-row sm:items-center sm:gap-6">
                    <Button asChild size="lg">
                      <Link href="/register">Get started</Link>
                    </Button>

                    <Link
                      href="/login"
                      className="folio-link inline-flex min-h-[44px] items-center text-sm"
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
            className="group inline-flex flex-wrap items-center gap-2.5 rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark size="sm" />
            <span className="font-editorial text-[22px] leading-none tracking-[-0.02em] text-[var(--landing-ink)]">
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
              <MailIcon className="h-3.5 w-3.5" />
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
