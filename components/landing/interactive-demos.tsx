"use client";

import * as React from "react";
import {
  Bookmark,
  CheckCircle2,
  Eye,
  EyeOff,
  Hash,
  Lightbulb,
  Maximize2,
  RotateCcw,
  RotateCw,
  XCircle,
} from "lucide-react";
import {
  FlashcardsIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { QuestionInput } from "@/components/quiz/question-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { checkQuestionAnswer } from "@/lib/quiz/checker";
import {
  buildDemoInteractiveReviewerDoc,
  DEMO_CLOZE_CARD,
  DEMO_FLASHCARDS,
  DEMO_REAL_QUIZ_RECORDS,
  DEMO_REVIEWER_HIGHLIGHT_SWATCHES,
  DEMO_SM2_RATINGS,
} from "@/lib/landing/demo-data";
import { QUESTION_TYPE_LABELS } from "@/types/database";
import type { QuizUserAnswer } from "@/types/quiz";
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
    caption: "SM-2 active recall",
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
    caption: "Focus & highlights",
    icon: ReviewersIcon,
  },
  {
    id: "quiz",
    label: "Practice Quiz",
    caption: "Real answer checker",
    icon: PracticeQuizIcon,
  },
] as const;

/**
 * 100% client-side interactive demonstrations powered directly by Folion's real
 * reusable components (`RichTextViewer`, `QuestionInput`, `checkQuestionAnswer`,
 * `Badge`, `Button`) and locally bundled sample data (`lib/landing/demo-data.ts`).
 * Triggers zero database queries and zero network requests.
 */
export function InteractiveLandingDemos() {
  const [activeTab, setActiveTab] = React.useState<DemoTabId>("flashcard");

  // 1. Flashcard Flip state
  const [cardIndex, setCardIndex] = React.useState(0);
  const [isFlipped, setIsFlipped] = React.useState(false);
  const [reviewedCount, setReviewedCount] = React.useState(0);
  const [cardTransitionKey, setCardTransitionKey] = React.useState(0);

  // 2. Cloze Deletion state (matches real FlashcardStudio & FlashcardEditorDialog)
  const [activeClozeGroup, setActiveClozeGroup] = React.useState<number>(1);
  const [clozeRevealed, setClozeRevealed] = React.useState(false);
  const [showClozeHint, setShowClozeHint] = React.useState(false);

  // 3. Reviewer Reading state (uses real RichTextViewer & HIGHLIGHT_PRESETS)
  const [focusMode, setFocusMode] = React.useState(false);
  const [bookmarkedNote, setBookmarkedNote] = React.useState(false);
  const [swatchId, setSwatchId] = React.useState<string>("purple");
  const [showDraftCard, setShowDraftCard] = React.useState(false);

  // 4. Practice Quiz state (uses real QuestionInput + checkQuestionAnswer)
  const [quizIndex, setQuizIndex] = React.useState(0);
  const [quizAnswers, setQuizAnswers] = React.useState<
    Record<string, QuizUserAnswer>
  >({});
  const [checkedQuestionIds, setCheckedQuestionIds] = React.useState<
    Record<string, boolean>
  >({});
  const [quizFinished, setQuizFinished] = React.useState(false);

  const currentCard = DEMO_FLASHCARDS[cardIndex] ?? DEMO_FLASHCARDS[0];
  const currentQuizRecord =
    DEMO_REAL_QUIZ_RECORDS[quizIndex] ?? DEMO_REAL_QUIZ_RECORDS[0]!;
  const activeSwatch =
    DEMO_REVIEWER_HIGHLIGHT_SWATCHES.find((s) => s.id === swatchId) ??
    DEMO_REVIEWER_HIGHLIGHT_SWATCHES[0]!;

  const interactiveReviewerDoc = React.useMemo(
    () => buildDemoInteractiveReviewerDoc(activeSwatch.color),
    [activeSwatch.color]
  );

  const handleRateFlashcard = () => {
    setReviewedCount((count) => count + 1);
    setIsFlipped(false);
    setCardIndex((prev) => (prev + 1) % DEMO_FLASHCARDS.length);
    setCardTransitionKey((key) => key + 1);
  };

  const currentQuizAnswer = quizAnswers[currentQuizRecord.id];
  const currentQuizChecked = Boolean(checkedQuestionIds[currentQuizRecord.id]);
  const currentQuizFeedback = currentQuizChecked
    ? checkQuestionAnswer(currentQuizRecord, currentQuizAnswer)
    : null;

  const answeredQuizCount = Object.keys(quizAnswers).length;
  const quizCorrectScore = DEMO_REAL_QUIZ_RECORDS.reduce((acc, record) => {
    const ans = quizAnswers[record.id];
    if (!ans) return acc;
    return acc + (checkQuestionAnswer(record, ans).isCorrect ? 1 : 0);
  }, 0);
  const quizProgressPct = Math.round(
    ((quizIndex + 1) / DEMO_REAL_QUIZ_RECORDS.length) * 100
  );

  const handleSelectAnswer = (next: QuizUserAnswer) => {
    if (currentQuizChecked) return;
    setQuizAnswers((prev) => ({ ...prev, [currentQuizRecord.id]: next }));
  };

  const handleCheckPracticeAnswer = () => {
    if (!currentQuizAnswer) return;
    setCheckedQuestionIds((prev) => ({
      ...prev,
      [currentQuizRecord.id]: true,
    }));
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= DEMO_REAL_QUIZ_RECORDS.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((prev) => prev + 1);
    }
  };

  const handleRestartQuiz = () => {
    setQuizIndex(0);
    setQuizAnswers({});
    setCheckedQuestionIds({});
    setQuizFinished(false);
  };

  return (
    <section
      id="experience"
      aria-labelledby="experience-heading"
      className="scroll-mt-20 border-t border-[var(--landing-border)]"
    >
      <div className="mx-auto max-w-[1180px] px-4 min-[390px]:px-[18px] py-16 sm:px-6 lg:px-10 sm:py-32">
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
              Try Folionz&apos;s actual study components—flip flashcards, reveal
              Cloze groups, switch semantic highlights, or check a practice
              question right in your browser.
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
                      "group relative flex min-h-[60px] items-center gap-3 px-4 py-3.5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer sm:px-6",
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
            <div className="p-4 sm:p-9 lg:p-11">
              {/* =============================================================
                  TAB 1 — AUTHENTIC FLASHCARD STUDIO FLIP & SM-2 RATINGS
                  ============================================================= */}
              {activeTab === "flashcard" ? (
                <div
                  id="demo-panel-flashcard"
                  role="tabpanel"
                  aria-labelledby="demo-tab-flashcard"
                  className="folio-stage-enter mx-auto max-w-[680px]"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Card {cardIndex + 1} of {DEMO_FLASHCARDS.length} · Sample deck
                    </span>
                    <span className="tabular-nums">
                      {reviewedCount > 0
                        ? `${reviewedCount} rated in this preview`
                        : "Tap card to reveal answer"}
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
                      className="block w-full rounded-[22px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--landing-surface)] cursor-pointer"
                    >
                      <div
                        data-flipped={isFlipped ? "true" : "false"}
                        className="folio-flip-inner min-h-[300px] sm:min-h-[290px]"
                      >
                        {/* Front Face (matches FlashcardStudio Card) */}
                        <div className="folio-flip-face folio-flip-face-front flex flex-col justify-between rounded-[22px] border border-border bg-card p-5 sm:p-7">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="brand">Basic</Badge>
                              <Badge variant="outline">{currentCard.subject}</Badge>
                              <Badge
                                variant={
                                  currentCard.mastery === "Mastered"
                                    ? "success"
                                    : currentCard.mastery === "Learning"
                                      ? "highlight"
                                      : "default"
                                }
                              >
                                {currentCard.mastery}
                              </Badge>
                              {currentCard.tags.map((tag) => (
                                <Badge
                                  key={tag}
                                  variant="default"
                                  className="gap-0.5 font-normal"
                                >
                                  <Hash className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          </div>

                          <div className="my-6 text-center">
                            <RichTextViewer
                              doc={currentCard.frontDoc}
                              interactiveImages={false}
                              className="text-lg font-medium text-foreground sm:text-xl"
                            />
                          </div>

                          <div className="flex justify-center">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 py-1.5 text-xs font-medium text-muted-foreground">
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              Reveal answer
                            </span>
                          </div>
                        </div>

                        {/* Back Face */}
                        <div className="folio-flip-face folio-flip-face-back flex flex-col justify-between rounded-[22px] border border-brand/45 bg-card p-5 sm:p-7">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                            <div className="flex items-center gap-1.5">
                              <Badge variant="success">Answer</Badge>
                              <Badge variant="outline">{currentCard.topic}</Badge>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <RotateCw className="h-3 w-3" aria-hidden="true" />
                              Tap to flip back
                            </span>
                          </div>

                          <div className="my-5 space-y-3 text-center">
                            <RichTextViewer
                              doc={currentCard.backDoc}
                              interactiveImages={false}
                              className="text-[15px] text-foreground sm:text-base"
                            />
                            <div className="rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5 text-left text-xs text-muted-foreground">
                              <span className="font-semibold text-foreground">
                                Extra study notes:
                              </span>{" "}
                              {currentCard.notes}
                            </div>
                          </div>

                          <div className="text-center text-xs text-muted-foreground">
                            How well did you recall this card?
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Authentic SM-2 Rating Controls */}
                  <div className="mt-5">
                    {isFlipped ? (
                      <div className="folio-panel-reveal grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {DEMO_SM2_RATINGS.map((rating) => (
                          <button
                            key={rating.id}
                            type="button"
                            onClick={handleRateFlashcard}
                            className={cn(
                              "flex min-h-[54px] flex-col items-center justify-center rounded-2xl border px-3 py-2 transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              rating.tone === "destructive" &&
                                "border-destructive/30 bg-destructive-soft/70 text-destructive-text hover:bg-destructive-soft",
                              rating.tone === "highlight" &&
                                "border-highlight/40 bg-highlight-soft/70 text-highlight-text hover:bg-highlight-soft",
                              rating.tone === "brand" &&
                                "border-brand/40 bg-brand-soft/80 text-brand-text hover:bg-brand-soft",
                              rating.tone === "success" &&
                                "border-success/40 bg-success-soft/80 text-success-text hover:bg-success-soft"
                            )}
                          >
                            <span className="text-sm font-semibold">
                              {rating.shortcut} · {rating.label}
                            </span>
                            <span className="text-[11px] opacity-80 tabular-nums">
                              {rating.interval}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          onClick={() => setIsFlipped(true)}
                          className="min-h-[44px]"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          Reveal answer
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {/* =============================================================
                  TAB 2 — REAL RichTextViewer CLOZE DELETION RECALL
                  ============================================================= */}
              {activeTab === "cloze" ? (
                <div
                  id="demo-panel-cloze"
                  role="tabpanel"
                  aria-labelledby="demo-tab-cloze"
                  className="folio-stage-enter mx-auto max-w-[680px]"
                >
                  <div className="rounded-[22px] border border-border bg-card p-5 sm:p-7">
                    {/* Authentic Cloze Group Switcher (matches FlashcardEditorDialog Preview) */}
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="brand">Cloze</Badge>
                        <Badge variant="outline">{DEMO_CLOZE_CARD.subject}</Badge>
                        <span className="ml-1 text-xs text-muted-foreground">
                          Test group:
                        </span>
                        {DEMO_CLOZE_CARD.groups.map((g) => (
                          <Button
                            key={g.group}
                            type="button"
                            size="sm"
                            variant={
                              activeClozeGroup === g.group ? "default" : "outline"
                            }
                            className="h-7 px-2.5 text-xs"
                            onClick={() => {
                              setActiveClozeGroup(g.group);
                              setClozeRevealed(false);
                            }}
                          >
                            {g.label}
                          </Button>
                        ))}
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setClozeRevealed((prev) => !prev)}
                      >
                        {clozeRevealed ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Hide answer
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Reveal blank
                          </>
                        )}
                      </Button>
                    </div>

                    {/* REAL Folion RichTextViewer rendering interactive Cloze marks */}
                    <div className="py-4">
                      <RichTextViewer
                        doc={DEMO_CLOZE_CARD.doc}
                        clozeMode={clozeRevealed ? "revealed" : "hidden"}
                        activeClozeGroup={activeClozeGroup}
                        onRevealCloze={() => setClozeRevealed(true)}
                        interactiveImages={false}
                        className="text-base leading-[1.9] text-foreground sm:text-lg"
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowClozeHint((prev) => !prev)}
                    >
                      <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                      {showClozeHint ? "Hide hint" : "Show hint"}
                    </Button>

                    <span className="text-xs text-muted-foreground">
                      Tap the highlighted blank inline or switch between c1 &amp; c2
                    </span>
                  </div>

                  {showClozeHint ? (
                    <p className="folio-panel-reveal mt-3 rounded-xl border border-border bg-card px-4 py-2.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        Hint:
                      </span>{" "}
                      {DEMO_CLOZE_CARD.hint}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* =============================================================
                  TAB 3 — REAL RichTextViewer REVIEWER & 6 SEMANTIC HIGHLIGHTS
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
                      <Button
                        type="button"
                        size="sm"
                        variant={focusMode ? "soft" : "outline"}
                        onClick={() => setFocusMode((prev) => !prev)}
                        aria-pressed={focusMode}
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {focusMode ? "Focus active" : "Focus mode"}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant={bookmarkedNote ? "soft" : "outline"}
                        onClick={() => setBookmarkedNote((prev) => !prev)}
                        aria-pressed={bookmarkedNote}
                      >
                        <Bookmark
                          className={cn(
                            "h-3.5 w-3.5",
                            bookmarkedNote && "fill-current"
                          )}
                          aria-hidden="true"
                        />
                        {bookmarkedNote ? "Bookmarked" : "Bookmark"}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant={showDraftCard ? "soft" : "outline"}
                        onClick={() => setShowDraftCard((prev) => !prev)}
                        aria-pressed={showDraftCard}
                      >
                        <FlashcardsIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {showDraftCard ? "Hide card draft" : "Create flashcard"}
                      </Button>
                    </div>

                    {/* REAL 6 Highlight Color Presets from lib/rich-text/schema.ts */}
                    <div
                      role="group"
                      aria-label="Highlight color preset"
                      className="flex items-center gap-1.5"
                    >
                      <span className="mr-1 text-[11px] text-muted-foreground">
                        Highlight:
                      </span>
                      {DEMO_REVIEWER_HIGHLIGHT_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.id}
                          type="button"
                          onClick={() => setSwatchId(swatch.id)}
                          aria-label={`Apply ${swatch.label} highlight`}
                          aria-pressed={swatch.id === swatchId}
                          title={swatch.label}
                          className={cn(
                            "h-6 w-6 rounded-full border transition-transform hover:scale-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            swatch.swatchClass,
                            swatch.id === swatchId &&
                              "ring-2 ring-brand ring-offset-2 ring-offset-[var(--landing-surface)]"
                          )}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Interactive Reviewer Surface rendered by REAL RichTextViewer */}
                  <div
                    className={cn(
                      "mx-auto rounded-[22px] border border-border bg-card p-4 transition-all duration-300 sm:p-8",
                      focusMode
                        ? "max-w-[540px] border-brand/40 shadow-md"
                        : "max-w-full"
                    )}
                  >
                    <div className="mb-3 flex flex-wrap items-center gap-1.5">
                      <Badge variant="brand">Cognitive Science</Badge>
                      <Badge variant="default">Memory Consolidation</Badge>
                    </div>

                    <RichTextViewer
                      doc={interactiveReviewerDoc}
                      interactiveImages={false}
                    />

                    {showDraftCard ? (
                      <div className="folio-panel-reveal mt-5 rounded-2xl border border-brand/35 bg-surface-subtle p-4">
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-text">
                          <span>Note → Flashcard Draft</span>
                          <span>Basic card</span>
                        </div>
                        <p className="mt-2 text-xs font-semibold text-foreground">
                          Front: Why does spaced self-testing outperform massed restudy?
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          Back: Testing yourself shortly before forgetting doubles
                          long-term recall durability compared to passive rereading.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* =============================================================
                  TAB 4 — REAL QuestionInput + checkQuestionAnswer PRACTICE QUIZ
                  ============================================================= */}
              {activeTab === "quiz" ? (
                <div
                  id="demo-panel-quiz"
                  role="tabpanel"
                  aria-labelledby="demo-tab-quiz"
                  className="folio-stage-enter mx-auto max-w-[680px]"
                >
                  {quizFinished ? (
                    <div className="rounded-[22px] border border-border bg-card p-8 text-center">
                      <Badge variant="brand">Practice Mode · Sample Complete</Badge>
                      <p className="font-landing-display mt-3 text-3xl font-extrabold tracking-[-0.03em] text-foreground tabular-nums">
                        {quizCorrectScore} / {DEMO_REAL_QUIZ_RECORDS.length} correct
                      </p>
                      <p className="mx-auto mt-2 max-w-[40ch] text-sm text-muted-foreground">
                        Inside your workspace, any missed question is automatically
                        queued in Mistakes for targeted retry.
                      </p>
                      <Button
                        type="button"
                        onClick={handleRestartQuiz}
                        className="mt-6 min-h-[44px]"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Try sample quiz again
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Authentic Quiz Bar Progress Strip (matches redesigned QuizPlayer) */}
                      <div className="rounded-[20px] border border-border bg-card px-5 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="inline-flex items-center rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold leading-none text-brand-text">
                              Practice Mode
                            </span>
                            <span className="text-sm font-semibold text-foreground tabular-nums">
                              Question {quizIndex + 1} of {DEMO_REAL_QUIZ_RECORDS.length}
                            </span>
                          </div>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            <strong className="font-semibold text-foreground">
                              {answeredQuizCount}
                            </strong>{" "}
                            / {DEMO_REAL_QUIZ_RECORDS.length} answered
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Sample quiz progress"
                          aria-valuemin={0}
                          aria-valuemax={DEMO_REAL_QUIZ_RECORDS.length}
                          aria-valuenow={quizIndex + 1}
                          className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                        >
                          <div
                            className="h-full rounded-full bg-brand transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={{ width: `${quizProgressPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Authentic Active Question Card powered by REAL QuestionInput */}
                      <div className="rounded-[22px] border border-border bg-card p-5 sm:p-7">
                        <div className="mb-3 flex flex-wrap items-center gap-1.5">
                          <Badge variant="brand">
                            {QUESTION_TYPE_LABELS[currentQuizRecord.type]}
                          </Badge>
                          {currentQuizRecord.tags?.map((tag) => (
                            <Badge key={tag} variant="outline">
                              #{tag}
                            </Badge>
                          ))}
                        </div>

                        <p className="mb-5 text-base font-medium leading-relaxed text-foreground sm:text-lg">
                          {currentQuizRecord.question}
                        </p>

                        <QuestionInput
                          question={currentQuizRecord}
                          value={currentQuizAnswer}
                          onChange={handleSelectAnswer}
                          disabled={currentQuizChecked}
                          feedback={currentQuizFeedback}
                        />

                        {currentQuizFeedback ? (
                          <div
                            className={cn(
                              "folio-panel-reveal mt-5 rounded-2xl border p-4 text-xs leading-relaxed",
                              currentQuizFeedback.isCorrect
                                ? "border-success/40 bg-success-soft/60 text-foreground"
                                : "border-destructive/40 bg-destructive-soft/60 text-foreground"
                            )}
                          >
                            <div className="flex items-center gap-2 font-semibold">
                              {currentQuizFeedback.isCorrect ? (
                                <>
                                  <CheckCircle2
                                    className="h-4 w-4 text-success-text"
                                    aria-hidden="true"
                                  />
                                  <span className="text-success-text">Correct</span>
                                </>
                              ) : (
                                <>
                                  <XCircle
                                    className="h-4 w-4 text-destructive-text"
                                    aria-hidden="true"
                                  />
                                  <span className="text-destructive-text">
                                    Not quite
                                  </span>
                                </>
                              )}
                            </div>
                            {currentQuizRecord.explanation ? (
                              <p className="mt-1.5 text-muted-foreground">
                                {currentQuizRecord.explanation}
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-border pt-4">
                          {!currentQuizChecked ? (
                            <Button
                              type="button"
                              variant="brand"
                              disabled={!currentQuizAnswer}
                              onClick={handleCheckPracticeAnswer}
                              className="min-h-[42px]"
                            >
                              Check answer
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              onClick={handleNextQuizQuestion}
                              className="min-h-[42px]"
                            >
                              {quizIndex + 1 >= DEMO_REAL_QUIZ_RECORDS.length
                                ? "Finish & view summary"
                                : "Next question"}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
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
