"use client";

import * as React from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  Eye,
  EyeOff,
  Hash,
  ListTree,
  Maximize2,
  MoreHorizontal,
  SlidersHorizontal,
} from "lucide-react";
import {
  BookmarksIcon,
  FlashcardsIcon,
  FOLION_ICON_TONES,
  MistakesIcon,
  PracticeQuizIcon,
  QuestionsIcon,
  ReviewersIcon,
  SettingsIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { QuestionCountSelector } from "@/components/quiz/question-count-selector";
import { QuestionSelectionSelector } from "@/components/quiz/question-selection-selector";
import { SUBJECT_COVER_GRADIENT } from "@/components/subjects/subject-cover-field";
import { Badge } from "@/components/ui/badge";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  DEMO_OCCLUSION_MASKS,
  DEMO_REVIEWER_DOC,
  DEMO_ROTATION_COVERAGE,
  DEMO_SM2_RATINGS,
  DEMO_SUBJECT_PRESETS,
  DEMO_WORKSPACE_STATS,
} from "@/lib/landing/demo-data";
import type { QuizSelectionMode } from "@/types/quiz";
import { cn } from "@/lib/utils";

const MAX_TOPIC_PREVIEW_PILLS = 3;

const FLASHCARD_QUEUE_PREVIEW = [
  { id: "all", label: "All", count: 24 },
  { id: "due", label: "Due", count: 8 },
  { id: "new", label: "New", count: 12 },
  { id: "difficult", label: "Difficult", count: 4 },
] as const;

/**
 * Four alternating, asymmetrically composed editorial feature spreads showcasing
 * verified folionz functionality by reusing authentic UI components (`RichTextViewer`,
 * `QuestionSelectionSelector`, `QuestionCountSelector`, `Badge`, and exact `SubjectCard`
 * / `WorkspaceStatsBar` / `FlashcardStudio` / `ImageOcclusionViewer` primitives)
 * with 100% local sample data and zero backend requests.
 */
export function EditorialFeatureShowcases() {
  const [selectedPresetIndex, setSelectedPresetIndex] = React.useState(0);
  const [queueFilter, setQueueFilter] =
    React.useState<(typeof FLASHCARD_QUEUE_PREVIEW)[number]["id"]>("all");
  const [revealedOcclusionIds, setRevealedOcclusionIds] = React.useState<
    Record<string, boolean>
  >({ "occ-1": true });
  const [quizConfigTab, setQuizConfigTab] = React.useState<
    "rotation" | "count"
  >("rotation");
  const [rotationMode, setRotationMode] =
    React.useState<QuizSelectionMode>("unseen_first");
  const [questionCount, setQuestionCount] = React.useState<number>(30);

  const activeSubject =
    DEMO_SUBJECT_PRESETS[selectedPresetIndex] ?? DEMO_SUBJECT_PRESETS[0];

  const toggleOcclusion = (id: string) => {
    setRevealedOcclusionIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allMasksRevealed = DEMO_OCCLUSION_MASKS.every((m) =>
    Boolean(revealedOcclusionIds[m.id])
  );

  const toggleAllOcclusion = () => {
    if (allMasksRevealed) {
      setRevealedOcclusionIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const mask of DEMO_OCCLUSION_MASKS) {
        next[mask.id] = true;
      }
      setRevealedOcclusionIds(next);
    }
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
              01 — ORGANIZE: Authentic SubjectCard & Overview Stats (5 : 7)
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
                Structure your courses into subjects and topics with quick topic
                previews, note and question counts, and one-tap quiz launches.
                Personalize any subject card with custom cover framing paired with
                Folion&apos;s readability scrim.
              </p>

              <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[var(--landing-border)] pt-6 text-xs">
                <div>
                  <dt className="font-semibold text-[var(--landing-ink)]">
                    Overview at a glance
                  </dt>
                  <dd className="mt-1 leading-relaxed text-[var(--landing-muted)]">
                    Track total subjects, reviewers, and questions with offline cache sync.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[var(--landing-ink)]">
                    Progressive topic pills
                  </dt>
                  <dd className="mt-1 leading-relaxed text-[var(--landing-muted)]">
                    Compact cards show up to three topics with a clean +more counter.
                  </dd>
                </div>
              </dl>
            </ScrollReveal>

            <ScrollReveal variant="scale" delayMs={90} className="lg:col-span-7">
              <div className="space-y-4 rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-6">
                {/* Preset Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--landing-subtle)]">
                    Subject card · Sample data
                  </span>
                  <div
                    role="group"
                    aria-label="Preview sample subjects"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-subtle p-1"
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
                            "rounded-full px-3 py-1 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                            active
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Authentic Folion SubjectCard Layout (matching components/subjects/subject-card.tsx) */}
                <div className="relative isolate flex flex-col justify-between overflow-hidden rounded-[22px] border border-black/10 bg-[#121218] dark:border-white/12">
                  <div
                    aria-hidden="true"
                    style={{ background: activeSubject.artworkGradient }}
                    className="pointer-events-none absolute inset-0 -z-10 transition-all duration-500"
                  />
                  <div
                    aria-hidden="true"
                    style={{ background: SUBJECT_COVER_GRADIENT }}
                    className="pointer-events-none absolute inset-0 -z-10"
                  />

                  <div className="p-5 pb-3 sm:p-6 sm:pb-3">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <SubjectsIcon
                        className="h-7 w-7 shrink-0 text-white/95 drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)]"
                        aria-hidden="true"
                      />
                      <div className="flex items-center gap-1">
                        <Badge
                          variant="default"
                          className="mr-0.5 border border-white/15 bg-black/55 text-white/95 backdrop-blur-md tabular-nums"
                        >
                          {activeSubject.topics} topics
                        </Badge>
                        <span
                          aria-hidden="true"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/85"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </span>
                      </div>
                    </div>

                    <h4 className="line-clamp-2 text-lg font-semibold leading-snug text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]">
                      {activeSubject.title}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                      {activeSubject.description}
                    </p>

                    {/* Authentic 3-topic preview pills + "+N more" */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {activeSubject.topicPreviewNames
                        .slice(0, MAX_TOPIC_PREVIEW_PILLS)
                        .map((name) => (
                          <span
                            key={name}
                            className="max-w-[160px] truncate rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-xs"
                          >
                            {name}
                          </span>
                        ))}
                      {activeSubject.topicPreviewNames.length >
                      MAX_TOPIC_PREVIEW_PILLS ? (
                        <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white/90 tabular-nums">
                          +
                          {activeSubject.topicPreviewNames.length -
                            MAX_TOPIC_PREVIEW_PILLS}{" "}
                          more
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-2 sm:px-6 sm:pb-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-4">
                      <div className="flex items-center gap-3.5 text-xs text-white/85 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <ReviewersIcon
                            className="h-3.5 w-3.5 text-white/70"
                            aria-hidden="true"
                          />
                          {activeSubject.reviewers} notes
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <QuestionsIcon
                            className="h-3.5 w-3.5 text-white/70"
                            aria-hidden="true"
                          />
                          {activeSubject.questions} questions
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-brand/85 px-3 text-xs font-medium text-white backdrop-blur-sm"
                        >
                          <PracticeQuizIcon className="h-3.5 w-3.5" />
                          Quiz
                        </span>
                        <span
                          aria-hidden="true"
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-3 text-xs font-medium text-white backdrop-blur-md"
                        >
                          Open
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Authentic Overview WorkspaceStatsBar Preview (matching components/dashboard/workspace-stats-bar.tsx) */}
                <div
                  aria-label="Sample overview workspace statistics"
                  className="overflow-hidden rounded-[20px] border border-border bg-card"
                >
                  <div className="grid grid-cols-3">
                    {(
                      [
                        {
                          label: "Subjects",
                          count: DEMO_WORKSPACE_STATS.subjects,
                          meta: `${DEMO_WORKSPACE_STATS.topics} topics`,
                          icon: SubjectsIcon,
                          tone: FOLION_ICON_TONES.subjects,
                        },
                        {
                          label: "Reviewers",
                          count: DEMO_WORKSPACE_STATS.reviewers,
                          meta: null,
                          icon: ReviewersIcon,
                          tone: FOLION_ICON_TONES.reviewers,
                        },
                        {
                          label: "Questions",
                          count: DEMO_WORKSPACE_STATS.questions,
                          meta: null,
                          icon: QuestionsIcon,
                          tone: FOLION_ICON_TONES.questions,
                        },
                      ] as const
                    ).map((stat, idx) => {
                      const Icon = stat.icon;
                      return (
                        <div
                          key={stat.label}
                          className={cn(
                            "relative flex min-w-0 items-center justify-between gap-2 px-3.5 py-3.5 sm:px-5 sm:py-4",
                            idx > 0 &&
                              "before:pointer-events-none before:absolute before:left-0 before:top-1/2 before:h-9 before:w-px before:-translate-y-1/2 before:bg-border/90"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-muted-foreground">
                              {stat.label}
                            </p>
                            <p className="mt-1 text-2xl font-semibold leading-none tracking-[-0.03em] text-foreground tabular-nums">
                              {stat.count}
                            </p>
                            {stat.meta ? (
                              <p className="mt-1 hidden text-[11px] text-subtle-foreground tabular-nums sm:block">
                                {stat.meta}
                              </p>
                            ) : null}
                          </div>
                          <Icon
                            className={cn("h-5 w-5 shrink-0 sm:h-6 sm:w-6", stat.tone)}
                            aria-hidden="true"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </article>

          {/* =================================================================
              02 — REVIEW: Real RichTextViewer & Note-to-Flashcard Capture (7 : 5)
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
              <div className="rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-6">
                {/* Authentic Reviewer Reader Header Card (matching app/(workspace)/reviewers/[reviewerId]/page.tsx) */}
                <div className="rounded-[20px] border border-border bg-card p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="brand">Computer Networks</Badge>
                        <Badge variant="default">Transport Layer</Badge>
                        <Badge variant="default" className="gap-1 font-normal">
                          <Hash className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                          tcp
                        </Badge>
                      </div>
                      <h4 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                        Transport Layer Reliability
                      </h4>
                      <p className="text-xs text-subtle-foreground">
                        Updated 12m ago
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 font-medium text-foreground">
                        <Maximize2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        Focus
                      </span>
                      <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 font-medium text-foreground">
                        <ListTree className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        Contents
                      </span>
                      <span
                        aria-hidden="true"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand-text"
                      >
                        <Bookmark className="h-3.5 w-3.5 fill-current" />
                      </span>
                    </div>
                  </div>

                  {/* Authentic Note-to-Flashcard Contextual Pill (matching reviewers/[reviewerId]/page.tsx lines 575-607) */}
                  <div className="relative pt-11">
                    <div
                      aria-hidden="true"
                      className="folio-selection-pill absolute top-2 left-2 inline-flex items-center gap-1 rounded-full border border-border-strong px-2 py-1 shadow-md"
                    >
                      <span className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-foreground">
                        <FlashcardsIcon className="h-3.5 w-3.5 text-brand-text" />
                        Create flashcard
                      </span>
                      <span className="h-3.5 w-px bg-border" />
                      <span className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-foreground">
                        <EyeOff className="h-3.5 w-3.5 text-brand-text" />
                        Create Cloze
                      </span>
                    </div>

                    {/* REAL Folion RichTextViewer rendering a verified RichTextDoc */}
                    <RichTextViewer
                      doc={DEMO_REVIEWER_DOC}
                      interactiveImages={false}
                      className="text-[14px]"
                    />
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
                Author structured notes with headings, 6 semantic highlight colors,
                tables, checklists, callout blocks, and inline images. While reading,
                highlight any passage to capture it straight into a Basic or Cloze
                flashcard without leaving the page.
              </p>

              <ul className="mt-6 space-y-2.5 border-t border-[var(--landing-border)] pt-6 text-xs text-[var(--landing-muted)] sm:text-[13px]">
                <li className="flex items-center gap-2.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--landing-accent-text)]" aria-hidden="true" />
                  <span>Focus Mode, in-note Find &amp; Replace, and searchable Contents sheet</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--landing-accent-text)]" aria-hidden="true" />
                  <span>Local draft recovery so unsaved edits remain protected</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--landing-accent-text)]" aria-hidden="true" />
                  <span>Selection-aware formatting toolbar across desktop, tablet, and mobile</span>
                </li>
              </ul>
            </ScrollReveal>
          </article>

          {/* =================================================================
              03 — REMEMBER: Flashcards Studio, Image Occlusion Canvas & SM-2 (5 : 7)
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
                Match the card format to what you&apos;re studying: reversible
                Front/Back cards, multi-group Cloze deletions (c1–c5+), and
                interactive Image Occlusion masks drawn directly over diagrams—all
                scheduled by SM-2 spaced repetition.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                {[
                  "Basic & Reversible",
                  "Cloze c1 / c2",
                  "Image Occlusion",
                  "SM-2 Queue",
                  "Learn & Shuffle",
                ].map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full border border-[var(--landing-border)] bg-[var(--landing-surface)] px-3 py-1 text-xs font-medium text-[var(--landing-ink)]"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </ScrollReveal>

            <ScrollReveal variant="scale" delayMs={90} className="lg:col-span-7">
              <div className="space-y-4 rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-6">
                {/* Authentic FlashcardStudio Compact Controls & 4-Pill Queue */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex min-h-[42px] items-center justify-between gap-2 rounded-[14px] border border-border bg-card px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-foreground">
                        <SlidersHorizontal
                          className="h-3.5 w-3.5 text-brand-text"
                          aria-hidden="true"
                        />
                        Filters
                      </span>
                      <span className="text-muted-foreground">All</span>
                    </div>
                    <div className="flex min-h-[42px] items-center justify-between gap-2 rounded-[14px] border border-border bg-card px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-foreground">
                        <SettingsIcon
                          className="h-3.5 w-3.5 text-brand-text"
                          aria-hidden="true"
                        />
                        Study options
                      </span>
                      <span className="font-medium text-brand-text">SM-2</span>
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Sample flashcard queue filters"
                    className="flex flex-nowrap items-center gap-1.5 overflow-x-auto folio-no-scrollbar"
                  >
                    {FLASHCARD_QUEUE_PREVIEW.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        aria-pressed={queueFilter === q.id}
                        onClick={() => setQueueFilter(q.id)}
                        className={cn(
                          "inline-flex min-h-[34px] flex-1 sm:flex-none shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          queueFilter === q.id
                            ? "bg-primary text-primary-foreground"
                            : "border border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                        )}
                      >
                        <span>{q.label}</span>
                        <span className="tabular-nums opacity-75">{q.count}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Authentic Image Occlusion Stage (matching components/flashcards/image-occlusion-viewer.tsx) */}
                <div className="rounded-[20px] border border-border bg-card p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="brand">Image Occlusion</Badge>
                      <Badge variant="outline">Computer Networks</Badge>
                    </div>
                    <button
                      type="button"
                      onClick={toggleAllOcclusion}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {allMasksRevealed ? (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          Hide masks
                        </>
                      ) : (
                        <>
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Reveal all
                        </>
                      )}
                    </button>
                  </div>

                  {/* Interactive Vector Diagram with Pinned Occlusion Mask Rectangles */}
                  <div className="relative mx-auto aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border bg-surface-subtle select-none">
                    {/* Crisp local diagram layer (zero external images) */}
                    <svg
                      viewBox="0 0 640 400"
                      className="h-full w-full"
                      role="img"
                      aria-label="TCP/IP four-layer architecture diagram with interactive occlusion masks"
                    >
                      {/* Subtle schematic grid lines */}
                      <defs>
                        <pattern
                          id="folio-diagram-grid"
                          width="32"
                          height="32"
                          patternUnits="userSpaceOnUse"
                        >
                          <path
                            d="M 32 0 L 0 0 0 32"
                            fill="none"
                            stroke="currentColor"
                            strokeOpacity="0.06"
                            strokeWidth="1"
                          />
                        </pattern>
                      </defs>
                      <rect
                        width="640"
                        height="400"
                        fill="url(#folio-diagram-grid)"
                        className="text-foreground"
                      />

                      {/* Left column: Layer numbers */}
                      {[
                        { y: 24, num: "Layer 4", sub: "Host Process" },
                        { y: 112, num: "Layer 3", sub: "End-to-End" },
                        { y: 204, num: "Layer 2", sub: "Packet Hop" },
                        { y: 296, num: "Layer 1", sub: "Physical Frame" },
                      ].map((row) => (
                        <g key={row.num}>
                          <rect
                            x="32"
                            y={row.y}
                            width="160"
                            height="64"
                            rx="12"
                            className="fill-card stroke-border"
                            strokeWidth="1.5"
                          />
                          <text
                            x="50"
                            y={row.y + 28}
                            className="fill-foreground text-[14px] font-semibold"
                            style={{ fontFamily: "inherit" }}
                          >
                            {row.num}
                          </text>
                          <text
                            x="50"
                            y={row.y + 48}
                            className="fill-muted-foreground text-[11px]"
                            style={{ fontFamily: "inherit" }}
                          >
                            {row.sub}
                          </text>
                          <line
                            x1="192"
                            y1={row.y + 32}
                            x2="218"
                            y2={row.y + 32}
                            className="stroke-border-strong"
                            strokeWidth="1.5"
                            strokeDasharray="3 3"
                          />
                        </g>
                      ))}

                      {/* Top Anchor Box (always visible) */}
                      <rect
                        x="218"
                        y="24"
                        width="370"
                        height="64"
                        rx="12"
                        className="fill-card stroke-border"
                        strokeWidth="1.5"
                      />
                      <text
                        x="238"
                        y="52"
                        className="fill-foreground text-[15px] font-semibold"
                        style={{ fontFamily: "inherit" }}
                      >
                        Application (HTTP, DNS, TLS)
                      </text>
                      <text
                        x="238"
                        y="72"
                        className="fill-muted-foreground text-[12px]"
                        style={{ fontFamily: "inherit" }}
                      >
                        User-facing protocols &amp; payloads
                      </text>

                      {/* Underneath labels revealed when occlusion masks open */}
                      {DEMO_OCCLUSION_MASKS.map((mask) => {
                        const rectY = Math.round(mask.y * 400);
                        return (
                          <g key={mask.id}>
                            <rect
                              x="218"
                              y={rectY}
                              width="370"
                              height="64"
                              rx="12"
                              className="fill-card stroke-border"
                              strokeWidth="1.5"
                            />
                            <text
                              x="238"
                              y={rectY + 28}
                              className="fill-foreground text-[15px] font-semibold"
                              style={{ fontFamily: "inherit" }}
                            >
                              {mask.label}
                            </text>
                            <text
                              x="238"
                              y={rectY + 48}
                              className="fill-muted-foreground text-[12px]"
                              style={{ fontFamily: "inherit" }}
                            >
                              {mask.detail}
                            </text>
                          </g>
                        );
                      })}
                    </svg>

                    {/* Clickable Occlusion Mask Boxes positioned exactly like ImageOcclusionViewer */}
                    {DEMO_OCCLUSION_MASKS.map((mask) => {
                      const isRevealed = Boolean(revealedOcclusionIds[mask.id]);
                      return (
                        <button
                          key={mask.id}
                          type="button"
                          onClick={() => toggleOcclusion(mask.id)}
                          aria-pressed={isRevealed}
                          aria-label={
                            isRevealed
                              ? `Hide mask ${mask.index}: ${mask.label}`
                              : `Reveal mask ${mask.index}`
                          }
                          style={{
                            left: `${mask.x * 100}%`,
                            top: `${mask.y * 100}%`,
                            width: `${mask.width * 100}%`,
                            height: `${mask.height * 100}%`,
                          }}
                          className={cn(
                            "absolute flex items-center justify-center rounded-[10px] border-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                            isRevealed
                              ? "border-success/55 bg-success-soft/20 hover:bg-success-soft/30"
                              : "border-white/85 bg-brand/92 text-white shadow-sm hover:bg-brand"
                          )}
                        >
                          {!isRevealed ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-tight text-white">
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold">
                                {mask.index}
                              </span>
                              <span>Tap to reveal</span>
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Authentic Color-Coded SM-2 Rating Strip (matching FlashcardStudio lines 1660-1701) */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DEMO_SM2_RATINGS.map((rating) => (
                    <div
                      key={rating.id}
                      className={cn(
                        "flex min-h-[50px] flex-col items-center justify-center rounded-2xl border px-2.5 py-1.5 text-center",
                        rating.tone === "destructive" &&
                          "border-destructive/30 bg-destructive-soft/70 text-destructive-text",
                        rating.tone === "highlight" &&
                          "border-highlight/40 bg-highlight-soft/70 text-highlight-text",
                        rating.tone === "brand" &&
                          "border-brand/40 bg-brand-soft/80 text-brand-text",
                        rating.tone === "success" &&
                          "border-success/40 bg-success-soft/80 text-success-text"
                      )}
                    >
                      <span className="text-xs font-semibold">
                        {rating.shortcut} · {rating.label}
                      </span>
                      <span className="text-[10.5px] opacity-80 tabular-nums">
                        {rating.interval}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          </article>

          {/* =================================================================
              04 — PRACTICE: Real QuestionSelectionSelector & QuestionCountSelector (7 : 5)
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
              <div className="space-y-4 rounded-[26px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-5 shadow-[0_24px_60px_-34px_rgba(37,28,50,0.22)] dark:shadow-[0_28px_68px_-32px_rgba(0,0,0,0.7)] sm:p-6">
                {/* Switch between REAL Smart Question Rotation & REAL Question Count controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                    <PracticeQuizIcon
                      className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Quiz Configuration · Live components</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Preview quiz configuration component"
                    className="inline-flex rounded-full border border-border bg-surface-subtle p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setQuizConfigTab("rotation")}
                      aria-pressed={quizConfigTab === "rotation"}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        quizConfigTab === "rotation"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Smart rotation
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuizConfigTab("count")}
                      aria-pressed={quizConfigTab === "count"}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        quizConfigTab === "count"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Question count
                    </button>
                  </div>
                </div>

                {/* REAL Folion Quiz Configuration Components (Zero DB / Auth!) */}
                {quizConfigTab === "rotation" ? (
                  <QuestionSelectionSelector
                    value={rotationMode}
                    onChange={setRotationMode}
                    coverage={DEMO_ROTATION_COVERAGE}
                  />
                ) : (
                  <QuestionCountSelector
                    value={questionCount}
                    availableCount={DEMO_ROTATION_COVERAGE.total}
                    onChange={setQuestionCount}
                  />
                )}

                {/* Authentic Mistakes & Bookmarks Split Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[18px] border border-border bg-card p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                        <MistakesIcon
                          className="h-4 w-4 text-highlight-text"
                          aria-hidden="true"
                        />
                        Mistakes queue
                      </span>
                      <Badge variant="highlight" className="tabular-nums">
                        {DEMO_ROTATION_COVERAGE.mistakesInScope} missed
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      Missed items collect automatically so you can retry weak
                      concepts before exam day.
                    </p>
                  </div>

                  <div className="rounded-[18px] border border-border bg-card p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                        <BookmarksIcon
                          className="h-4 w-4 text-fuchsia-600 dark:text-fuchsia-400"
                          aria-hidden="true"
                        />
                        Bookmarks
                      </span>
                      <Badge variant="default" className="tabular-nums">
                        Saved locally
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      Pin essential reviewers and tricky questions for rapid
                      final-hour revision.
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
                Smart rotation, flexible counts, and{" "}
                <span className="font-editorial font-normal italic text-[var(--landing-accent-text)]">
                  targeted recovery.
                </span>
              </h3>

              <p className="mt-4 text-[15px] leading-[1.74] text-[var(--landing-muted)]">
                Practice across Multiple Choice, Identification, Enumeration,
                True/False, Modified True/False, and Matching formats. Pick between
                instant-feedback Practice Mode and timed Exam Mode with availability-aware
                question counts (up to 100 per session) and Smart Question Rotation.
              </p>

              <p className="mt-6 border-t border-[var(--landing-border)] pt-5 text-xs font-medium tracking-[0.02em] text-[var(--landing-subtle)]">
                6 question formats · 4 smart rotation strategies · Practice &amp; timed Exam modes
              </p>
            </ScrollReveal>
          </article>
        </div>
      </div>
    </section>
  );
}
