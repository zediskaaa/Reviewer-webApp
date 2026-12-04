"use client";

import * as React from "react";
import {
  Bookmark,
  CheckCircle2,
  Eye,
  Lightbulb,
  Maximize2,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  FlashcardsIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { useTheme } from "@/components/providers/theme-provider";
import {
  DEMO_CLOZE_CARD,
  DEMO_FLASHCARDS,
  DEMO_QUIZ_QUESTIONS,
  DEMO_REVIEWER_HIGHLIGHT_SWATCHES,
  DEMO_SM2_RATINGS,
} from "@/lib/landing/demo-data";
import { cn } from "@/lib/utils";

type DemoTabId = "flashcard" | "cloze" | "reviewer" | "quiz";

interface DemoTabConfig {
  id: DemoTabId;
  label: string;
  caption: string;
  icon: FolionIconComponent;
}

const DEMO_TABS: readonly DemoTabConfig[] = [
  {
    id: "flashcard",
    label: "Flashcard Flip",
    caption: "3D active recall",
    icon: FlashcardsIcon,
  },
  {
    id: "cloze",
    label: "Cloze Recall",
    caption: "Inline c1 / c2 blanks",
    icon: FlashcardsIcon,
  },
  {
    id: "reviewer",
    label: "Reviewer Note",
    caption: "Focus & highlight",
    icon: ReviewersIcon,
  },
  {
    id: "quiz",
    label: "Practice Quiz",
    caption: "Instant verification",
    icon: PracticeQuizIcon,
  },
] as const;

/**
 * 100% client-side interactive demonstrations powered exclusively by locally
 * bundled sample data (`lib/landing/demo-data.ts`). Makes zero network requests
 * and clearly labels all content as sample study data.
 */
export function InteractiveLandingDemos() {
  const { resolvedTheme } = useTheme();
  const [activeTab, setActiveTab] = React.useState<DemoTabId>("flashcard");

  // 1. Flashcard Flip state
  const [cardIndex, setCardIndex] = React.useState(0);
  const [isFlipped, setIsFlipped] = React.useState(false);
  const [showCardHint, setShowCardHint] = React.useState(false);
  const [reviewedCount, setReviewedCount] = React.useState(0);
  const [cardTransitionKey, setCardTransitionKey] = React.useState(0);

  // 2. Cloze Deletion state
  const [revealedBlanks, setRevealedBlanks] = React.useState<
    Record<string, boolean>
  >({});
  const [showClozeHint, setShowClozeHint] = React.useState(false);

  // 3. Reviewer Reading state
  const [focusMode, setFocusMode] = React.useState(false);
  const [bookmarkedNote, setBookmarkedNote] = React.useState(false);
  const [swatchId, setSwatchId] = React.useState<string>("lavender");
  const [showDraftCard, setShowDraftCard] = React.useState(false);

  // 4. Practice Quiz state
  const [quizIndex, setQuizIndex] = React.useState(0);
  const [selectedOption, setSelectedOption] = React.useState<number | null>(null);
  const [quizScore, setQuizScore] = React.useState(0);
  const [quizFinished, setQuizFinished] = React.useState(false);

  const currentCard = DEMO_FLASHCARDS[cardIndex] ?? DEMO_FLASHCARDS[0];
  const currentQuiz = DEMO_QUIZ_QUESTIONS[quizIndex] ?? DEMO_QUIZ_QUESTIONS[0];
  const activeSwatch =
    DEMO_REVIEWER_HIGHLIGHT_SWATCHES.find((s) => s.id === swatchId) ??
    DEMO_REVIEWER_HIGHLIGHT_SWATCHES[0];

  const handleRateFlashcard = () => {
    setReviewedCount((count) => count + 1);
    setIsFlipped(false);
    setShowCardHint(false);
    setCardIndex((prev) => (prev + 1) % DEMO_FLASHCARDS.length);
    setCardTransitionKey((key) => key + 1);
  };

  const toggleClozeBlank = (id: string) => {
    setRevealedBlanks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allClozeRevealed = DEMO_CLOZE_CARD.segments.every((seg) =>
    seg.type === "blank" ? Boolean(revealedBlanks[seg.blank.id]) : true
  );

  const handleToggleAllCloze = () => {
    if (allClozeRevealed) {
      setRevealedBlanks({});
    } else {
      const next: Record<string, boolean> = {};
      for (const seg of DEMO_CLOZE_CARD.segments) {
        if (seg.type === "blank") next[seg.blank.id] = true;
      }
      setRevealedBlanks(next);
    }
  };

  const handleSelectQuizOption = (optionIndex: number) => {
    if (selectedOption !== null) return;
    setSelectedOption(optionIndex);
    if (optionIndex === currentQuiz.correctIndex) {
      setQuizScore((score) => score + 1);
    }
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= DEMO_QUIZ_QUESTIONS.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((prev) => prev + 1);
      setSelectedOption(null);
    }
  };

  const handleRestartQuiz = () => {
    setQuizIndex(0);
    setSelectedOption(null);
    setQuizScore(0);
    setQuizFinished(false);
  };

  return (
    <section
      id="experience"
      aria-labelledby="experience-heading"
      className="scroll-mt-20 border-t border-[var(--landing-border)]"
    >
      <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">
        <ScrollReveal variant="mask">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-[34rem]">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--landing-accent-text)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--landing-accent)]"
                />
                <span>Interactive Preview · Sample Study Data</span>
              </div>
              <h2
                id="experience-heading"
                className="font-landing-display mt-3.5 text-[2rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-[var(--landing-ink)] sm:text-[2.65rem]"
              >
                Feel the rhythm{" "}
                <span className="font-editorial font-normal italic tracking-[-0.01em] text-[var(--landing-accent-text)]">
                  before you sign in.
                </span>
              </h2>
            </div>

            <p className="max-w-[38ch] text-[15px] leading-[1.7] text-[var(--landing-muted)]">
              Try a flashcard flip, reveal Cloze blanks, highlight inside a sample
              reviewer, or check a practice question—running entirely in your browser
              with sample content.
            </p>
          </div>
        </ScrollReveal>

        <ScrollReveal variant="scale" delayMs={80} className="mt-12">
          <div className="overflow-hidden rounded-[28px] border border-[var(--landing-border)] bg-[var(--landing-surface)] shadow-[0_28px_72px_-38px_rgba(37,28,50,0.24)] dark:shadow-[0_32px_80px_-34px_rgba(0,0,0,0.72)]">
            {/* Studio Tab Strip */}
            <div
              role="tablist"
              aria-label="Interactive study demonstrations"
              className="grid grid-cols-2 border-b border-[var(--landing-border)] bg-[var(--landing-surface-subtle)]/75 sm:grid-cols-4"
            >
              {DEMO_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`demo-tab-${tab.id}`}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    aria-controls={`demo-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "group relative flex min-h-[60px] items-center gap-3 px-4 py-3.5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6",
                      active
                        ? "bg-[var(--landing-surface)] text-[var(--landing-ink)]"
                        : "text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        active
                          ? "text-[var(--landing-accent-text)]"
                          : "text-[var(--landing-subtle)] group-hover:text-[var(--landing-ink)]"
                      )}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold sm:text-[13px]">
                        {tab.label}
                      </p>
                      <p className="hidden truncate text-[11px] text-[var(--landing-subtle)] lg:block">
                        {tab.caption}
                      </p>
                    </div>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--landing-accent)]"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Demo Canvas Body */}
            <div className="p-6 sm:p-9 lg:p-11">
              {/* =============================================================
                  TAB 1 — 3D FLASHCARD FLIP
                  ============================================================= */}
              {activeTab === "flashcard" ? (
                <div
                  id="demo-panel-flashcard"
                  role="tabpanel"
                  aria-labelledby="demo-tab-flashcard"
                  className="folio-stage-enter mx-auto max-w-[660px]"
                >
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--landing-subtle)]">
                    <span>
                      Sample deck · Card {cardIndex + 1} of {DEMO_FLASHCARDS.length}
                    </span>
                    <span className="tabular-nums">
                      {reviewedCount > 0
                        ? `${reviewedCount} rated in this preview`
                        : "Click card to flip"}
                    </span>
                  </div>

                  <div
                    key={cardTransitionKey}
                    className="folio-flip-scene folio-slide-in-right"
                  >
                    <button
                      type="button"
                      onClick={() => setIsFlipped((prev) => !prev)}
                      aria-label={
                        isFlipped
                          ? "Show flashcard question side"
                          : "Flip flashcard to reveal answer"
                      }
                      className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--landing-surface)] rounded-[22px]"
                    >
                      <div
                        data-flipped={isFlipped ? "true" : "false"}
                        className="folio-flip-inner min-h-[250px] sm:min-h-[270px]"
                      >
                        {/* Front Face */}
                        <div className="folio-flip-face folio-flip-face-front flex flex-col justify-between rounded-[22px] border border-[var(--landing-border-strong)] bg-[var(--landing-surface-subtle)] p-6 sm:p-8">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent-text)]">
                            <span>{currentCard.topic}</span>
                            <span className="rounded-full bg-[var(--landing-accent-soft)] px-2.5 py-0.5 normal-case tracking-normal">
                              {currentCard.dueLabel}
                            </span>
                          </div>

                          <p className="font-landing-display my-6 text-lg font-bold leading-snug tracking-[-0.02em] text-[var(--landing-ink)] sm:text-[1.45rem]">
                            {currentCard.front}
                          </p>

                          <div className="flex items-center justify-between text-xs text-[var(--landing-subtle)]">
                            <span>Question · Sample preview</span>
                            <span className="font-medium text-[var(--landing-accent-text)]">
                              Tap to reveal answer →
                            </span>
                          </div>
                        </div>

                        {/* Back Face */}
                        <div className="folio-flip-face folio-flip-face-back flex flex-col justify-between rounded-[22px] border border-[var(--landing-accent)]/45 bg-[var(--landing-surface-raised)] p-6 shadow-[0_18px_40px_-28px_rgba(139,100,199,0.45)] sm:p-8">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent-text)]">
                            <span>Answer</span>
                            <span>{currentCard.topic}</span>
                          </div>

                          <p className="my-6 text-[15px] leading-[1.72] text-[var(--landing-ink)] sm:text-base">
                            {currentCard.back}
                          </p>

                          <div className="flex items-center justify-between text-xs text-[var(--landing-subtle)]">
                            <span>Rate recall below to advance</span>
                            <span>Tap to flip back</span>
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Card Actions & SM-2 Rating Controls */}
                  <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() => setShowCardHint((prev) => !prev)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-full border border-[var(--landing-border)] px-3.5 text-xs font-medium text-[var(--landing-muted)] transition-colors hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-ink)]"
                    >
                      <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{showCardHint ? "Hide hint" : "Show hint"}</span>
                    </button>

                    {isFlipped ? (
                      <div className="folio-panel-reveal grid grid-cols-4 gap-2">
                        {DEMO_SM2_RATINGS.map((rating) => (
                          <button
                            key={rating.id}
                            type="button"
                            onClick={handleRateFlashcard}
                            className="flex min-h-[44px] flex-col items-center justify-center rounded-xl border border-[var(--landing-border-strong)] bg-[var(--landing-surface-subtle)] px-3 py-1.5 text-center transition-all duration-150 hover:border-[var(--landing-accent)] hover:bg-[var(--landing-accent-soft)] active:scale-[0.97]"
                          >
                            <span className="text-xs font-semibold text-[var(--landing-ink)]">
                              {rating.label}
                            </span>
                            <span className="text-[10.5px] text-[var(--landing-subtle)] tabular-nums">
                              {rating.interval}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsFlipped(true)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--landing-cta-bg)] px-5 text-xs font-semibold text-[var(--landing-cta-fg)] transition-all duration-150 hover:bg-[var(--landing-cta-hover)] active:scale-[0.98]"
                      >
                        Reveal answer
                      </button>
                    )}
                  </div>

                  {showCardHint ? (
                    <p className="folio-panel-reveal mt-3 rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] px-4 py-2.5 text-xs text-[var(--landing-muted)]">
                      <span className="font-semibold text-[var(--landing-ink)]">
                        Hint:
                      </span>{" "}
                      {currentCard.hint}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* =============================================================
                  TAB 2 — CLOZE DELETION REVEAL
                  ============================================================= */}
              {activeTab === "cloze" ? (
                <div
                  id="demo-panel-cloze"
                  role="tabpanel"
                  aria-labelledby="demo-tab-cloze"
                  className="folio-stage-enter mx-auto max-w-[660px]"
                >
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--landing-subtle)]">
                    <span>{DEMO_CLOZE_CARD.topic}</span>
                    <span>Click any masked token to reveal</span>
                  </div>

                  <div className="rounded-[22px] border border-[var(--landing-border-strong)] bg-[var(--landing-surface-subtle)] p-6 sm:p-9">
                    <p className="text-base leading-[2] text-[var(--landing-ink)] sm:text-[1.18rem]">
                      {DEMO_CLOZE_CARD.segments.map((segment, idx) => {
                        if (segment.type === "text") {
                          return <React.Fragment key={idx}>{segment.value}</React.Fragment>;
                        }
                        const open = Boolean(revealedBlanks[segment.blank.id]);
                        return (
                          <button
                            key={segment.blank.id}
                            type="button"
                            onClick={() => toggleClozeBlank(segment.blank.id)}
                            aria-pressed={open}
                            className={cn(
                              "mx-1 inline-flex items-baseline gap-1 rounded-lg border px-2.5 py-0.5 align-baseline font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              open
                                ? "folio-cloze-revealed border-[var(--landing-accent)]/50 bg-[var(--landing-surface)] text-[var(--landing-accent-text)]"
                                : "border-dashed border-[var(--landing-accent)] bg-[var(--landing-accent-soft)] text-[var(--landing-accent-text)] hover:brightness-95"
                            )}
                          >
                            <span className="text-[10px] font-bold uppercase opacity-75">
                              {segment.blank.group}
                            </span>
                            <span>{open ? segment.blank.answer : "[ ··· ]"}</span>
                          </button>
                        );
                      })}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowClozeHint((prev) => !prev)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--landing-border)] px-3.5 text-xs font-medium text-[var(--landing-muted)] transition-colors hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-ink)]"
                    >
                      <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{showClozeHint ? "Hide hint" : "Show hint"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleAllCloze}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-5 text-xs font-semibold text-[var(--landing-cta-fg)] transition-all hover:bg-[var(--landing-cta-hover)] active:scale-[0.98]"
                    >
                      {allClozeRevealed ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reset blanks</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reveal all blanks</span>
                        </>
                      )}
                    </button>
                  </div>

                  {showClozeHint ? (
                    <p className="folio-panel-reveal mt-3 rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface-subtle)] px-4 py-2.5 text-xs text-[var(--landing-muted)]">
                      <span className="font-semibold text-[var(--landing-ink)]">
                        Hint:
                      </span>{" "}
                      {DEMO_CLOZE_CARD.hint}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* =============================================================
                  TAB 3 — INTERACTIVE SAMPLE REVIEWER NOTE
                  ============================================================= */}
              {activeTab === "reviewer" ? (
                <div
                  id="demo-panel-reviewer"
                  role="tabpanel"
                  aria-labelledby="demo-tab-reviewer"
                  className="folio-stage-enter mx-auto max-w-[740px]"
                >
                  {/* Sample Reviewer Controls */}
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFocusMode((prev) => !prev)}
                        aria-pressed={focusMode}
                        className={cn(
                          "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors",
                          focusMode
                            ? "border-[var(--landing-accent)] bg-[var(--landing-accent-soft)] text-[var(--landing-accent-text)]"
                            : "border-[var(--landing-border)] text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                        )}
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{focusMode ? "Focus active" : "Focus mode"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setBookmarkedNote((prev) => !prev)}
                        aria-pressed={bookmarkedNote}
                        className={cn(
                          "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors",
                          bookmarkedNote
                            ? "border-[var(--landing-accent)] bg-[var(--landing-accent-soft)] text-[var(--landing-accent-text)]"
                            : "border-[var(--landing-border)] text-[var(--landing-muted)] hover:text-[var(--landing-ink)]"
                        )}
                      >
                        <Bookmark
                          className={cn(
                            "h-3.5 w-3.5",
                            bookmarkedNote && "fill-current"
                          )}
                          aria-hidden="true"
                        />
                        <span>{bookmarkedNote ? "Bookmarked" : "Bookmark"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowDraftCard((prev) => !prev)}
                        aria-pressed={showDraftCard}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--landing-border)] px-3.5 text-xs font-medium text-[var(--landing-muted)] transition-colors hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-ink)]"
                      >
                        <Sparkles
                          className="h-3.5 w-3.5 text-[var(--landing-accent-text)]"
                          aria-hidden="true"
                        />
                        <span>
                          {showDraftCard ? "Hide card preview" : "Note → Flashcard"}
                        </span>
                      </button>
                    </div>

                    {/* Highlight Color Swatches */}
                    <div
                      role="group"
                      aria-label="Highlight tint"
                      className="flex items-center gap-1.5"
                    >
                      <span className="mr-1 text-[11px] text-[var(--landing-subtle)]">
                        Highlight:
                      </span>
                      {DEMO_REVIEWER_HIGHLIGHT_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.id}
                          type="button"
                          onClick={() => setSwatchId(swatch.id)}
                          aria-label={`Apply ${swatch.label} highlight`}
                          aria-pressed={swatch.id === swatchId}
                          style={{ backgroundColor: swatch.bg }}
                          className={cn(
                            "h-6 w-6 rounded-full border transition-transform hover:scale-105",
                            swatch.id === swatchId
                              ? "border-[var(--landing-ink)] ring-2 ring-[var(--landing-accent)]/40"
                              : "border-[var(--landing-border-strong)]"
                          )}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Interactive Reviewer Surface */}
                  <div
                    className={cn(
                      "mx-auto rounded-[22px] border border-[var(--landing-border-strong)] bg-[var(--landing-surface-subtle)] p-6 transition-all duration-300 sm:p-8",
                      focusMode ? "max-w-[540px] shadow-[0_18px_42px_-26px_rgba(139,100,199,0.4)]" : "max-w-full"
                    )}
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--landing-subtle)]">
                      Sample Reviewer · Cognitive Science
                    </p>
                    <h4 className="font-landing-display mt-2 text-lg font-bold tracking-[-0.02em] text-[var(--landing-ink)]">
                      Active Retrieval & Memory Consolidation
                    </h4>
                    <p className="mt-3 text-sm leading-[1.82] text-[var(--landing-muted)]">
                      Re-reading highlighted notes feels productive because recognition
                      creates fluency. True retention accelerates when you close the
                      note and reconstruct the concept from memory.{" "}
                      <mark
                        style={{
                          backgroundColor:
                            resolvedTheme === "dark"
                              ? activeSwatch.darkBg
                              : activeSwatch.bg,
                        }}
                        className="rounded-md px-1.5 py-0.5 text-[var(--landing-ink)]"
                      >
                        Testing yourself shortly before forgetting doubles long-term
                        recall durability compared to massed restudy.
                      </mark>
                    </p>

                    {showDraftCard ? (
                      <div className="folio-panel-reveal mt-5 rounded-2xl border border-[var(--landing-accent)]/35 bg-[var(--landing-surface)] p-4">
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent-text)]">
                          <span>Captured Flashcard Draft · Local preview</span>
                          <span>Basic card</span>
                        </div>
                        <p className="mt-2 text-xs font-semibold text-[var(--landing-ink)]">
                          Front: Why does spaced self-testing outperform massed restudy?
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--landing-muted)]">
                          Back: Testing yourself shortly before forgetting doubles
                          long-term recall durability compared to passive rereading.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* =============================================================
                  TAB 4 — PRACTICE QUIZ DEMO
                  ============================================================= */}
              {activeTab === "quiz" ? (
                <div
                  id="demo-panel-quiz"
                  role="tabpanel"
                  aria-labelledby="demo-tab-quiz"
                  className="folio-stage-enter mx-auto max-w-[660px]"
                >
                  {quizFinished ? (
                    <div className="rounded-[22px] border border-[var(--landing-border-strong)] bg-[var(--landing-surface-subtle)] p-8 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--landing-accent-text)]">
                        Sample Quiz Complete
                      </p>
                      <p className="font-landing-display mt-3 text-3xl font-extrabold tracking-[-0.03em] text-[var(--landing-ink)] tabular-nums">
                        {quizScore} / {DEMO_QUIZ_QUESTIONS.length} correct
                      </p>
                      <p className="mx-auto mt-2 max-w-[40ch] text-sm text-[var(--landing-muted)]">
                        Inside your workspace, any missed question is automatically
                        queued in Mistakes for targeted retry.
                      </p>
                      <button
                        type="button"
                        onClick={handleRestartQuiz}
                        className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--landing-cta-bg)] px-5 text-xs font-semibold text-[var(--landing-cta-fg)] transition-colors hover:bg-[var(--landing-cta-hover)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Try sample quiz again</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="mb-4 flex items-center justify-between text-xs text-[var(--landing-subtle)] tabular-nums">
                        <span>
                          Question {quizIndex + 1} of {DEMO_QUIZ_QUESTIONS.length} ·{" "}
                          {currentQuiz.format}
                        </span>
                        <span>{currentQuiz.topic}</span>
                      </div>

                      <div className="rounded-[22px] border border-[var(--landing-border-strong)] bg-[var(--landing-surface-subtle)] p-6 sm:p-7">
                        <p className="font-landing-display text-base font-bold leading-snug tracking-[-0.015em] text-[var(--landing-ink)] sm:text-lg">
                          {currentQuiz.prompt}
                        </p>

                        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {currentQuiz.options.map((option, idx) => {
                            const isSelected = selectedOption === idx;
                            const isCorrect = idx === currentQuiz.correctIndex;
                            const hasAnswered = selectedOption !== null;

                            return (
                              <button
                                key={option}
                                type="button"
                                disabled={hasAnswered}
                                onClick={() => handleSelectQuizOption(idx)}
                                className={cn(
                                  "flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  !hasAnswered &&
                                    "border-[var(--landing-border-strong)] bg-[var(--landing-surface)] text-[var(--landing-ink)] hover:border-[var(--landing-accent)]",
                                  hasAnswered &&
                                    isCorrect &&
                                    "folio-feedback-success border-emerald-500/60 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
                                  hasAnswered &&
                                    isSelected &&
                                    !isCorrect &&
                                    "folio-feedback-shake border-red-500/60 bg-red-500/10 text-red-700 dark:text-red-300",
                                  hasAnswered &&
                                    !isSelected &&
                                    !isCorrect &&
                                    "border-[var(--landing-border)] bg-[var(--landing-surface)]/60 text-[var(--landing-subtle)] opacity-70"
                                )}
                              >
                                <span>{option}</span>
                                {hasAnswered && isCorrect ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                ) : null}
                                {hasAnswered && isSelected && !isCorrect ? (
                                  <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>

                        {selectedOption !== null ? (
                          <div className="folio-panel-reveal mt-5 flex flex-col gap-4 border-t border-[var(--landing-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-xs leading-relaxed text-[var(--landing-muted)]">
                              <span className="font-semibold text-[var(--landing-ink)]">
                                {selectedOption === currentQuiz.correctIndex
                                  ? "Correct. "
                                  : "Not quite. "}
                              </span>
                              {currentQuiz.explanation}
                            </p>
                            <button
                              type="button"
                              onClick={handleNextQuizQuestion}
                              className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-full bg-[var(--landing-cta-bg)] px-4 text-xs font-semibold text-[var(--landing-cta-fg)] transition-colors hover:bg-[var(--landing-cta-hover)]"
                            >
                              {quizIndex + 1 >= DEMO_QUIZ_QUESTIONS.length
                                ? "View summary"
                                : "Next question →"}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
