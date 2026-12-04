"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { HeroLogoCenterpiece } from "@/components/landing/hero-logo-centerpiece";
import {
  FlashcardsIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";

interface CraftPillar {
  index: string;
  title: string;
  description: string;
  detail: string;
  icon: FolionIconComponent;
}

const CRAFT_PILLARS: CraftPillar[] = [
  {
    index: "01",
    title: "Structured Reviewers",
    description:
      "Compose long-form study notes with clear hierarchy, tables, callouts, and high-detail diagrams inside a distraction-free reading surface.",
    detail: "Focus Mode · Instant Find · Local-first cache",
    icon: ReviewersIcon,
  },
  {
    index: "02",
    title: "Active Recall Studio",
    description:
      "Turn selected passages into Basic, Cloze deletion, or Image Occlusion flashcards guided by calibrated SM-2 spaced repetition.",
    detail: "Instant Cloze · Diagram masking · Daily queue",
    icon: FlashcardsIcon,
  },
  {
    index: "03",
    title: "Exam Readiness",
    description:
      "Practice across six question formats, isolate recurring mistakes automatically, and keep bookmarked concepts one tap away.",
    detail: "6 question modes · Mistake log · Private workspace",
    icon: PracticeQuizIcon,
  },
];

const METHOD_STEPS = [
  {
    step: "I",
    heading: "Distill without clutter",
    body: "Organize subjects and topics cleanly so complex syllabi read like a curated editorial monograph.",
  },
  {
    step: "II",
    heading: "Highlight straight into memory",
    body: "Select any sentence in your notes to apply semantic formatting, Cloze blanks, or convert directly into a card.",
  },
  {
    step: "III",
    heading: "Review at the exact moment",
    body: "Spaced intervals and focused practice exams surface only what is due—preserving your energy for deep mastery.",
  },
] as const;

export function EditorialLandingPage() {
  return (
    <div className="relative min-h-screen bg-background text-foreground selection:bg-brand-soft selection:text-brand-text">
      {/* Subtle architectural top editorial luminance */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_70%_55%_at_68%_0%,rgba(112,84,232,0.08),transparent_72%)] dark:bg-[radial-gradient(ellipse_70%_55%_at_68%_0%,rgba(139,114,245,0.12),transparent_72%)]"
      />

      {/* Minimal Editorial Top Header */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <BrandMark size="sm" />
            <span className="text-[19px] font-bold leading-none tracking-[-0.03em] text-foreground">
              folion<span className="text-brand">z</span>
            </span>
          </Link>

          <nav
            aria-label="Primary landing navigation"
            className="hidden items-center gap-7 md:flex"
          >
            <a
              href="#craft"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Craft
            </a>
            <a
              href="#method"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Method
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <ThemeToggleButton size="iconSm" withTooltip />

            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Sign in
            </Link>

            <Button asChild size="sm" className="min-h-[40px] px-4">
              <Link href="/register">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* HERO SECTION — Minimal Editorial Luxury with Dimensional Official Logo Centerpiece */}
        <section
          aria-labelledby="hero-heading"
          className="relative mx-auto max-w-[1160px] px-5 pt-10 pb-16 sm:px-8 sm:pt-14 sm:pb-24 lg:pt-20 lg:pb-28"
        >
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">
            {/* Editorial Copy Column */}
            <div className="order-2 text-center lg:order-1 lg:col-span-7 lg:text-left">
              <div className="folio-editorial-reveal-1 inline-flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-text">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-brand"
                />
                <span>Private Study Sanctuary</span>
              </div>

              <h1
                id="hero-heading"
                className="folio-editorial-reveal-2 mt-5 text-[2.6rem] font-semibold leading-[1.06] tracking-[-0.035em] text-foreground sm:text-[3.5rem] lg:text-[4.15rem]"
              >
                Your knowledge,{" "}
                <span className="block">
                  composed for{" "}
                  <span className="font-editorial font-normal italic tracking-[-0.01em] text-brand-text">
                    lasting clarity.
                  </span>
                </span>
              </h1>

              <p className="folio-editorial-reveal-3 mx-auto mt-6 max-w-[46ch] text-[15.5px] leading-[1.7] text-muted-foreground sm:text-[17px] lg:mx-0">
                A quiet, private workspace uniting structured reviewer notes,
                active-recall flashcards, and focused practice exams—crafted so
                nothing stands between you and deep understanding.
              </p>

              <div className="folio-editorial-reveal-4 mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
                <Button
                  asChild
                  size="lg"
                  className="min-h-[48px] w-full px-6 text-[15px] sm:w-auto"
                >
                  <Link href="/register">
                    <span>Begin your workspace</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>

                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="min-h-[48px] w-full px-6 text-[15px] sm:w-auto"
                >
                  <Link href="/login">Sign in to existing account</Link>
                </Button>
              </div>

              {/* Quiet Editorial Spec Strip */}
              <div className="folio-editorial-reveal-5 mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-border/80 pt-6 text-xs font-medium tracking-[0.02em] text-subtle-foreground lg:justify-start">
                <span>Offline-ready notes</span>
                <span aria-hidden="true" className="text-border-strong">
                  /
                </span>
                <span>SM-2 spaced recall</span>
                <span aria-hidden="true" className="text-border-strong">
                  /
                </span>
                <span>Private by design</span>
              </div>
            </div>

            {/* Dimensional Official Logo Visual Centerpiece */}
            <div className="order-1 flex items-center justify-center lg:order-2 lg:col-span-5">
              <HeroLogoCenterpiece />
            </div>
          </div>
        </section>

        {/* SECTION 01 — THE CRAFT */}
        <section
          id="craft"
          aria-labelledby="craft-heading"
          className="border-t border-border/80"
        >
          <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-subtle-foreground">
                  01 — The Craft
                </p>
                <h2
                  id="craft-heading"
                  className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-foreground sm:text-[2.1rem]"
                >
                  Three instruments,{" "}
                  <span className="font-editorial font-normal italic text-brand-text">
                    one quiet rhythm.
                  </span>
                </h2>
              </div>
              <p className="max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
                Every tool in folionz shares a single private library—moving
                effortlessly from reading to recall without duplicate effort.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
              {CRAFT_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <article
                    key={pillar.index}
                    className="group flex flex-col justify-between rounded-[22px] border border-border bg-card p-6 sm:p-7 transition-colors duration-200 hover:border-border-strong"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft/80 text-brand-text">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-medium tracking-[0.14em] text-subtle-foreground tabular-nums">
                          {pillar.index}
                        </span>
                      </div>

                      <h3 className="mt-6 text-lg font-semibold tracking-[-0.015em] text-foreground">
                        {pillar.title}
                      </h3>

                      <p className="mt-2.5 text-sm leading-[1.68] text-muted-foreground">
                        {pillar.description}
                      </p>
                    </div>

                    <p className="mt-6 border-t border-border/75 pt-4 text-[11.5px] font-medium tracking-[0.02em] text-subtle-foreground">
                      {pillar.detail}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 02 — THE METHOD */}
        <section
          id="method"
          aria-labelledby="method-heading"
          className="border-t border-border/80"
        >
          <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-8 sm:py-24">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-subtle-foreground">
                  02 — The Method
                </p>
                <h2
                  id="method-heading"
                  className="mt-3 text-2xl font-semibold leading-[1.16] tracking-[-0.025em] text-foreground sm:text-[2.1rem]"
                >
                  Designed for{" "}
                  <span className="font-editorial font-normal italic text-brand-text">
                    uninterrupted
                  </span>{" "}
                  concentration.
                </h2>
                <p className="mt-4 max-w-[40ch] text-sm leading-[1.7] text-muted-foreground">
                  No feeds, streaks that punish rest, or cluttered sidebars.
                  Just crisp typography, responsive editing on every screen, and
                  fast local-first study sessions.
                </p>
              </div>

              <ol className="divide-y divide-border/80 lg:col-span-7">
                {METHOD_STEPS.map((item) => (
                  <li
                    key={item.step}
                    className="flex items-start gap-5 py-6 first:pt-0 last:pb-0 sm:gap-7"
                  >
                    <span className="font-editorial mt-0.5 w-8 shrink-0 text-xl italic text-brand-text">
                      {item.step}
                    </span>
                    <div>
                      <h3 className="text-base font-semibold tracking-[-0.01em] text-foreground">
                        {item.heading}
                      </h3>
                      <p className="mt-1.5 text-sm leading-[1.68] text-muted-foreground">
                        {item.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* EDITORIAL CLOSING INVITATION */}
        <section aria-labelledby="closing-cta-heading" className="border-t border-border/80">
          <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-8 sm:py-24">
            <div className="rounded-[24px] border border-border bg-card px-6 py-12 text-center sm:px-12 sm:py-16">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-text">
                Start Today
              </p>
              <h2
                id="closing-cta-heading"
                className="mx-auto mt-3 max-w-[18ch] text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-foreground sm:text-[2.6rem]"
              >
                Enter a calmer way{" "}
                <span className="font-editorial font-normal italic text-brand-text">
                  to study.
                </span>
              </h2>
              <p className="mx-auto mt-4 max-w-[44ch] text-sm leading-[1.7] text-muted-foreground sm:text-[15px]">
                Create your private workspace in seconds and organize every
                subject, reviewer, and exam set in one refined place.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="min-h-[48px] w-full px-6 text-[15px] sm:w-auto"
                >
                  <Link href="/register">
                    <span>Create free account</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  size="lg"
                  className="min-h-[48px] w-full px-5 text-[15px] text-muted-foreground hover:text-foreground sm:w-auto"
                >
                  <Link href="/login">Already have an account? Sign in</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Editorial Footer */}
      <footer className="border-t border-border/80">
        <div className="mx-auto flex max-w-[1160px] flex-col items-center justify-between gap-4 px-5 py-8 text-xs text-subtle-foreground sm:flex-row sm:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <span className="text-sm font-bold tracking-[-0.02em] text-foreground">
              folion<span className="text-brand">z</span>
            </span>
            <span aria-hidden="true" className="text-border-strong">
              ·
            </span>
            <span>Your knowledge, organized.</span>
          </div>

          <div className="flex items-center gap-5">
            <Link
              href="/terms"
              className="transition-colors hover:text-foreground"
            >
              Terms
            </Link>
            <Link
              href="/privacy"
              className="transition-colors hover:text-foreground"
            >
              Privacy
            </Link>
            <Link
              href="/login"
              className="transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
