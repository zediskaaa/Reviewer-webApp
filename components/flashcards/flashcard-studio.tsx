"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  RotateCw,
  Shuffle,
} from "lucide-react";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { loadQuestionsForTopics } from "@/lib/cache/repository";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import { shuffleArray } from "@/lib/quiz/engine";
import {
  setFlashcardCardStatus,
  toggleQuestionBookmark,
} from "@/lib/storage/local-store";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { QUESTION_TYPE_LABELS, type QuestionRecord } from "@/types/database";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FlashcardStageSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

function FlashcardFrontBody({ question }: { question: QuestionRecord }) {
  return (
    <div className="space-y-5">
      <p className="text-xl sm:text-[23px] font-medium leading-relaxed text-foreground">
        {question.question}
      </p>

      {question.type === "multiple_choice" ? (
        <ul className="space-y-2 text-left max-w-xl mx-auto">
          {question.choices.map((c, idx) => (
            <li
              key={c.id}
              className="flex items-center gap-3 rounded-[14px] border border-border bg-surface-subtle/70 px-4 py-2.5 text-sm text-foreground"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold text-muted-foreground">
                {String.fromCharCode(65 + idx)}
              </span>
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {question.type === "modified_true_or_false" && question.choices?.underlinedTerm ? (
        <p className="text-sm text-muted-foreground">
          Evaluated term:{" "}
          <span className="font-semibold underline decoration-brand decoration-2 underline-offset-4 text-foreground">
            {question.choices.underlinedTerm}
          </span>
        </p>
      ) : null}

      {question.type === "enumeration" ? (
        <p className="text-sm text-muted-foreground">
          Recall {question.answer.items.length} items{" "}
          {question.answer.ordered ? "(in sequence)" : "(any order)"}.
        </p>
      ) : null}

      {question.type === "matching" ? (
        <div className="mx-auto max-w-xl grid grid-cols-1 gap-2 sm:grid-cols-2 text-left">
          <div className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle-foreground mb-1.5">
              Prompts
            </p>
            <ul className="space-y-1 text-sm text-foreground">
              {question.choices.prompts.map((p, idx) => (
                <li key={p.id}>
                  {idx + 1}. {p.text}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle-foreground mb-1.5">
              Options
            </p>
            <ul className="space-y-1 text-sm text-foreground">
              {question.choices.options.map((o, idx) => (
                <li key={o.id}>
                  {String.fromCharCode(65 + idx)}. {o.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FlashcardBackBody({ question }: { question: QuestionRecord }) {
  return (
    <div className="space-y-4">
      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-brand-text">
        Answer
      </p>

      {question.type === "enumeration" ? (
        <ol className="mx-auto max-w-xl space-y-2 text-left">
          {question.answer.items.map((item, idx) => (
            <li
              key={idx}
              className="flex items-center gap-3 rounded-[14px] border border-border bg-surface-subtle/70 px-4 py-2.5 text-base font-medium text-foreground"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text tabular-nums">
                {idx + 1}
              </span>
              <span>{item.accepted[0]}</span>
            </li>
          ))}
        </ol>
      ) : question.type === "matching" ? (
        <ul className="mx-auto max-w-xl space-y-2 text-left">
          {question.choices.prompts.map((p) => {
            const optId = question.answer.pairs[p.id];
            const optText =
              question.choices.options.find((o) => o.id === optId)?.text ?? "—";
            return (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border bg-surface-subtle/70 px-4 py-2.5 text-sm"
              >
                <span className="font-medium text-foreground">{p.text}</span>
                <span className="text-brand-text font-medium">→ {optText}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xl sm:text-2xl font-semibold text-foreground leading-snug">
          {formatCorrectAnswer(question)}
        </p>
      )}

      {question.explanation ? (
        <div className="mx-auto max-w-xl rounded-[16px] border border-border bg-surface-subtle p-4 text-left text-sm text-muted-foreground leading-relaxed">
          {question.explanation}
        </div>
      ) : null}
    </div>
  );
}

export function FlashcardStudio() {
  const searchParams = useSearchParams();
  const initialSubject = searchParams.get("subject");
  const initialTopic = searchParams.get("topic");

  const {
    userId,
    catalog,
    loading: catalogLoading,
    subjectById,
    topicById,
    topicsBySubject,
  } = useCatalog();
  const study = useLocalStudy();

  const [subjectOverride, setSubjectOverride] = React.useState<string | null>(null);
  const [topicOverride, setTopicOverride] = React.useState<string | null>(null);
  const [filterMode, setFilterMode] = React.useState<"all" | "learning">("all");
  const [cards, setCards] = React.useState<QuestionRecord[]>([]);
  const [loadingCards, setLoadingCards] = React.useState(false);
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [revealed, setRevealed] = React.useState(false);
  const [shuffled, setShuffled] = React.useState(false);

  const derivedTopic =
    initialTopic && topicById.has(initialTopic)
      ? topicById.get(initialTopic)!
      : null;

  const subjectId =
    subjectOverride ??
    derivedTopic?.subject_id ??
    (initialSubject && subjectById.has(initialSubject) ? initialSubject : "all");

  const topicId =
    topicOverride ?? (derivedTopic ? derivedTopic.id : "all");

  const availableTopics = React.useMemo(() => {
    if (!catalog) return [];
    if (subjectId === "all") return catalog.topics;
    return topicsBySubject.get(subjectId) ?? [];
  }, [catalog, subjectId, topicsBySubject]);

  const targetTopicIds = React.useMemo(() => {
    if (topicId !== "all") return [topicId];
    return availableTopics.map((t) => t.id);
  }, [topicId, availableTopics]);

  // Fetch cached/remote question bank for selected scope
  React.useEffect(() => {
    if (!catalog || targetTopicIds.length === 0) {
      return;
    }

    let cancelled = false;
    void loadQuestionsForTopics(userId, targetTopicIds, catalog)
      .then(({ questions }) => {
        if (cancelled) return;
        setCards(shuffled ? shuffleArray(questions) : questions);
        setCurrentIndex(0);
        setRevealed(false);
      })
      .catch((err) => {
        if (!cancelled) {
          notifyError("Unable to load flashcards", err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCards(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, catalog, targetTopicIds, shuffled]);

  const activeDeck = React.useMemo(
    () => (!catalog || targetTopicIds.length === 0 ? [] : cards),
    [catalog, targetTopicIds.length, cards]
  );

  const visibleCards = React.useMemo(() => {
    if (filterMode === "all") return activeDeck;
    return activeDeck.filter(
      (c) => study.flashcardProgress[c.id]?.status !== "known"
    );
  }, [activeDeck, filterMode, study.flashcardProgress]);

  const safeIndex =
    visibleCards.length > 0 ? Math.min(currentIndex, visibleCards.length - 1) : 0;

  const currentCard = visibleCards[safeIndex] ?? null;
  const knownCount = React.useMemo(
    () =>
      activeDeck.filter((c) => study.flashcardProgress[c.id]?.status === "known")
        .length,
    [activeDeck, study.flashcardProgress]
  );

  const goPrev = React.useCallback(() => {
    if (visibleCards.length === 0) return;
    setCurrentIndex((prev) => Math.max(0, Math.min(prev, visibleCards.length - 1) - 1));
    setRevealed(false);
  }, [visibleCards.length, setCurrentIndex, setRevealed]);

  const goNext = React.useCallback(() => {
    if (visibleCards.length === 0) return;
    setCurrentIndex((prev) =>
      Math.min(visibleCards.length - 1, Math.min(prev, visibleCards.length - 1) + 1)
    );
    setRevealed(false);
  }, [visibleCards.length, setCurrentIndex, setRevealed]);

  const markCard = React.useCallback(
    (status: "learning" | "known") => {
      if (!currentCard) return;
      setFlashcardCardStatus(userId, currentCard.id, status);
      if (safeIndex < visibleCards.length - 1) {
        setCurrentIndex(safeIndex + 1);
      }
      setRevealed(false);
    },
    [userId, currentCard, safeIndex, visibleCards.length, setCurrentIndex, setRevealed]
  );

  // Keyboard navigation
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === " " || e.key === "Enter") {
        if (currentCard) {
          e.preventDefault();
          setRevealed((r) => !r);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "1" && revealed) {
        e.preventDefault();
        markCard("learning");
      } else if (e.key === "2" && revealed) {
        e.preventDefault();
        markCard("known");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentCard, revealed, goPrev, goNext, markCard]);

  const handleShuffle = () => {
    setShuffled(true);
    setCards((prev) => shuffleArray(prev));
    setCurrentIndex(0);
    setRevealed(false);
    notifySuccess("Flashcards shuffled");
  };

  if (catalogLoading && !catalog) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-10 w-44" />
        <Skeleton className="h-16 rounded-[22px]" />
        <Skeleton className="h-96 rounded-[24px]" />
      </div>
    );
  }

  const currentTopic = currentCard ? topicById.get(currentCard.topic_id) : undefined;
  const currentSubject = currentTopic
    ? subjectById.get(currentTopic.subject_id)
    : undefined;
  const cardStatus = currentCard
    ? study.flashcardProgress[currentCard.id]?.status
    : undefined;
  const isBookmarked = currentCard
    ? study.bookmarkedQuestions.some((b) => b.questionId === currentCard.id)
    : false;

  const progressPct =
    visibleCards.length > 0
      ? Math.round(((safeIndex + 1) / visibleCards.length) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-[860px] space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Flashcards
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Active recall powered directly by the question bank.
          </p>
        </div>
        {activeDeck.length > 0 ? (
          <Badge variant="brand" className="self-start sm:self-auto px-3 py-1 tabular-nums">
            {knownCount} of {activeDeck.length} marked Know It
          </Badge>
        ) : null}
      </div>

      {/* Scope & Controls Toolbar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center flex-1">
            <Select
              value={subjectId}
              onValueChange={(next) => {
                setLoadingCards(true);
                setSubjectOverride(next);
                setTopicOverride("all");
              }}
            >
              <SelectTrigger className="w-full sm:w-52 rounded-full" aria-label="Select subject">
                <SelectValue placeholder="All subjects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All subjects</SelectItem>
                {(catalog?.subjects ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={topicId}
              onValueChange={(next) => {
                setLoadingCards(true);
                setTopicOverride(next);
              }}
            >
              <SelectTrigger className="w-full sm:w-56 rounded-full" aria-label="Select topic">
                <SelectValue placeholder="All topics" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All topics</SelectItem>
                {availableTopics.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={filterMode === "learning" ? "soft" : "outline"}
              size="sm"
              onClick={() => {
                setFilterMode((prev) => (prev === "all" ? "learning" : "all"));
                setCurrentIndex(0);
                setRevealed(false);
              }}
            >
              {filterMode === "learning" ? "Showing Still Learning" : "Still Learning only"}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleShuffle}
              disabled={cards.length < 2}
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              Shuffle
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Flashcard Stage */}
      {loadingCards ? (
        <FlashcardStageSkeleton />
      ) : !currentCard ? (
        <EmptyState
          icon={Layers}
          title={
            filterMode === "learning" && cards.length > 0
              ? "All cards in this deck are marked Know It"
              : "No flashcards available"
          }
          description={
            filterMode === "learning" && cards.length > 0
              ? "Switch back to All cards to review the entire deck again."
              : "Add questions inside any topic under Subjects, or select a different subject/topic."
          }
          action={
            filterMode === "learning" && cards.length > 0 ? (
              <Button onClick={() => setFilterMode("all")}>Show all cards</Button>
            ) : (
              <Button asChild variant="outline">
                <Link href="/subjects" prefetch={false}>
                  Go to Subjects
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Progress Header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
              <span>
                Card {safeIndex + 1} of {visibleCards.length}
              </span>
              <span>{progressPct}%</span>
            </div>
            <div
              role="progressbar"
              aria-label="Flashcard deck progress"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-full overflow-hidden rounded-full bg-card border border-border"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Interactive Centered Flashcard */}
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="brand">
                    {QUESTION_TYPE_LABELS[currentCard.type]}
                  </Badge>
                  {currentSubject ? (
                    <Badge variant="outline">{currentSubject.name}</Badge>
                  ) : null}
                  {cardStatus === "known" ? (
                    <Badge variant="success">Know It</Badge>
                  ) : cardStatus === "learning" ? (
                    <Badge variant="highlight">Still Learning</Badge>
                  ) : null}
                </div>

                <IconTooltip
                  label={isBookmarked ? "Remove bookmark" : "Bookmark card"}
                >
                  <Button
                    variant={isBookmarked ? "soft" : "ghost"}
                    size="iconSm"
                    aria-label={isBookmarked ? "Remove bookmark" : "Bookmark card"}
                    aria-pressed={isBookmarked}
                    onClick={() => {
                      const added = toggleQuestionBookmark(userId, {
                        questionId: currentCard.id,
                        topicId: currentCard.topic_id,
                        subjectId: currentTopic?.subject_id ?? "",
                      });
                      notifySuccess(
                        added ? "Question bookmarked" : "Bookmark removed"
                      );
                    }}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${isBookmarked ? "fill-current" : ""}`}
                      aria-hidden="true"
                    />
                  </Button>
                </IconTooltip>
              </div>

              <button
                type="button"
                onClick={() => setRevealed((r) => !r)}
                aria-expanded={revealed}
                className="flex min-h-[340px] sm:min-h-[380px] w-full flex-col items-center justify-center px-6 py-10 sm:px-12 text-center transition-colors duration-150 hover:bg-surface-subtle/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
              >
                <div className="w-full max-w-2xl">
                  {revealed ? (
                    <FlashcardBackBody question={currentCard} />
                  ) : (
                    <FlashcardFrontBody question={currentCard} />
                  )}
                </div>

                <span className="mt-8 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
                  {revealed ? (
                    <>
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Tap or press Space to show question
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Tap or press Space to reveal answer
                    </>
                  )}
                </span>
              </button>
            </CardContent>
          </Card>

          {/* Study Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={goPrev}
                disabled={safeIndex === 0}
                className="flex-1 sm:flex-initial min-h-[44px]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="outline"
                onClick={goNext}
                disabled={safeIndex >= visibleCards.length - 1}
                className="flex-1 sm:flex-initial min-h-[44px]"
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="flex items-center gap-2.5">
              <Button
                variant="outline"
                onClick={() => markCard("learning")}
                className={cn(
                  "flex-1 sm:flex-initial min-h-[44px]",
                  cardStatus === "learning" && "border-highlight text-highlight-text bg-highlight-soft"
                )}
              >
                Still Learning
              </Button>
              <Button
                onClick={() => markCard("known")}
                className="flex-1 sm:flex-initial min-h-[44px]"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Know It
              </Button>
            </div>
          </div>

          <p className="hidden sm:block text-center text-xs text-subtle-foreground">
            Keyboard: Space to flip · Left / Right arrows to navigate · 1 Still Learning · 2 Know It
          </p>
        </div>
      )}
    </div>
  );
}
