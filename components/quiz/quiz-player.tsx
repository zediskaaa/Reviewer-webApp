"use client";

import * as React from "react";
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  LogOut,
  RotateCcw,
  Send,
  XCircle,
} from "lucide-react";
import type { ActiveQuizSession, QuizUserAnswer } from "@/types/quiz";
import { QUESTION_TYPE_LABELS } from "@/types/database";
import {
  checkQuestionAnswer,
  classifyAnswerFeedback,
  isQuestionAnswered,
  listMissedAnswers,
} from "@/lib/quiz/checker";
import { AnswerRows } from "@/components/quiz/answer-rows";
import { requeueQuestionForRetry } from "@/lib/quiz/engine";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import {
  useSmartAutoScroll,
  useVirtualKeyboardScroll,
} from "@/hooks/use-smart-scroll";
import {
  getActiveQuizSession,
  recordQuestionAnswers,
  saveActiveQuizSession,
  toggleQuestionBookmark,
} from "@/lib/storage/local-store";
import {
  ACTIVE_IDLE_THRESHOLD_MS,
  advanceActiveElapsedMs,
  resolveInitialElapsedSeconds,
} from "@/lib/quiz/duration";
import { playSound } from "@/lib/audio/sound-engine";
import {
  notifyError,
  notifyInfo,
  notifySuccess,
  notifyWarning,
} from "@/lib/ui/toast";
import {
  MULTIPLE_CHOICE_SETTLE_MS,
  QuestionInput,
} from "@/components/quiz/question-input";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { SoundMuteToggle } from "@/components/ui/sound-mute-toggle";
import { CARD_GRID_GAP_CLASS, PAGE_STACK_CLASS } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { cn, formatDuration, formatElapsedDuration } from "@/lib/utils";
import { stripExplanationSource } from "@/lib/study/explanation";
import { prefersReducedMotion, resolveDirectionalStep } from "@/lib/ui/motion";

interface QuizPlayerProps {
  session: ActiveQuizSession;
  onUpdateSession: (next: ActiveQuizSession) => void;
  onSubmitQuiz: (
    finalSession: ActiveQuizSession,
    options?: { reason?: "manual" | "timeout" }
  ) => void;
  onDiscardQuiz: () => void;
  onRestartQuiz: () => void;
}

export function QuizPlayer({
  session,
  onUpdateSession,
  onSubmitQuiz,
  onDiscardQuiz,
  onRestartQuiz,
}: QuizPlayerProps) {
  const { userId, topicById, subjectById } = useCatalog();
  const study = useLocalStudy();

  const [submitConfirmOpen, setSubmitConfirmOpen] = React.useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = React.useState(false);
  const [restartConfirmOpen, setRestartConfirmOpen] = React.useState(false);
  const [navigatorOpen, setNavigatorOpen] = React.useState(false);
  const [practiceMistakesOnly, setPracticeMistakesOnly] = React.useState(false);
  const [navDirection, setNavDirection] = React.useState<
    "forward" | "backward" | "neutral"
  >("neutral");

  const smartAutoScrollEnabled = study.quizPreferences.smartAutoScroll;
  const smartScroll = useSmartAutoScroll(smartAutoScrollEnabled);

  const topBarRef = React.useRef<HTMLDivElement | null>(null);
  const questionCardRef = React.useRef<HTMLDivElement | null>(null);
  const feedbackRef = React.useRef<HTMLDivElement | null>(null);
  const footerRef = React.useRef<HTMLDivElement | null>(null);
  const justCheckedQuestionIdRef = React.useRef<string | null>(null);
  const pendingQuestionScrollRef = React.useRef(true);
  const prevStartedAtRef = React.useRef(session.startedAt);

  useVirtualKeyboardScroll(questionCardRef, smartAutoScrollEnabled);

  // Warn before accidental page reload/close during an active quiz attempt
  useBeforeUnloadWarning(true);

  const sessionRef = React.useRef(session);
  React.useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const sessionAttemptKey = `${session.id}:${session.startedAt}`;
  const activeElapsedMsRef = React.useRef<number>(0);
  const lastTickAtRef = React.useRef<number>(0);
  const lastActivityAtRef = React.useRef<number>(0);
  const sessionTerminatedRef = React.useRef<boolean>(false);

  const captureActiveElapsed = React.useCallback((forceVisible?: boolean) => {
    const now = Date.now();
    if (lastTickAtRef.current === 0) {
      lastTickAtRef.current = now;
      lastActivityAtRef.current = now;
      return Math.max(0, Math.round(activeElapsedMsRef.current / 1000));
    }
    const isVisible =
      forceVisible ??
      (typeof document === "undefined" || document.visibilityState === "visible");
    const next = advanceActiveElapsedMs({
      elapsedMs: activeElapsedMsRef.current,
      lastTickAt: lastTickAtRef.current,
      lastActivityAt: lastActivityAtRef.current,
      now,
      isVisible,
    });
    activeElapsedMsRef.current = next.elapsedMs;
    lastTickAtRef.current = next.lastTickAt;
    return Math.max(0, Math.round(activeElapsedMsRef.current / 1000));
  }, []);

  const persistElapsedCheckpoint = React.useCallback(
    (forceVisible?: boolean) => {
      if (sessionTerminatedRef.current) return;
      const elapsedSeconds = captureActiveElapsed(forceVisible);
      const current = sessionRef.current;
      const stored = getActiveQuizSession(userId);
      if (
        !stored ||
        stored.id !== current.id ||
        stored.startedAt !== current.startedAt
      ) {
        return;
      }
      if (stored.elapsedSeconds === elapsedSeconds) return;
      saveActiveQuizSession(userId, { ...current, elapsedSeconds });
    },
    [captureActiveElapsed, userId]
  );

  // Track active foreground study time (pauses when tab is hidden, device sleeps,
  // app is closed, or user is idle beyond ACTIVE_IDLE_THRESHOLD_MS)
  React.useEffect(() => {
    const now = Date.now();
    sessionTerminatedRef.current = false;
    activeElapsedMsRef.current =
      resolveInitialElapsedSeconds(sessionRef.current) * 1000;
    lastTickAtRef.current = now;
    lastActivityAtRef.current = now;

    const markUserActivity = () => {
      const activityNow = Date.now();
      if (
        lastActivityAtRef.current > 0 &&
        activityNow - lastActivityAtRef.current > ACTIVE_IDLE_THRESHOLD_MS
      ) {
        lastTickAtRef.current = activityNow;
      }
      lastActivityAtRef.current = activityNow;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        persistElapsedCheckpoint(true);
      } else {
        const resumeNow = Date.now();
        lastTickAtRef.current = resumeNow;
        lastActivityAtRef.current = resumeNow;
      }
    };

    const handlePageHide = () => {
      persistElapsedCheckpoint(true);
    };

    const interval = window.setInterval(() => {
      captureActiveElapsed();
    }, 1000);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pointerdown", markUserActivity, { passive: true });
    window.addEventListener("pointermove", markUserActivity, { passive: true });
    window.addEventListener("keydown", markUserActivity, { passive: true });
    window.addEventListener("touchstart", markUserActivity, { passive: true });
    window.addEventListener("scroll", markUserActivity, { passive: true });
    window.addEventListener("focus", markUserActivity, { passive: true });

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pointerdown", markUserActivity);
      window.removeEventListener("pointermove", markUserActivity);
      window.removeEventListener("keydown", markUserActivity);
      window.removeEventListener("touchstart", markUserActivity);
      window.removeEventListener("scroll", markUserActivity);
      window.removeEventListener("focus", markUserActivity);
      persistElapsedCheckpoint();
    };
  }, [sessionAttemptKey, captureActiveElapsed, persistElapsedCheckpoint]);

  // Track final-minute warning per session attempt so it plays once (never on session restore or every tick)
  const warnedSessionIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (session.remainingSeconds !== null && session.remainingSeconds <= 60) {
      warnedSessionIdRef.current = String(session.startedAt);
    } else if (warnedSessionIdRef.current !== String(session.startedAt)) {
      warnedSessionIdRef.current = null;
    }
    // Only evaluate on new/restarted session start timestamp
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.startedAt]);

  const hasTimer = session.remainingSeconds !== null;

  // Countdown timer when configured
  React.useEffect(() => {
    if (!hasTimer) return;

    const interval = window.setInterval(() => {
      const current = sessionRef.current;
      if (current.remainingSeconds === null) return;
      const nextSeconds = current.remainingSeconds - 1;
      const attemptKey = String(current.startedAt);

      if (
        current.remainingSeconds > 60 &&
        nextSeconds <= 60 &&
        nextSeconds > 0 &&
        warnedSessionIdRef.current !== attemptKey
      ) {
        warnedSessionIdRef.current = attemptKey;
        playSound("timerWarning", {
          dedupeKey: `quiz-timer-60:${attemptKey}`,
          dedupeWindowMs: 60_000,
        });
        notifyWarning("1 minute remaining", {
          description: "Review your remaining answers before time expires.",
        });
      }

      if (nextSeconds <= 0) {
        window.clearInterval(interval);
        const elapsedSeconds =
          current.config.timeLimitMinutes !== null
            ? Math.max(1, Math.round(current.config.timeLimitMinutes * 60))
            : captureActiveElapsed();
        sessionTerminatedRef.current = true;
        const expired = {
          ...current,
          remainingSeconds: 0,
          elapsedSeconds,
        };
        playSound("timeExpired", {
          dedupeKey: `quiz-timer-expired:${attemptKey}`,
          dedupeWindowMs: 60_000,
        });
        notifyInfo("Time is up", {
          description: "Your quiz has been submitted automatically.",
        });
        onSubmitQuiz(expired, { reason: "timeout" });
      } else {
        onUpdateSession({
          ...current,
          remainingSeconds: nextSeconds,
          elapsedSeconds: captureActiveElapsed(),
        });
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [hasTimer, onSubmitQuiz, onUpdateSession, captureActiveElapsed]);

  const currentQuestion = session.questions[session.currentIndex]!;
  const currentAnswer = session.answers[currentQuestion.id];
  const isPracticeMode = session.config.mode === "practice";
  const isCheckedInPractice =
    isPracticeMode && session.checkedIds.includes(currentQuestion.id);

  const practiceFeedback = React.useMemo(() => {
    if (!isCheckedInPractice) return null;
    return checkQuestionAnswer(currentQuestion, currentAnswer);
  }, [isCheckedInPractice, currentQuestion, currentAnswer]);

  const practiceFeedbackTone = React.useMemo(() => {
    if (!practiceFeedback) return null;
    return classifyAnswerFeedback(
      currentQuestion,
      currentAnswer,
      practiceFeedback
    );
  }, [practiceFeedback, currentQuestion, currentAnswer]);

  const answeredCount = React.useMemo(
    () =>
      session.questions.filter((q) =>
        isQuestionAnswered(q, session.answers[q.id])
      ).length,
    [session.questions, session.answers]
  );

  const practiceMistakeIndices = React.useMemo(() => {
    if (!isPracticeMode) return [];
    const indices: number[] = [];
    session.questions.forEach((q, idx) => {
      if (session.checkedIds.includes(q.id)) {
        const res = checkQuestionAnswer(q, session.answers[q.id]);
        if (!res.isCorrect) indices.push(idx);
      }
    });
    return indices;
  }, [isPracticeMode, session.questions, session.checkedIds, session.answers]);

  const topic = topicById.get(currentQuestion.topic_id);
  const subject = topic ? subjectById.get(topic.subject_id) : undefined;
  const isBookmarked = study.bookmarkedQuestions.some(
    (b) => b.questionId === currentQuestion.id
  );

  // After tapping a choice, glide down so the footer (Check answer / Next) is
  // fully visible — long questions otherwise leave it below the fold.
  const pendingAnswerScrollRef = React.useRef(false);

  const handleAnswerChange = (answer: QuizUserAnswer) => {
    if (isCheckedInPractice) return;
    if (
      currentQuestion.type === "multiple_choice" ||
      currentQuestion.type === "true_or_false"
    ) {
      pendingAnswerScrollRef.current = true;
    }
    onUpdateSession({
      ...session,
      elapsedSeconds: captureActiveElapsed(),
      answers: {
        ...session.answers,
        [currentQuestion.id]: answer,
      },
    });
  };

  const handleCheckPracticeAnswer = () => {
    // Strictly Practice Mode only — Exam Mode never gives premature answer feedback
    if (!isPracticeMode) return;
    if (!isQuestionAnswered(currentQuestion, currentAnswer)) {
      notifyError("Answer required", "Enter or select an answer before checking.");
      return;
    }
    if (!session.checkedIds.includes(currentQuestion.id)) {
      const result = checkQuestionAnswer(currentQuestion, currentAnswer);
      const tone = classifyAnswerFeedback(currentQuestion, currentAnswer, result);
      const soundEvent =
        tone === "correct"
          ? "correct"
          : tone === "partial"
            ? "partialCorrect"
            : "incorrect";

      playSound(soundEvent, {
        dedupeKey: `quiz-check:${session.startedAt}:${currentQuestion.id}`,
        dedupeWindowMs: 5000,
      });

      const recordedIds = session.recordedHistoryIds ?? [];
      const nextRecordedIds = recordedIds.includes(currentQuestion.id)
        ? recordedIds
        : [...recordedIds, currentQuestion.id];

      if (!recordedIds.includes(currentQuestion.id)) {
        recordQuestionAnswers(userId, [
          {
            questionId: currentQuestion.id,
            topicId: currentQuestion.topic_id,
            subjectId: topic?.subject_id ?? "",
            isCorrect: result.isCorrect,
          },
        ]);
      }

      // Close the on-screen keyboard first: the typed input is about to be
      // disabled, and the feedback + Next need the full viewport height.
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        questionCardRef.current?.contains(active) &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA")
      ) {
        active.blur();
      }

      justCheckedQuestionIdRef.current = currentQuestion.id;
      onUpdateSession({
        ...session,
        elapsedSeconds: captureActiveElapsed(),
        checkedIds: [...session.checkedIds, currentQuestion.id],
        recordedHistoryIds: nextRecordedIds,
      });
    }
  };

  // Retake incorrect (repeat-until-correct): a wrong answer goes back to the end of
  // the session as soon as the learner moves on.
  const needsRetry =
    isPracticeMode &&
    session.repeatUntilCorrect === true &&
    practiceFeedback !== null &&
    !practiceFeedback.isCorrect;
  const isLastQuestion = session.currentIndex >= session.questions.length - 1;

  const goToIndex = (idx: number) => {
    let base = session;
    let target = idx;
    if (needsRetry) {
      base = requeueQuestionForRetry(session, currentQuestion.id);
      // Questions after the current one shifted up by one slot.
      if (target > session.currentIndex) target -= 1;
    }
    const clamped = Math.max(0, Math.min(base.questions.length - 1, target));
    const retryingInPlace = needsRetry && clamped === session.currentIndex;
    if (clamped !== session.currentIndex || retryingInPlace) {
      playSound("navTap");
      pendingQuestionScrollRef.current = true;
    }
    setNavDirection(
      retryingInPlace
        ? "forward"
        : resolveDirectionalStep(session.currentIndex, clamped)
    );
    onUpdateSession({
      ...base,
      elapsedSeconds: captureActiveElapsed(),
      currentIndex: clamped,
    });
    setNavigatorOpen(false);
  };

  // Question card height tracking (see the height animation below).
  const cardHeightRef = React.useRef<number | null>(null);
  const cardHeightAnimRef = React.useRef<Animation | null>(null);

  // Smart Auto-scroll: position newly opened / navigated / restarted question cleanly at reading start
  // Waits until mobile question navigator sheet closes before scrolling the main container.
  React.useEffect(() => {
    if (prevStartedAtRef.current !== session.startedAt) {
      prevStartedAtRef.current = session.startedAt;
      pendingQuestionScrollRef.current = true;
    }
    if (navigatorOpen || !pendingQuestionScrollRef.current) return;
    pendingQuestionScrollRef.current = false;
    smartScroll.scrollToReadingStart(
      questionCardRef.current,
      topBarRef.current,
      // Resolve the destination once: the card is resizing/sliding during the
      // transition, and re-measuring every frame made the scroll stutter.
      {
        topPadding: 12,
        bottomPadding: 24,
        trackLiveBounds: false,
        // Scroll all the way so the card's bottom edge and footer are visible.
        fittingCardAnchor: "bottom",
        // Use the new question's final height, not the mid-animation height.
        resolveCardHeight: () => cardHeightRef.current,
      }
    );
  }, [session.startedAt, session.currentIndex, navigatorOpen, smartScroll]);

  // Smooth question-to-question height change: the card glides from the previous
  // question's height to the new one instead of snapping (which also jerked
  // everything below it and the page scroll position).

  React.useEffect(() => {
    const card = questionCardRef.current;
    if (!card || typeof ResizeObserver === "undefined") return;
    cardHeightRef.current = card.getBoundingClientRect().height;
    const observer = new ResizeObserver(() => {
      // While our own height animation runs, keep the pre-navigation height.
      if (cardHeightAnimRef.current) return;
      cardHeightRef.current = card.getBoundingClientRect().height;
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  React.useLayoutEffect(() => {
    const card = questionCardRef.current;
    if (!card) return;
    const running = cardHeightAnimRef.current;
    // Mid-animation, start from the height currently on screen.
    const from = running
      ? card.getBoundingClientRect().height
      : cardHeightRef.current;
    running?.cancel();
    cardHeightAnimRef.current = null;
    const to = card.getBoundingClientRect().height;
    cardHeightRef.current = to;
    // Only animate shrinking. A growing card is the last thing on the page, so
    // snapping to its full height is invisible — and it lets the page become tall
    // enough immediately for the scroll to reach the card's bottom edge.
    if (from === null || from - to < 2 || prefersReducedMotion()) {
      return;
    }
    const anim = card.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)" }
    );
    cardHeightAnimRef.current = anim;
    const settle = () => {
      if (cardHeightAnimRef.current !== anim) return;
      cardHeightAnimRef.current = null;
      cardHeightRef.current = card.getBoundingClientRect().height;
    };
    anim.addEventListener("finish", settle);
    anim.addEventListener("cancel", settle);
  }, [currentQuestion.id]);

  React.useEffect(() => {
    if (!pendingAnswerScrollRef.current) return;
    pendingAnswerScrollRef.current = false;
    // Include the card's own bottom padding/edge, not just the footer buttons.
    smartScroll.bringIntoView(footerRef.current, {
      topPadding: 14,
      bottomPadding: 48,
      trackLiveBounds: false,
    });
  }, [currentAnswer, smartScroll]);

  // Smart Auto-scroll: Practice Mode Check Answer -> smoothly bring feedback & Next into view
  React.useEffect(() => {
    if (
      !isPracticeMode ||
      !isCheckedInPractice ||
      justCheckedQuestionIdRef.current !== currentQuestion.id
    ) {
      return;
    }
    justCheckedQuestionIdRef.current = null;
    // Multiple choice re-arranges itself after checking; scroll only once it has
    // settled so the page never chases the moving feedback panel.
    if (currentQuestion.type === "multiple_choice") {
      const timer = window.setTimeout(() => {
        smartScroll.bringPairIntoView(feedbackRef.current, footerRef.current, {
          topPadding: 14,
          bottomPadding: 22,
          trackLiveBounds: false,
        });
      }, MULTIPLE_CHOICE_SETTLE_MS);
      return () => window.clearTimeout(timer);
    }
    if (
      currentQuestion.type === "matching" &&
      practiceFeedback?.isCorrect &&
      !feedbackRef.current
    ) {
      smartScroll.bringIntoView(footerRef.current, {
        topPadding: 14,
        bottomPadding: 22,
        trackLiveBounds: true,
      });
    } else {
      smartScroll.bringPairIntoView(feedbackRef.current, footerRef.current, {
        topPadding: 14,
        bottomPadding: 22,
        trackLiveBounds: true,
      });
    }
  }, [
    isPracticeMode,
    isCheckedInPractice,
    currentQuestion.id,
    currentQuestion.type,
    practiceFeedback,
    smartScroll,
  ]);

  const handleToggleBookmark = () => {
    const added = toggleQuestionBookmark(userId, {
      questionId: currentQuestion.id,
      topicId: currentQuestion.topic_id,
      subjectId: topic?.subject_id ?? "",
    });
    playSound(added ? "bookmark" : "navTap");
    notifySuccess(added ? "Question bookmarked" : "Bookmark removed");
  };

  const progressPct = Math.round(
    ((session.currentIndex + 1) / session.questions.length) * 100
  );
  const unansweredCount = session.questions.length - answeredCount;
  const quizTypeLabel = isPracticeMode ? "quiz" : "exam";

  const renderNavigatorGrid = () => (
    <div className="space-y-4">
      {isPracticeMode && practiceMistakeIndices.length > 0 ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {practiceMistakeIndices.length} incorrect so far
          </span>
          <button
            type="button"
            onClick={() => setPracticeMistakesOnly((v) => !v)}
            className="text-xs font-medium text-brand-text hover:underline cursor-pointer"
          >
            {practiceMistakesOnly ? "Show all" : "Filter mistakes"}
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-5 gap-2">
        {session.questions.map((q, idx) => {
          if (practiceMistakesOnly && !practiceMistakeIndices.includes(idx)) {
            return null;
          }
          const answered = isQuestionAnswered(q, session.answers[q.id]);
          const checked = isPracticeMode && session.checkedIds.includes(q.id);
          const checkRes = checked
            ? checkQuestionAnswer(q, session.answers[q.id])
            : null;
          const isCurrent = idx === session.currentIndex;

          return (
            <button
              key={q.id}
              type="button"
              onClick={() => goToIndex(idx)}
              aria-label={`Question ${idx + 1}, ${
                checkRes
                  ? checkRes.isCorrect
                    ? "correct"
                    : "incorrect"
                  : answered
                    ? checked || !isPracticeMode
                      ? "answered"
                      : "answered, not checked"
                    : "unanswered"
              }`}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex h-10 items-center justify-center rounded-[12px] border text-sm font-medium tabular-nums transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.95] cursor-pointer",
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground"
                  : checkRes?.isCorrect
                    ? "border-success/40 bg-success-soft text-success-text"
                    : checkRes && !checkRes.isCorrect
                      ? "border-destructive/40 bg-destructive-soft text-destructive-text"
                      : answered
                        ? "border-brand/40 bg-brand-soft text-brand-text"
                        : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
              )}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {/* Legend matches the mode: Practice colors checked items by result. */}
      <div className="flex flex-wrap gap-x-3 gap-y-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
        {(isPracticeMode
          ? [
              { label: "Current", swatch: "bg-primary" },
              { label: "Correct", swatch: "bg-success" },
              { label: "Incorrect", swatch: "bg-destructive" },
              { label: "Not checked", swatch: "bg-brand" },
              {
                label: "Unanswered",
                swatch: "border border-border-strong bg-card",
              },
            ]
          : [
              { label: "Current", swatch: "bg-primary" },
              { label: "Answered", swatch: "bg-brand" },
              {
                label: "Unanswered",
                swatch: "border border-border-strong bg-card",
              },
            ]
        ).map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span
              className={cn("h-2.5 w-2.5 rounded-full", item.swatch)}
              aria-hidden="true"
            />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );

  const explanationContent = currentQuestion.explanation_json ? (
    <div className="text-sm text-muted-foreground">
      <RichTextViewer doc={currentQuestion.explanation_json} />
    </div>
  ) : stripExplanationSource(currentQuestion.explanation) ? (
    <p className="text-sm text-muted-foreground leading-relaxed">
      {stripExplanationSource(currentQuestion.explanation)}
    </p>
  ) : null;

  const missedAnswers =
    practiceFeedback && !practiceFeedback.isCorrect
      ? listMissedAnswers(currentQuestion, currentAnswer)
      : null;
  const correctMatchingAnswer =
    currentQuestion.type === "matching" && practiceFeedback?.isCorrect;

  // Practice Mode Immediate Feedback Panel
  const feedbackPanel = correctMatchingAnswer ? (
    explanationContent ? (
      <div
        ref={feedbackRef}
        className="folio-panel-reveal rounded-[18px] border border-border bg-surface-subtle/60 p-4 sm:p-5"
      >
        {explanationContent}
      </div>
    ) : null
  ) : practiceFeedback ? (
    <div
      ref={feedbackRef}
      role="status"
      aria-live="polite"
      className={cn(
        "rounded-[18px] border p-4 sm:p-5 space-y-2.5",
        practiceFeedbackTone === "correct"
          ? "folio-feedback-success folio-panel-reveal border-success/35 bg-success-soft"
          : practiceFeedbackTone === "partial"
            ? "folio-panel-reveal border-highlight/40 bg-highlight-soft"
            : "folio-feedback-shake border-destructive/35 bg-destructive-soft"
      )}
    >
      <div className="flex items-center gap-2 font-semibold text-sm">
        {practiceFeedbackTone === "correct" ? (
          <>
            <CheckCircle2
              className="folio-icon-pop h-4 w-4 text-success-text"
              aria-hidden="true"
            />
            <span className="text-success-text">Correct</span>
          </>
        ) : practiceFeedbackTone === "partial" ? (
          <>
            <AlertCircle
              className="folio-icon-pop h-4 w-4 text-highlight-text"
              aria-hidden="true"
            />
            <span className="text-highlight-text">
              Partially correct
            </span>
          </>
        ) : (
          <>
            <XCircle
              className="folio-icon-pop h-4 w-4 text-destructive-text"
              aria-hidden="true"
            />
            <span className="text-destructive-text">Incorrect</span>
          </>
        )}
      </div>

      {missedAnswers ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">
            {missedAnswers.length === 1 ? "Correct answer" : "Correct answers"}
          </p>
          <AnswerRows rows={missedAnswers} />
        </div>
      ) : !practiceFeedback.isCorrect &&
        currentQuestion.type !== "multiple_choice" ? (
        <p className="text-sm text-foreground">
          <span className="font-medium text-muted-foreground">
            Correct answer:{" "}
          </span>
          <span className="font-medium">
            {practiceFeedback.correctSummary}
          </span>
        </p>
      ) : null}

      {explanationContent}
    </div>
  ) : null;
  // Checked multiple-choice answers settle the wrong pick + correct answer at the
  // top and other options collapse. The choices already say which is correct, so
  // the panel beneath them is a neutral explanation card (omitted when empty).
  const promoteFeedbackUnderChoice =
    currentQuestion.type === "multiple_choice" && practiceFeedback !== null;
  const multipleChoiceExplanationPanel =
    promoteFeedbackUnderChoice && explanationContent ? (
      <div
        ref={feedbackRef}
        className="folio-panel-reveal rounded-[18px] border border-border bg-surface-subtle/60 p-4 sm:p-5 space-y-2"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <BookOpen className="h-4 w-4 text-brand-text" aria-hidden="true" />
          <span>Explanation</span>
        </div>
        <div className="text-sm leading-relaxed [&_*]:text-foreground/85">
          {explanationContent}
        </div>
      </div>
    ) : null;

  return (
    <div className={cn("mx-auto w-full max-w-[1120px]", PAGE_STACK_CLASS)}>
      {/* Top Progress & Controls Bar */}
      <div ref={topBarRef}>
      <Card className="rounded-[20px]">
        <CardContent className="p-5 md:px-5 md:pt-[18px] md:pb-5">
          {/* Mobile Quiz Header (< md) */}
          <div className="md:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-3 py-[5px] text-xs font-semibold leading-none",
                  isPracticeMode
                    ? "bg-brand-soft text-brand-text"
                    : "bg-primary text-primary-foreground"
                )}
              >
                {isPracticeMode ? "Practice Mode" : "Exam Mode"}
              </span>

              {session.remainingSeconds !== null ? (
                <span
                  role="timer"
                  aria-live="off"
                  aria-label={`${formatElapsedDuration(session.remainingSeconds)} remaining`}
                  title="Time remaining"
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-[5px] text-[13.5px] font-semibold leading-none tabular-nums",
                    session.remainingSeconds <= 60
                      ? "bg-destructive-soft text-destructive-text"
                      : "bg-highlight-soft text-highlight-text"
                  )}
                >
                  <Clock className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>{formatDuration(session.remainingSeconds)}</span>
                </span>
              ) : null}
              </div>

              <button
                type="button"
                onClick={() => setDiscardConfirmOpen(true)}
                className="relative inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-destructive/30 bg-destructive-soft/65 px-3.5 text-[13.5px] font-semibold text-destructive-text transition-[background-color,border-color,transform] duration-150 after:absolute after:-inset-1 after:content-[''] hover:border-destructive/45 hover:bg-destructive-soft active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Exit</span>
              </button>
            </div>

            <h1 className="mt-4 mb-3.5 text-[21.5px] font-semibold leading-tight tracking-[-0.02em] text-foreground tabular-nums">
              Question {session.currentIndex + 1}{" "}
              <span className="font-normal text-muted-foreground">
                of {session.questions.length}
              </span>
            </h1>

            <div
              role="progressbar"
              aria-label="Quiz progress"
              aria-valuemin={0}
              aria-valuemax={session.questions.length}
              aria-valuenow={session.currentIndex + 1}
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="mt-[18px] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNavigatorOpen(true)}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[12px] border border-border bg-surface-subtle px-3.5 text-[14.5px] font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
              >
                <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Questions</span>
              </button>

              <SoundMuteToggle className="h-11 w-11 shrink-0 rounded-[12px] border border-border bg-surface-subtle hover:bg-muted" />

              <IconTooltip label={`Restart ${quizTypeLabel}`}>
                <button
                  type="button"
                  aria-label={`Restart ${quizTypeLabel}`}
                  onClick={() => setRestartConfirmOpen(true)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-border bg-surface-subtle text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                >
                  <RotateCcw className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              </IconTooltip>
            </div>

          </div>

          {/* Desktop & Tablet Quiz Bar (>= md) */}
          <div className="hidden md:block">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-3 py-[5px] text-xs font-semibold leading-none",
                    isPracticeMode
                      ? "bg-brand-soft text-brand-text"
                      : "bg-primary text-primary-foreground"
                  )}
                >
                  {isPracticeMode ? "Practice Mode" : "Exam Mode"}
                </span>

                <span className="text-[17px] font-semibold tracking-[-0.01em] text-foreground tabular-nums">
                  Question {session.currentIndex + 1} of {session.questions.length}
                </span>

                <span className="text-[13.5px] text-muted-foreground tabular-nums">
                  <strong className="font-semibold text-foreground">
                    {answeredCount}
                  </strong>{" "}
                  / {session.questions.length} answered
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {session.remainingSeconds !== null ? (
                  <span
                    role="timer"
                    aria-live="off"
                    aria-label={`${formatElapsedDuration(session.remainingSeconds)} remaining`}
                    title="Time remaining"
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-[12px] px-3.5 text-sm font-semibold tabular-nums",
                      session.remainingSeconds <= 60
                        ? "bg-destructive-soft text-destructive-text"
                        : "bg-highlight-soft text-highlight-text"
                    )}
                  >
                    <Clock className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>{formatDuration(session.remainingSeconds)}</span>
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() => setNavigatorOpen(true)}
                  className="lg:hidden inline-flex h-10 items-center gap-2 rounded-[12px] border border-border bg-surface-subtle px-3.5 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                >
                  <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Questions</span>
                </button>

                <SoundMuteToggle className="h-10 w-10 rounded-[12px] border border-border bg-surface-subtle hover:bg-muted" />

                <IconTooltip label={`Restart ${quizTypeLabel}`}>
                  <button
                    type="button"
                    aria-label={`Restart ${quizTypeLabel}`}
                    onClick={() => setRestartConfirmOpen(true)}
                    className="grid h-10 w-10 place-items-center rounded-[12px] border border-border bg-surface-subtle text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                  >
                    <RotateCcw className="h-[18px] w-[18px]" aria-hidden="true" />
                  </button>
                </IconTooltip>

                <span
                  className="mx-2 h-6 w-px bg-border"
                  aria-hidden="true"
                />

                <button
                  type="button"
                  onClick={() => setDiscardConfirmOpen(true)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-destructive/30 bg-destructive-soft/65 px-4 text-sm font-semibold text-destructive-text transition-[background-color,border-color,transform] duration-150 hover:border-destructive/45 hover:bg-destructive-soft active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Exit</span>
                </button>

              </div>
            </div>

            <div
              role="progressbar"
              aria-label="Quiz progress"
              aria-valuemin={0}
              aria-valuemax={session.questions.length}
              aria-valuenow={session.currentIndex + 1}
              className="mt-[18px] h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      </div>

      <div className={cn("grid grid-cols-1 lg:grid-cols-12 items-start", CARD_GRID_GAP_CLASS)}>
        {/* Active Question Card */}
        <Card ref={questionCardRef} className="lg:col-span-8 overflow-hidden">
          <CardContent className="space-y-6 p-5 sm:p-8">
            <div
              key={currentQuestion.id}
              className={cn(
                "space-y-6",
                navDirection === "forward" && "folio-slide-in-right",
                navDirection === "backward" && "folio-slide-in-left"
              )}
            >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="brand">
                  {QUESTION_TYPE_LABELS[currentQuestion.type]}
                </Badge>
                {subject ? <Badge variant="outline">{subject.name}</Badge> : null}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <IconTooltip
                  label={isBookmarked ? "Remove bookmark" : "Bookmark question"}
                >
                  <Button
                    variant={isBookmarked ? "soft" : "ghost"}
                    size="iconSm"
                    onClick={handleToggleBookmark}
                    aria-label={
                      isBookmarked
                        ? "Remove question bookmark"
                        : "Bookmark question"
                    }
                    aria-pressed={isBookmarked}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${isBookmarked ? "fill-current" : ""}`}
                      aria-hidden="true"
                    />
                  </Button>
                </IconTooltip>
              </div>
            </div>

            {currentQuestion.question_json ? (
              <div className="text-base sm:text-lg">
                <RichTextViewer doc={currentQuestion.question_json} />
              </div>
            ) : (
              <h2 className="text-lg sm:text-[21px] font-medium leading-relaxed text-foreground break-words">
                {currentQuestion.question}
              </h2>
            )}

            <QuestionInput
              question={currentQuestion}
              value={currentAnswer}
              onChange={handleAnswerChange}
              disabled={isCheckedInPractice}
              feedback={practiceFeedback}
              smartAutoScroll={smartAutoScrollEnabled}
              settleChoices={promoteFeedbackUnderChoice}
              promotedFeedback={multipleChoiceExplanationPanel}
            />

            {needsRetry ? (
              <p className="folio-panel-reveal flex items-center gap-2 text-xs text-muted-foreground">
                <RotateCcw
                  className="h-3.5 w-3.5 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                {isLastQuestion
                  ? "Try this one again until you get it right."
                  : "This question will come back at the end so you can try again."}
              </p>
            ) : null}

            {promoteFeedbackUnderChoice ? (
              // The visual result lives on the choices; announce it for screen readers.
              <p role="status" aria-live="polite" className="sr-only">
                {practiceFeedback?.isCorrect
                  ? "Correct."
                  : `Incorrect. Correct answer: ${practiceFeedback?.correctSummary ?? ""}`}
              </p>
            ) : (
              <>
                {correctMatchingAnswer ? (
                  <p role="status" aria-live="polite" className="sr-only">
                    Correct.
                  </p>
                ) : null}
                {feedbackPanel}
              </>
            )}
            </div>

            {/* Navigation Footer */}
            {(() => {
              // Only offer "Check answer" once there is actually an answer to check.
              const showCheckAnswer =
                isPracticeMode &&
                !isCheckedInPractice &&
                isQuestionAnswered(currentQuestion, currentAnswer);
              return (
                <div
                  ref={footerRef}
                  className="flex items-center justify-between gap-2 border-t border-border pt-4 sm:gap-3 sm:pt-5"
                >
                  {/* Hidden on the first question, where there is nothing to go back to. */}
                  {session.currentIndex > 0 ? (
                    <Button
                      variant="outline"
                      onClick={() => goToIndex(session.currentIndex - 1)}
                      aria-label="Previous question"
                      // Always a fixed icon-only circle on mobile; labelled from sm up.
                      className="min-h-[44px] w-11 shrink-0 px-0 sm:w-auto sm:px-5"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only sm:not-sr-only">Previous</span>
                    </Button>
                  ) : null}

                  <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none sm:gap-2.5">
                    {showCheckAnswer ? (
                      <Button
                        variant="brand"
                        onClick={handleCheckPracticeAnswer}
                        className="folio-panel-reveal min-h-[44px] min-w-0 flex-1 px-3 text-xs sm:w-auto sm:flex-none sm:px-5 sm:text-sm"
                      >
                        <span className="truncate">Check answer</span>
                      </Button>
                    ) : null}

                    {!isLastQuestion || needsRetry ? (
                      <Button
                        onClick={() => goToIndex(session.currentIndex + 1)}
                        className={cn(
                          "min-h-[44px] px-3.5 sm:w-auto sm:px-5 sm:text-sm",
                          showCheckAnswer
                            ? "shrink-0 text-xs"
                            : "min-w-0 flex-1 text-sm sm:flex-none"
                        )}
                      >
                        {needsRetry && isLastQuestion ? "Try again" : "Next"}
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    ) : (
                      <Button
                        onClick={() => setSubmitConfirmOpen(true)}
                        className={cn(
                          "min-h-[44px] px-3.5 sm:w-auto sm:px-5 sm:text-sm",
                          showCheckAnswer
                            ? "shrink-0 text-xs"
                            : "min-w-0 flex-1 text-sm sm:flex-none"
                        )}
                      >
                        <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {isPracticeMode ? "Submit quiz" : "Submit exam"}
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>

        {/* Desktop Question Navigator */}
        <aside className="hidden lg:block lg:col-span-4 sticky top-24">
          <Card>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  Question navigator
                </h3>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {answeredCount}/{session.questions.length}
                </span>
              </div>
              {renderNavigatorGrid()}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* Mobile & Tablet Numbered Question Grid Sheet */}
      <AdaptiveSheet
        open={navigatorOpen}
        onOpenChange={setNavigatorOpen}
        title="Question navigator"
        description={`${answeredCount} of ${session.questions.length} answered`}
        size="sm"
      >
        {renderNavigatorGrid()}
      </AdaptiveSheet>

      {/* Manual Submit Confirmation Dialog */}
      <ConfirmDialog
        open={submitConfirmOpen}
        onOpenChange={setSubmitConfirmOpen}
        tone={unansweredCount > 0 ? "warning" : "default"}
        icon={unansweredCount > 0 ? AlertCircle : Send}
        title={isPracticeMode ? "Submit practice quiz?" : "Submit exam?"}
        description={
          unansweredCount > 0 ? (
            <>
              You still have{" "}
              <strong className="font-medium text-foreground">
                {unansweredCount} unanswered{" "}
                {unansweredCount === 1 ? "question" : "questions"}
              </strong>
              . Unanswered items will be scored as incorrect.
            </>
          ) : (
            `All ${session.questions.length} questions have been answered. Submit now to grade your ${quizTypeLabel} and review explanations.`
          )
        }
        cancelLabel="Keep reviewing"
        confirmLabel={isPracticeMode ? "Submit quiz" : "Submit exam"}
        loadingLabel="Submitting..."
        onConfirm={() => {
          if (!isPracticeMode) {
            playSound("quizSubmit");
          }
          const elapsedSeconds = captureActiveElapsed();
          sessionTerminatedRef.current = true;
          onSubmitQuiz(
            { ...sessionRef.current, elapsedSeconds },
            { reason: "manual" }
          );
        }}
      />

      {/* Restart Active Quiz Confirmation */}
      <ConfirmDialog
        open={restartConfirmOpen}
        onOpenChange={setRestartConfirmOpen}
        tone="destructive"
        icon={RotateCcw}
        title={`Restart active ${quizTypeLabel}?`}
        description="Restarting clears all answers in this session, returns to question 1, and resets the timer if enabled."
        cancelLabel="Keep going"
        confirmLabel={`Restart ${quizTypeLabel}`}
        onConfirm={() => {
          sessionTerminatedRef.current = true;
          onRestartQuiz();
          setPracticeMistakesOnly(false);
        }}
      />

      {/* Abandon Unfinished Quiz Confirmation */}
      <ConfirmDialog
        open={discardConfirmOpen}
        onOpenChange={setDiscardConfirmOpen}
        tone="destructive"
        icon={LogOut}
        title={`Abandon unfinished ${quizTypeLabel}?`}
        description="Leaving now discards this active session and its unsaved answers. Previously completed quiz history remains intact."
        cancelLabel={`Stay in ${quizTypeLabel}`}
        confirmLabel="Discard attempt"
        onConfirm={() => {
          sessionTerminatedRef.current = true;
          onDiscardQuiz();
        }}
      />
    </div>
  );
}
