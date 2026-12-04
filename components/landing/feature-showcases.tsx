"use client";

import * as React from "react";
import { Check, Eye, EyeOff, Maximize2, Search, Sparkles, Timer } from "lucide-react";
import {
  BookmarksIcon,
  FlashcardsIcon,
  MistakesIcon,
  PracticeQuizIcon,
  QuestionsIcon,
  ReviewersIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { SUBJECT_COVER_GRADIENT } from "@/components/subjects/subject-cover-field";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  DEMO_OCCLUSION_MASKS,
  DEMO_SM2_RATINGS,
  DEMO_SUBJECT_PRESETS,
} from "@/lib/landing/demo-data";
import { cn } from "@/lib/utils";

/**
 * Four alternating, asymmetrically composed editorial feature spreads showcasing
 * verified folionz functionality using real interface patterns and zero stock
 * imagery or backend requests.
 */
export function EditorialFeatureShowcases() {
  const [selectedPresetIndex, setSelectedPresetIndex] = React.useState(0);
  const [revealedOcclusionIds, setRevealedOcclusionIds] = React.useState<
    Record<string, boolean>
  >({ "occ-1": true });
  const [quizPreviewMode, setQuizPreviewMode] = React.useState<"practice" | "exam">(
    "practice"
  );

  const activeSubject =
    DEMO_SUBJECT_PRESETS[selectedPresetIndex] ?? DEMO_SUBJECT_PRESETS[0];

  const toggleOcclusion = (id: string) => {
    setRevealedOcclusionIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="scroll-mt-20 border-t border-[var(--landing-border)]"
    >
      <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
        {/* Editorial Section Lead */}
        <ScrollReveal variant="mask">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-[34rem]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--landing-subtle)]">
                The Workspace
              </p>
              <h2
                id="features-heading"
                className="font-landing-display mt-3.5 text-[2rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-[var(--landing-ink)] sm:text-[2.65rem]"
              >
                Every phase of study,{" "}
                <span className="font-editorial font-normal italic tracking-[-0.01em] text-[var(--landing-accent-text)]">
                  composed as one.
                </span>
              </h2>
            </div>
            <p className="max-w-[38ch] text-[15px] leading-[1.7] text-[var(--landing-muted)]">
              From organizing semester syllabi to drilling missed questions, each
              instrument shares one quiet library—no re-typing, no scattered tools.
            </p>
          </div>
        </ScrollReveal>

        <div className="mt-20 space-y-28 sm:mt-24 sm:space-y-36">
          {/* =================================================================
              01 — ORGANIZE: Subjects, Topics & Customizable Covers (5 : 7)
              ================================================================= */}
          <article
            id="showcase-organize"
            className="grid grid-cols-1 items-center gap-12 scroll-mt-24 lg:grid-cols-12 lg:gap-14"
          >
            <ScrollReveal variant="rise" className="lg:col-span-5">
              <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--landing-accent-text)]">
                <span className="tabular-nums">01</span>
                <span aria-hidden="true" className="h-px w-5 bg-[var(--landing-accent)]/50" />
                <span>Organize</span>
              </div>

              <h3 className="font-landing-display mt-4 text-[1.65rem] font-bold leading-[1.16] tracking-[-0.03em] text-[var(--landing-ink)] sm:text-[2rem]">
                Subjects and topics, framed with{" "}
                <span className="font-editorial font-normal italic text-[var(--landing-accent-text)]">
                  custom covers.
                </span>
              </h3>

              <p className="mt-4 text-[15px] leading-[1.74] text-[var(--landing-muted)]">
                Group complex curricula into subjects and focused topics. Personalize
                any subject card with custom cover artwork and drag-to-reposition
                framing—paired automatically with a readability scrim so counts and
                titles stay effortlessly legible.
              </p>

              <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[var(--landing-border)] pt-6 text-xs">
                <div>
                  <dt className="font-semibold text-[var(--landing-ink)]">
                    Subject hierarchy
                  </dt>
                  <dd className="mt-1 leading-relaxed text-[var(--landing-muted)]">
                    Subjects, topics, notes, and question banks linked cleanly.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[var(--landing-ink)]">
                    Focal-point covers
                  </dt>
                  <dd className="mt-1 leading-relaxed text-[var(--landing-muted)]">
                    Upload compressed covers and dial in exact crop framing.
                  </dd>
                </div>
              </dl>
            </ScrollReveal>

            <ScrollReveal variant="scale" delayMs={90} className="lg:col-span-7">
              <div className="rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-7">
                {/* Interactive Cover Preset Switcher */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--landing-subtle)]">
                    Sample subject cover · Interactive
                  </span>
                  <div
                    role="group"
                    aria-label="Preview subject cover presets"
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] p-1"
                  >
                    {DEMO_SUBJECT_PRESETS.map((preset, index) => {
                      const active = index === selectedPresetIndex;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSelectedPresetIndex(index)}
                          aria-pressed={active}
                          className={cn(
                            "rounded-full px-3 py-1 text-[11px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            active
                              ? "bg-[var(--landing-cta-bg)] text-[var(--landing-cta-fg)]"
                              : "text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                          )}
                        >
                          {preset.code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Authentic folionz Full-Bleed Subject Card Preview */}
                <div className="relative overflow-hidden rounded-[22px] border border-black/10 dark:border-white/12">
                  <div
                    aria-hidden="true"
                    style={{ background: activeSubject.artworkGradient }}
                    className="absolute inset-0 transition-all duration-500"
                  />
                  {/* Architectural tonal curve overlay */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 600 260"
                    className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
                    preserveAspectRatio="none"
                  >
                    <circle
                      cx="470"
                      cy="62"
                      r="118"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="470"
                      cy="62"
                      r="168"
                      fill="none"
                      stroke="rgba(198,172,238,0.18)"
                      strokeWidth="1"
                      strokeDasharray="4 6"
                    />
                  </svg>
                  <div
                    aria-hidden="true"
                    style={{ background: SUBJECT_COVER_GRADIENT }}
                    className="absolute inset-0"
                  />

                  <div className="relative z-10 p-5 text-white sm:p-6">
                    <div className="flex items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-2.5">
                        <SubjectsIcon className="h-6 w-6 text-white/95" />
                        <span className="rounded-full bg-white/14 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white backdrop-blur-xs">
                          {activeSubject.code}
                        </span>
                      </div>
                      <span className="rounded-full border border-white/15 bg-black/28 px-2.5 py-1 text-[11px] text-white/80 tabular-nums">
                        {activeSubject.focalLabel}
                      </span>
                    </div>

                    <h4 className="font-landing-display mt-5 text-xl font-bold tracking-[-0.02em] text-white sm:text-[1.35rem]">
                      {activeSubject.title}
                    </h4>
                    <p className="mt-1.5 max-w-[46ch] text-xs leading-relaxed text-white/78 sm:text-[13px]">
                      {activeSubject.description}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-white/14 pt-4 text-xs text-white/85 tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <SubjectsIcon className="h-3.5 w-3.5 text-[#C6ACEE]" />
                        {activeSubject.topics} topics
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <ReviewersIcon className="h-3.5 w-3.5 text-[#C6ACEE]" />
                        {activeSubject.reviewers} notes
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <QuestionsIcon className="h-3.5 w-3.5 text-[#C6ACEE]" />
                        {activeSubject.questions} questions
                      </span>
                    </div>
                  </div>
                </div>

                {/* Linked Topics Ledger */}
                <ul className="mt-4 divide-y divide-[var(--landing-border)]">
                  {activeSubject.topicList.map((topic) => (
                    <li
                      key={topic.index}
                      className="flex items-center justify-between gap-3 py-3 text-xs sm:text-[13px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-editorial text-sm italic text-[var(--landing-accent-text)] tabular-nums">
                          {topic.index}
                        </span>
                        <span className="truncate font-medium text-[var(--landing-ink)]">
                          {topic.name}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11.5px] text-[var(--landing-subtle)] tabular-nums">
                        {topic.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </ScrollReveal>
          </article>

          {/* =================================================================
              02 — REVIEW: Rich-Text Reviewer Notes & Focus Mode (7 : 5)
              ================================================================= */}
          <article
            id="showcase-review"
            className="grid grid-cols-1 items-center gap-12 border-t border-[var(--landing-border)] pt-24 scroll-mt-24 lg:grid-cols-12 lg:gap-14 sm:pt-28"
          >
            <ScrollReveal
              variant="scale"
              delayMs={80}
              className="order-2 lg:order-1 lg:col-span-7"
            >
              <div className="rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-7">
                {/* Authentic Reviewer Action Bar Preview */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--landing-border)] pb-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--landing-ink)]">
                    <ReviewersIcon className="h-4 w-4 text-[var(--landing-accent-text)]" />
                    <span>Transport Layer Reliability</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--landing-muted)]">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] px-2.5 py-1">
                      <Maximize2 className="h-3 w-3" aria-hidden="true" />
                      Focus
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] px-2.5 py-1">
                      <Search className="h-3 w-3" aria-hidden="true" />
                      Contents (3)
                    </span>
                  </div>
                </div>

                {/* Manuscript Excerpt with Contextual Selection Pill */}
                <div className="relative mt-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="font-landing-display text-base font-bold tracking-[-0.02em] text-[var(--landing-ink)]">
                      1. Connection Handshake & Flow Control
                    </p>
                    <span className="text-[11px] text-[var(--landing-subtle)]">
                      Saved locally
                    </span>
                  </div>

                  {/* Floating Contextual Selection Toolbar Preview */}
                  <div className="relative pt-11">
                    <div
                      aria-hidden="true"
                      className="folio-selection-pill absolute top-0 left-3 inline-flex items-center gap-1 rounded-full border border-[var(--landing-border-strong)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--landing-ink)]"
                    >
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#C6ACEE]/65 text-[9px] font-bold text-[#251C32]">
                        H
                      </span>
                      <span className="px-1.5">Highlight</span>
                      <span className="h-3 w-px bg-[var(--landing-border-strong)]" />
                      <span className="px-1.5 text-[var(--landing-accent-text)]">
                        Cloze
                      </span>
                      <span className="h-3 w-px bg-[var(--landing-border-strong)]" />
                      <span className="inline-flex items-center gap-1 px-1.5">
                        <Sparkles className="h-3 w-3 text-[var(--landing-accent)]" />
                        New card
                      </span>
                    </div>

                    <p className="text-[13.5px] leading-[1.78] text-[var(--landing-muted)] sm:text-sm">
                      Before transmitting stream payloads, TCP establishes state using
                      a{" "}
                      <span className="rounded-md bg-[#C6ACEE]/45 px-1.5 py-0.5 font-medium text-[var(--landing-ink)] dark:bg-[#C6ACEE]/28 dark:text-[#F5F2FA]">
                        three-way handshake (SYN → SYN-ACK → ACK)
                      </span>{" "}
                      and regulates sender pacing through a{" "}
                      <span
                        className="folio-cloze-mark"
                        data-cloze-group="1"
                      >
                        sliding receive window
                      </span>{" "}
                      advertised in every segment header.
                    </p>
                  </div>

                  {/* Authentic Folion Callout Block */}
                  <div
                    data-callout-tone="note"
                    className="folio-callout text-xs leading-relaxed text-[var(--landing-ink)] sm:text-[13px]"
                  >
                    <p className="font-semibold text-[var(--landing-accent-text)]">
                      Key distinction
                    </p>
                    <p className="mt-1 text-[var(--landing-muted)]">
                      Flow control protects the receiver&apos;s buffer; congestion
                      control protects intermediate network links.
                    </p>
                  </div>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal
              variant="rise"
              className="order-1 lg:order-2 lg:col-span-5"
            >
              <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--landing-accent-text)]">
                <span className="tabular-nums">02</span>
                <span aria-hidden="true" className="h-px w-5 bg-[var(--landing-accent)]/50" />
                <span>Review</span>
              </div>

              <h3 className="font-landing-display mt-4 text-[1.65rem] font-bold leading-[1.16] tracking-[-0.03em] text-[var(--landing-ink)] sm:text-[2rem]">
                Rich-text reviewers built for{" "}
                <span className="font-editorial font-normal italic text-[var(--landing-accent-text)]">
                  unbroken focus.
                </span>
              </h3>

              <p className="mt-4 text-[15px] leading-[1.74] text-[var(--landing-muted)]">
                Author structured reviewers with headings, tables, checklists,
                callouts, and diagrams. Select any sentence to highlight in semantic
                tones, mark Cloze blanks inline, or turn a passage directly into a
                flashcard without losing your place.
              </p>

              <ul className="mt-6 space-y-2.5 border-t border-[var(--landing-border)] pt-6 text-xs text-[var(--landing-muted)] sm:text-[13px]">
                <li className="flex items-center gap-2.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--landing-accent-text)]" aria-hidden="true" />
                  <span>Focus Mode, instant in-note search, and automatic Contents outline</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--landing-accent-text)]" aria-hidden="true" />
                  <span>Local draft recovery so edits stay safe while writing</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--landing-accent-text)]" aria-hidden="true" />
                  <span>Selection-aware floating toolbar that dismisses cleanly on tap</span>
                </li>
              </ul>
            </ScrollReveal>
          </article>

          {/* =================================================================
              03 — REMEMBER: Basic, Cloze & Image Occlusion + SM-2 (5 : 7)
              ================================================================= */}
          <article
            id="showcase-remember"
            className="grid grid-cols-1 items-center gap-12 border-t border-[var(--landing-border)] pt-24 scroll-mt-24 lg:grid-cols-12 lg:gap-14 sm:pt-28"
          >
            <ScrollReveal variant="rise" className="lg:col-span-5">
              <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--landing-accent-text)]">
                <span className="tabular-nums">03</span>
                <span aria-hidden="true" className="h-px w-5 bg-[var(--landing-accent)]/50" />
                <span>Remember</span>
              </div>

              <h3 className="font-landing-display mt-4 text-[1.65rem] font-bold leading-[1.16] tracking-[-0.03em] text-[var(--landing-ink)] sm:text-[2rem]">
                Basic, Cloze, and{" "}
                <span className="font-editorial font-normal italic text-[var(--landing-accent-text)]">
                  Image Occlusion.
                </span>
              </h3>

              <p className="mt-4 text-[15px] leading-[1.74] text-[var(--landing-muted)]">
                Match the card format to the material: classic front/back prompts,
                multi-group Cloze deletions for precision recall, and interactive
                diagram masking for anatomy, circuits, or network stacks—all guided
                by calibrated SM-2 spaced repetition.
              </p>

              {/* Format pills */}
              <div className="mt-6 flex flex-wrap gap-2">
                {["Basic Q&A", "Cloze c1/c2", "Image Occlusion", "SM-2 Queue", "Learn & Reverse"].map(
                  (chip) => (
                    <span
                      key={chip}
                      className="rounded-full border border-[var(--landing-border)] bg-[var(--landing-surface)] px-3 py-1 text-xs font-medium text-[var(--landing-ink)]"
                    >
                      {chip}
                    </span>
                  )
                )}
              </div>
            </ScrollReveal>

            <ScrollReveal variant="scale" delayMs={90} className="lg:col-span-7">
              <div className="rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--landing-border)]">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--landing-ink)]">
                    <FlashcardsIcon className="h-4 w-4 text-[var(--landing-accent-text)]" />
                    <span>Image Occlusion · Tap masks to inspect</span>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--landing-subtle)]">
                    TCP/IP Architecture Diagram
                  </span>
                </div>

                {/* Interactive Architectural Diagram with Clickable Occlusion Masks */}
                <div className="mt-5 rounded-[20px] border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] p-4 sm:p-5">
                  <div className="space-y-2.5">
                    {/* Visible anchor layer */}
                    <div className="flex items-center justify-between rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface)] px-4 py-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-subtle)]">
                          Layer 5 · Anchor
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[var(--landing-ink)]">
                          Application (HTTP, DNS, TLS)
                        </p>
                      </div>
                      <span className="text-[11px] text-[var(--landing-muted)]">
                        Context
                      </span>
                    </div>

                    {/* Interactive Occlusion Mask Plates */}
                    {DEMO_OCCLUSION_MASKS.map((mask) => {
                      const isOpen = Boolean(revealedOcclusionIds[mask.id]);
                      return (
                        <button
                          key={mask.id}
                          type="button"
                          onClick={() => toggleOcclusion(mask.id)}
                          aria-pressed={isOpen}
                          className={cn(
                            "group flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isOpen
                              ? "border-[var(--landing-accent)]/40 bg-[var(--landing-surface)]"
                              : "border-dashed border-[var(--landing-accent)]/60 bg-[var(--landing-accent-soft)] hover:border-[var(--landing-accent)]"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent-text)]">
                              {mask.slot} · {isOpen ? "Revealed" : "Occluded mask"}
                            </p>
                            {isOpen ? (
                              <div className="folio-cloze-revealed mt-0.5">
                                <p className="text-sm font-semibold text-[var(--landing-ink)]">
                                  {mask.label}
                                </p>
                                <p className="text-xs text-[var(--landing-muted)]">
                                  {mask.detail}
                                </p>
                              </div>
                            ) : (
                              <p className="mt-1 text-xs font-medium text-[var(--landing-accent-text)]">
                                Click to unmask label
                              </p>
                            )}
                          </div>
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--landing-surface)]/80 text-[var(--landing-accent-text)]">
                            {isOpen ? (
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Calibrated SM-2 Rating Strip */}
                <div className="mt-4 grid grid-cols-4 gap-2">
                  {DEMO_SM2_RATINGS.map((rating) => (
                    <div
                      key={rating.id}
                      className="rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] px-2.5 py-2 text-center"
                    >
                      <p className="text-xs font-semibold text-[var(--landing-ink)]">
                        {rating.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--landing-subtle)] tabular-nums">
                        {rating.interval}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          </article>

          {/* =================================================================
              04 — PRACTICE: Practice Quiz, Exam Modes, Mistakes & Bookmarks (7 : 5)
              ================================================================= */}
          <article
            id="showcase-practice"
            className="grid grid-cols-1 items-center gap-12 border-t border-[var(--landing-border)] pt-24 scroll-mt-24 lg:grid-cols-12 lg:gap-14 sm:pt-28"
          >
            <ScrollReveal
              variant="scale"
              delayMs={80}
              className="order-2 lg:order-1 lg:col-span-7"
            >
              <div className="rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-7">
                {/* Mode Toggle: Practice vs Exam */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--landing-border)] pb-4">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--landing-ink)]">
                    <PracticeQuizIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Assessment Studio</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Preview quiz mode"
                    className="inline-flex rounded-full border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setQuizPreviewMode("practice")}
                      aria-pressed={quizPreviewMode === "practice"}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        quizPreviewMode === "practice"
                          ? "bg-[var(--landing-cta-bg)] text-[var(--landing-cta-fg)]"
                          : "text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                      )}
                    >
                      Practice mode
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuizPreviewMode("exam")}
                      aria-pressed={quizPreviewMode === "exam"}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        quizPreviewMode === "exam"
                          ? "bg-[var(--landing-cta-bg)] text-[var(--landing-cta-fg)]"
                          : "text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                      )}
                    >
                      Exam mode
                    </button>
                  </div>
                </div>

                {/* Mode-aware Assessment Preview */}
                <div className="mt-5 rounded-[18px] border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] p-4">
                  <div className="flex items-center justify-between text-[11px] text-[var(--landing-subtle)]">
                    <span className="font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent-text)]">
                      {quizPreviewMode === "practice"
                        ? "Immediate feedback · Explanation shown"
                        : "Timed assessment · Results on submit"}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Timer className="h-3 w-3" aria-hidden="true" />
                      {quizPreviewMode === "practice" ? "Untimed" : "18:40 left"}
                    </span>
                  </div>

                  <p className="mt-3 text-sm font-semibold leading-snug text-[var(--landing-ink)]">
                    Which HTTP status confirms a cached response is still fresh without
                    resending the body?
                  </p>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface)] px-3 py-2 text-[var(--landing-muted)]">
                      A. 204 No Content
                    </div>
                    <div
                      className={cn(
                        "rounded-xl border px-3 py-2 font-medium transition-colors",
                        quizPreviewMode === "practice"
                          ? "border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-[var(--landing-accent)]/55 bg-[var(--landing-accent-soft)] text-[var(--landing-ink)]"
                      )}
                    >
                      B. 304 Not Modified
                    </div>
                  </div>

                  {quizPreviewMode === "practice" ? (
                    <p className="mt-3 text-xs leading-relaxed text-[var(--landing-muted)]">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Verified:
                      </span>{" "}
                      ETag validation succeeds, letting the client reuse its local copy.
                    </p>
                  ) : (
                    <p className="mt-3 text-xs leading-relaxed text-[var(--landing-muted)]">
                      Selection recorded quietly. Missed items route automatically to
                      your Mistakes queue after submission.
                    </p>
                  )}
                </div>

                {/* Mistakes & Bookmarks Split Ledger */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[18px] border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--landing-ink)]">
                      <MistakesIcon className="h-4 w-4 text-highlight-text" />
                      <span>Mistakes queue</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--landing-muted)]">
                      Missed questions collect automatically so you can retry only weak
                      spots before exams.
                    </p>
                  </div>

                  <div className="rounded-[18px] border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--landing-ink)]">
                      <BookmarksIcon className="h-4 w-4 text-fuchsia-600 dark:text-fuchsia-400" />
                      <span>Bookmarks</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--landing-muted)]">
                      Pin essential reviewers and tricky questions for rapid final-hour
                      revision.
                    </p>
                  </div>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal
              variant="rise"
              className="order-1 lg:order-2 lg:col-span-5"
            >
              <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--landing-accent-text)]">
                <span className="tabular-nums">04</span>
                <span aria-hidden="true" className="h-px w-5 bg-[var(--landing-accent)]/50" />
                <span>Practice</span>
              </div>

              <h3 className="font-landing-display mt-4 text-[1.65rem] font-bold leading-[1.16] tracking-[-0.03em] text-[var(--landing-ink)] sm:text-[2rem]">
                Practice quizzes, exam simulations, and{" "}
                <span className="font-editorial font-normal italic text-[var(--landing-accent-text)]">
                  targeted recovery.
                </span>
              </h3>

              <p className="mt-4 text-[15px] leading-[1.74] text-[var(--landing-muted)]">
                Test yourself across Multiple Choice, Identification, Enumeration,
                True/False, Fill in the Blank, and Matching formats. Switch between
                instant-feedback Practice Mode and timed Exam Mode—while Mistakes and
                Bookmarks keep your next revision effortless.
              </p>

              <p className="mt-6 border-t border-[var(--landing-border)] pt-5 text-xs font-medium tracking-[0.02em] text-[var(--landing-subtle)]">
                6 question formats · Practice & timed Exam modes · Mistakes & Bookmarks
              </p>
            </ScrollReveal>
          </article>
        </div>
      </div>
    </section>
  );
}
