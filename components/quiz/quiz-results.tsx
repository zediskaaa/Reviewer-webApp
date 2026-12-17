"use client";

import * as React from "react";
import {
  Bookmark,
  CheckCircle2,
  Clock,
  HelpCircle,
  RotateCcw,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import type { CompletedQuizReport } from "@/types/quiz";
import { QUESTION_TYPE_LABELS } from "@/types/database";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { useSmartAutoScroll } from "@/hooks/use-smart-scroll";
import { toggleQuestionBookmark } from "@/lib/storage/local-store";
import { Card, CardContent } from "@/components/ui/card";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IconTooltip } from "@/components/ui/tooltip";
import { PAGE_STACK_CLASS } from "@/components/layout/page-header";
import { notifySuccess } from "@/lib/ui/toast";
import { MOTION_DURATIONS, prefersReducedMotion } from "@/lib/ui/motion";
import { cn, formatElapsedDuration } from "@/lib/utils";
import { stripExplanationSource } from "@/lib/study/explanation";

interface QuizResultsProps {
  report: CompletedQuizReport;
  onRetakeAll: () => void;
  onRetakeIncorrect: () => void;
  onNewQuiz: () => void;
}

export function QuizResults({
  report,
  onRetakeAll,
  onRetakeIncorrect,
  onNewQuiz,
}: QuizResultsProps) {
  const { userId, topicById } = useCatalog();
  const study = useLocalStudy();
  const [filter, setFilter] = React.useState<"all" | "incorrect" | "correct">("all");
  const resultsTopRef = React.useRef<HTMLDivElement | null>(null);
  const smartScroll = useSmartAutoScroll(study.quizPreferences.smartAutoScroll);

  React.useEffect(() => {
    smartScroll.scrollToReadingStart(resultsTopRef.current);
  }, [report.summary.id, smartScroll]);

  const bookmarkedIds = React.useMemo(
    () => new Set(study.bookmarkedQuestions.map((b) => b.questionId)),
    [study.bookmarkedQuestions]
  );

  const filteredQuestions = React.useMemo(() => {
    return report.questions.filter((q) => {
      const res = report.results[q.id];
      if (!res) return true;
      if (filter === "incorrect") return !res.isCorrect;
      if (filter === "correct") return res.isCorrect;
      return true;
    });
  }, [report.questions, report.results, filter]);

  const { summary } = report;
  const hasIncorrect = summary.incorrectQuestionIds.length > 0;

  // Smooth client-side score percentage count-up (respects reduced motion)
  const [displayedPercentage, setDisplayedPercentage] = React.useState(
    summary.percentage
  );
  const [prevTargetPercentage, setPrevTargetPercentage] = React.useState(
    summary.percentage
  );

  if (summary.percentage !== prevTargetPercentage) {
    setPrevTargetPercentage(summary.percentage);
    if (summary.percentage <= 0) {
      setDisplayedPercentage(0);
    }
  }

  React.useEffect(() => {
    if (prefersReducedMotion() || summary.percentage <= 0) {
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const duration = MOTION_DURATIONS.scoreCountMs;
    const target = summary.percentage;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Cubic ease-out for natural deceleration into the final score
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayedPercentage(Math.round(target * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [summary.percentage]);

  const effectiveDisplayedPercentage =
    summary.percentage <= 0 ? 0 : displayedPercentage;

  return (
    <div className={cn("mx-auto w-full max-w-[1040px]", PAGE_STACK_CLASS)}>
      {/* Score Summary Bento */}
      <div ref={resultsTopRef}>
      <Card className="folio-stage-enter">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="brand">
                  {summary.mode === "exam" ? "Exam Mode" : "Practice Mode"}
                </Badge>
                <span
                  className="text-xs text-muted-foreground inline-flex items-center gap-1.5 tabular-nums"
                  title="Active time spent taking this quiz"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Time spent: {formatElapsedDuration(summary.durationSeconds)}</span>
                </span>
              </div>
              <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
                Quiz Results
              </h1>
              <p className="text-sm text-muted-foreground">{summary.subjectLabel}</p>
            </div>

            <div className="flex items-baseline gap-2 rounded-[20px] border border-border bg-surface-subtle px-6 py-4">
              <span
                aria-label={`${summary.percentage}%`}
                className="text-[36px] sm:text-[42px] font-semibold leading-none tracking-tight tabular-nums text-foreground"
              >
                {effectiveDisplayedPercentage}%
              </span>
              <span className="text-sm font-medium text-muted-foreground tabular-nums">
                ({summary.correctCount}/{summary.totalQuestions})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-[16px] sm:rounded-[18px] border border-success/25 bg-success-soft p-3 sm:p-4">
              <p className="text-[11px] sm:text-xs font-medium text-success-text truncate">
                <span className="hidden sm:inline">Correct answers</span>
                <span className="sm:hidden">Correct</span>
              </p>
              <p className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold tabular-nums text-foreground">
                {summary.correctCount}
              </p>
            </div>
            <div className="rounded-[16px] sm:rounded-[18px] border border-destructive/25 bg-destructive-soft p-3 sm:p-4">
              <p className="text-[11px] sm:text-xs font-medium text-destructive-text truncate">
                <span className="hidden sm:inline">Incorrect answers</span>
                <span className="sm:hidden">Incorrect</span>
              </p>
              <p className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold tabular-nums text-foreground">
                {summary.incorrectCount}
              </p>
            </div>
            <div className="rounded-[16px] sm:rounded-[18px] border border-border bg-surface-subtle p-3 sm:p-4">
              <p className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                Unanswered
              </p>
              <p className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold tabular-nums text-foreground">
                {summary.unansweredCount}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center pt-1">
            <Button onClick={onRetakeAll} className="h-10 w-full sm:w-auto">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Retake quiz
            </Button>

            {hasIncorrect ? (
              <div className="grid grid-cols-2 gap-2 sm:contents">
                <Button
                  variant="brand"
                  onClick={onRetakeIncorrect}
                  className="h-10 w-full sm:w-auto px-3 sm:px-4 text-xs sm:text-sm"
                >
                  <span className="truncate">
                    Retake missed ({summary.incorrectQuestionIds.length})
                  </span>
                </Button>

                <Button
                  variant="outline"
                  onClick={onNewQuiz}
                  className="h-10 w-full sm:w-auto px-3 sm:px-4 text-xs sm:text-sm"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">New setup</span>
                </Button>
              </div>
            ) : (
              <Button variant="outline" onClick={onNewQuiz} className="h-10 w-full sm:w-auto">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                New quiz setup
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      </div>

      {/* Answer Review Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Answer review
        </h2>
        <Tabs
          value={filter}
          onValueChange={(v) => setFilter(v as "all" | "incorrect" | "correct")}
          className="w-full sm:w-auto"
        >
          <TabsList className="flex w-full flex-nowrap overflow-x-auto folio-no-scrollbar sm:w-auto">
            <TabsTrigger value="all" className="flex-1 sm:flex-none whitespace-nowrap">
              All ({report.questions.length})
            </TabsTrigger>
            <TabsTrigger value="incorrect" className="flex-1 sm:flex-none whitespace-nowrap">
              Missed ({summary.incorrectCount + summary.unansweredCount})
            </TabsTrigger>
            <TabsTrigger value="correct" className="flex-1 sm:flex-none whitespace-nowrap">
              Correct ({summary.correctCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Answer Review Cards */}
      <div key={filter} className={cn("folio-panel-reveal", PAGE_STACK_CLASS)}>
        {filteredQuestions.map((question) => {
          const idx = report.questions.findIndex((q) => q.id === question.id);
          const result = report.results[question.id]!;
          const topic = topicById.get(question.topic_id);
          const isBookmarked = bookmarkedIds.has(question.id);

          return (
            <Card key={question.id}>
              <CardContent className="p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface-subtle text-xs font-semibold tabular-nums">
                      {idx + 1}
                    </span>
                    <Badge
                      variant={
                        !result.isAnswered
                          ? "default"
                          : result.isCorrect
                            ? "success"
                            : "destructive"
                      }
                      className="gap-1"
                    >
                      {!result.isAnswered ? (
                        <>
                          <HelpCircle className="h-3 w-3" aria-hidden="true" />
                          Unanswered
                        </>
                      ) : result.isCorrect ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Correct
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                          Incorrect
                        </>
                      )}
                    </Badge>
                    <Badge variant="outline">
                      {QUESTION_TYPE_LABELS[question.type]}
                    </Badge>
                  </div>

                  <IconTooltip
                    label={isBookmarked ? "Remove bookmark" : "Bookmark question"}
                  >
                    <Button
                      variant={isBookmarked ? "soft" : "ghost"}
                      size="iconSm"
                      aria-label={
                        isBookmarked ? "Remove bookmark" : "Bookmark question"
                      }
                      aria-pressed={isBookmarked}
                      onClick={() => {
                        const added = toggleQuestionBookmark(userId, {
                          questionId: question.id,
                          topicId: question.topic_id,
                          subjectId: topic?.subject_id ?? "",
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

                {question.question_json ? (
                  <div className="text-[15px] sm:text-base">
                    <RichTextViewer doc={question.question_json} />
                  </div>
                ) : (
                  <p className="text-[15px] sm:text-base font-medium leading-relaxed text-foreground">
                    {question.question}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div
                    className={cn(
                      "rounded-[14px] border p-3.5 text-sm",
                      result.isCorrect
                        ? "border-success/30 bg-success-soft/60"
                        : "border-destructive/30 bg-destructive-soft/60"
                    )}
                  >
                    <p className="text-xs font-medium text-muted-foreground">Your answer</p>
                    <p className="mt-1 font-medium text-foreground">{result.userSummary}</p>
                  </div>

                  <div className="rounded-[14px] border border-border bg-surface-subtle p-3.5 text-sm">
                    <p className="text-xs font-medium text-muted-foreground">
                      Correct answer
                    </p>
                    <p className="mt-1 font-medium text-foreground">
                      {result.correctSummary}
                    </p>
                  </div>
                </div>

                {question.explanation_json ? (
                  <div className="rounded-[14px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground leading-relaxed">
                    <p className="mb-1 font-medium text-foreground">Explanation</p>
                    <RichTextViewer doc={question.explanation_json} />
                  </div>
                ) : stripExplanationSource(question.explanation) ? (
                  <div className="rounded-[14px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground leading-relaxed">
                    <span className="font-medium text-foreground">Explanation: </span>
                    {stripExplanationSource(question.explanation)}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
