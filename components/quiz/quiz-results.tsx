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
import { listMissedAnswers, listUserAnswers } from "@/lib/quiz/checker";
import { AnswerRows } from "@/components/quiz/answer-rows";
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

  // Score ring: tone + verdict scale with the result (no harsh red for low scores).
  const scoreTone =
    summary.percentage >= 80
      ? { ring: "text-success", glow: "bg-success/15" }
      : summary.percentage >= 50
        ? { ring: "text-brand", glow: "bg-brand/15" }
        : { ring: "text-highlight", glow: "bg-highlight/15" };
  const verdict =
    summary.percentage >= 100
      ? "Perfect score"
      : summary.percentage >= 80
        ? "Excellent work"
        : summary.percentage >= 50
          ? "Solid effort"
          : "Keep practicing";
  const resultBreakdown = [
    {
      key: "correct",
      label: "Correct",
      value: summary.correctCount,
      icon: CheckCircle2,
      iconClass: "text-success",
      bar: "bg-success",
    },
    {
      key: "incorrect",
      label: "Incorrect",
      value: summary.incorrectCount,
      icon: XCircle,
      iconClass: "text-destructive",
      bar: "bg-destructive",
    },
    {
      key: "unanswered",
      label: "Unanswered",
      value: summary.unansweredCount,
      icon: HelpCircle,
      iconClass: "text-muted-foreground",
      bar: "bg-muted-foreground/45",
    },
  ];
  const RING_RADIUS = 52;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const ringOffset =
    RING_CIRCUMFERENCE * (1 - Math.min(100, effectiveDisplayedPercentage) / 100);

  return (
    <div className={cn("mx-auto w-full max-w-[1040px]", PAGE_STACK_CLASS)}>
      {/* Score Summary Bento */}
      <div ref={resultsTopRef}>
      <Card className="folio-stage-enter">
        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Meta row: mode on the left, time spent on the right */}
          <div className="flex items-center justify-between gap-3">
            <Badge variant="brand">
              {summary.mode === "exam" ? "Exam Mode" : "Practice Mode"}
            </Badge>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground tabular-nums"
              title="Active time spent taking this quiz"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">Time spent: </span>
              {formatElapsedDuration(summary.durationSeconds)}
            </span>
          </div>

          {/* Score hero: progress ring + verdict */}
          <div className="flex items-center gap-5 sm:gap-7">
            <div className="relative grid h-[112px] w-[112px] shrink-0 place-items-center sm:h-[136px] sm:w-[136px]">
              <span
                className={cn(
                  "absolute inset-3 rounded-full blur-2xl",
                  scoreTone.glow
                )}
                aria-hidden="true"
              />
              <svg
                viewBox="0 0 120 120"
                className="absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="9"
                  className="stroke-border"
                />
                <circle
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="9"
                  strokeLinecap="round"
                  stroke="currentColor"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                  className={scoreTone.ring}
                />
              </svg>
              <div className="relative flex flex-col items-center leading-none">
                <span
                  aria-label={`${summary.percentage}%`}
                  className="text-[30px] sm:text-[36px] font-semibold tracking-tight tabular-nums text-foreground"
                >
                  {effectiveDisplayedPercentage}
                  <span className="text-[0.55em] font-medium text-muted-foreground">
                    %
                  </span>
                </span>
                <span className="mt-1.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                  {summary.correctCount} / {summary.totalQuestions}
                </span>
              </div>
            </div>

            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Quiz Results
              </p>
              <h1 className="text-[24px] sm:text-[30px] font-semibold leading-tight tracking-tight text-foreground">
                {verdict}
              </h1>
              <p
                className="line-clamp-2 text-xs text-subtle-foreground"
                title={summary.subjectLabel}
              >
                {summary.subjectLabel}
              </p>
            </div>
          </div>

          {/* Result breakdown: proportion bar + three stat columns */}
          <div className="rounded-[18px] border border-border bg-surface-subtle/40 p-4 sm:p-5">
            <div
              className="flex h-1.5 w-full gap-[3px] overflow-hidden rounded-full bg-border/50"
              aria-hidden="true"
            >
              {resultBreakdown
                .filter((item) => item.value > 0)
                .map((item) => (
                  <span
                    key={item.key}
                    className={cn("h-full rounded-full", item.bar)}
                    style={{
                      width: `${(item.value / Math.max(1, summary.totalQuestions)) * 100}%`,
                    }}
                  />
                ))}
            </div>

            <dl className="mt-4 grid grid-cols-3 divide-x divide-border">
              {resultBreakdown.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    className="min-w-0 px-3 first:pl-0 last:pr-0 sm:px-5"
                  >
                    <dt className="flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-muted-foreground">
                      <Icon
                        className={cn("h-3.5 w-3.5 shrink-0", item.iconClass)}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </dt>
                    <dd className="mt-1.5 flex items-baseline gap-1 tabular-nums">
                      <span
                        className={cn(
                          "text-[26px] sm:text-[30px] font-semibold leading-none tracking-tight",
                          item.value > 0 ? "text-foreground" : "text-subtle-foreground"
                        )}
                      >
                        {item.value}
                      </span>
                      <span className="text-[11px] font-medium text-subtle-foreground">
                        / {summary.totalQuestions}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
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
                    Retake incorrect ({summary.incorrectQuestionIds.length})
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
              Incorrect ({summary.incorrectCount + summary.unansweredCount})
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
          const userAnswer = report.answers[question.id];
          const userRows = listUserAnswers(question, userAnswer);
          const missedRows = result.isCorrect
            ? null
            : listMissedAnswers(question, userAnswer);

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

                <div
                  className={cn(
                    "grid grid-cols-1 gap-2.5",
                    !result.isCorrect && "sm:grid-cols-2"
                  )}
                >
                  <div
                    className={cn(
                      "rounded-[14px] border p-3.5 text-sm",
                      result.isCorrect
                        ? "border-success/30 bg-success-soft/60"
                        : "border-destructive/30 bg-destructive-soft/60"
                    )}
                  >
                    <p className="text-xs font-medium text-muted-foreground">Your answer</p>
                    {userRows ? (
                      <AnswerRows rows={userRows} className="mt-2" />
                    ) : (
                      <p className="mt-1 font-medium text-foreground">{result.userSummary}</p>
                    )}
                  </div>

                  {/* Only needed when the learner got it wrong. */}
                  {!result.isCorrect ? (
                    <div className="rounded-[14px] border border-border bg-surface-subtle p-3.5 text-sm">
                      <p className="text-xs font-medium text-muted-foreground">
                        {missedRows && missedRows.length > 1
                          ? "Correct answers"
                          : "Correct answer"}
                      </p>
                      {missedRows ? (
                        <AnswerRows rows={missedRows} className="mt-2" />
                      ) : (
                        <p className="mt-1 font-medium text-foreground">
                          {result.correctSummary}
                        </p>
                      )}
                    </div>
                  ) : null}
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
