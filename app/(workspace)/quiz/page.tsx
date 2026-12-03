"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ClipboardCheck,
  Clock,
  Loader2,
  Play,
  SlidersHorizontal,
} from "lucide-react";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  loadQuestionsByIds,
  loadQuestionsForTopics,
} from "@/lib/cache/repository";
import { evaluateQuizSession, generateQuizSession } from "@/lib/quiz/engine";
import {
  appendQuizHistory,
  recordMistakes,
  saveActiveQuizSession,
} from "@/lib/storage/local-store";
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionType,
} from "@/types/database";
import type {
  ActiveQuizSession,
  CompletedQuizReport,
  QuizConfig,
  QuizMode,
} from "@/types/quiz";
import { QuizPlayer } from "@/components/quiz/quiz-player";
import { QuizResults } from "@/components/quiz/quiz-results";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { cn, formatDuration, formatRelativeDate } from "@/lib/utils";
import { toast } from "sonner";

const QUESTION_COUNT_OPTIONS = [5, 10, 15, 20, 30, 50];
const TIME_LIMIT_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "No time limit", value: "none" },
  { label: "5 minutes", value: "5" },
  { label: "10 minutes", value: "10" },
  { label: "15 minutes", value: "15" },
  { label: "30 minutes", value: "30" },
  { label: "45 minutes", value: "45" },
  { label: "60 minutes", value: "60" },
];

function PracticeQuizContent() {
  const searchParams = useSearchParams();
  const initialSubjectParam = searchParams.get("subject");
  const initialTopicParam = searchParams.get("topic");
  const sourceParam = searchParams.get("source");

  const {
    userId,
    catalog,
    loading,
    subjectById,
    topicById,
    topicsBySubject,
    questionCountByTopic,
  } = useCatalog();
  const study = useLocalStudy();

  const [subjectOverride, setSubjectOverride] = React.useState<string | null>(
    null
  );
  const [topicsOverride, setTopicsOverride] = React.useState<string[] | null>(
    null
  );
  const [selectedTypes, setSelectedTypes] = React.useState<QuestionType[]>([
    ...QUESTION_TYPES,
  ]);
  const [questionCountOverride, setQuestionCountOverride] = React.useState<
    number | null
  >(null);
  const [randomizeOverride, setRandomizeOverride] = React.useState<
    boolean | null
  >(null);
  const [shuffleOverride, setShuffleOverride] = React.useState<boolean | null>(
    null
  );
  const [timeLimitOverride, setTimeLimitOverride] = React.useState<
    number | null | undefined
  >(undefined);
  const [modeOverride, setModeOverride] = React.useState<QuizMode | null>(null);

  const [starting, setStarting] = React.useState(false);
  const [localSession, setLocalSession] =
    React.useState<ActiveQuizSession | null>(null);
  const [sessionDismissed, setSessionDismissed] = React.useState(false);
  const [completedReport, setCompletedReport] =
    React.useState<CompletedQuizReport | null>(null);
  const autoLaunchDoneRef = React.useRef(false);

  const initialTopicObj =
    initialTopicParam && topicById.has(initialTopicParam)
      ? topicById.get(initialTopicParam)!
      : null;

  const subjectId =
    subjectOverride ??
    initialTopicObj?.subject_id ??
    (initialSubjectParam && subjectById.has(initialSubjectParam)
      ? initialSubjectParam
      : "all");

  const selectedTopicIds = React.useMemo(
    () => topicsOverride ?? (initialTopicObj ? [initialTopicObj.id] : []),
    [topicsOverride, initialTopicObj]
  );

  const mode: QuizMode = modeOverride ?? study.quizPreferences.defaultMode;
  const questionCount: number =
    questionCountOverride ?? study.quizPreferences.defaultQuestionCount;
  const randomizeOrder: boolean =
    randomizeOverride ?? study.quizPreferences.randomizeOrder;
  const shuffleChoices: boolean =
    shuffleOverride ?? study.quizPreferences.shuffleChoices;
  const timeLimitMinutes: number | null =
    timeLimitOverride !== undefined
      ? timeLimitOverride
      : study.quizPreferences.defaultTimeLimitMinutes;

  const activeSession =
    localSession ??
    (!sessionDismissed && !sourceParam && !completedReport
      ? study.activeQuiz
      : null);

  React.useEffect(() => {
    if (
      !study.hydrated ||
      !sourceParam ||
      autoLaunchDoneRef.current ||
      !catalog
    ) {
      return;
    }

    const filterSubject = initialSubjectParam || "all";
    const filterTopic = initialTopicParam || "all";

    const launchSpecial = async () => {
      autoLaunchDoneRef.current = true;
      setStarting(true);
      try {
        let targetIds: string[] = [];
        let label = "Focused Practice";

        if (sourceParam === "mistakes") {
          targetIds = study.mistakes
            .filter(
              (m) =>
                (filterSubject === "all" || m.subjectId === filterSubject) &&
                (filterTopic === "all" || m.topicId === filterTopic)
            )
            .map((m) => m.questionId);
          label = "Mistakes Review";
        } else if (sourceParam === "bookmarks") {
          targetIds = study.bookmarkedQuestions
            .filter((b) => filterSubject === "all" || b.subjectId === filterSubject)
            .map((b) => b.questionId);
          label = "Bookmarked Questions";
        }

        if (targetIds.length === 0) {
          toast.error("No saved questions available for this session.");
          return;
        }

        const { questions } = await loadQuestionsByIds(userId, targetIds);
        if (questions.length === 0) {
          toast.error("Saved questions could not be loaded (they may have been deleted).");
          return;
        }

        const config: QuizConfig = {
          subjectId: filterSubject,
          topicIds: [],
          questionTypes: [...QUESTION_TYPES],
          questionCount: questions.length,
          randomizeOrder: true,
          shuffleChoices: true,
          timeLimitMinutes: null,
          mode: "practice",
        };
        const session = generateQuizSession(questions, config, {
          sourceLabel: label,
        });
        saveActiveQuizSession(userId, session);
        setCompletedReport(null);
        setSessionDismissed(false);
        setLocalSession(session);
      } catch {
        toast.error("Could not load questions for practice.");
      } finally {
        setStarting(false);
      }
    };

    void launchSpecial();
  }, [
    userId,
    study.hydrated,
    study.mistakes,
    study.bookmarkedQuestions,
    sourceParam,
    initialSubjectParam,
    initialTopicParam,
    catalog,
  ]);

  const availableTopics = React.useMemo(() => {
    if (!catalog) return [];
    if (subjectId === "all") return catalog.topics;
    return topicsBySubject.get(subjectId) ?? [];
  }, [catalog, subjectId, topicsBySubject]);

  const effectiveTopicIds = React.useMemo(() => {
    if (selectedTopicIds.length > 0) return selectedTopicIds;
    return availableTopics.map((t) => t.id);
  }, [selectedTopicIds, availableTopics]);

  const estimatedAvailableQuestions = React.useMemo(() => {
    return effectiveTopicIds.reduce(
      (sum, tid) => sum + (questionCountByTopic.get(tid) ?? 0),
      0
    );
  }, [effectiveTopicIds, questionCountByTopic]);

  const handleSubjectChange = (nextSubject: string) => {
    setSubjectOverride(nextSubject);
    setTopicsOverride([]);
  };

  const toggleTopic = (topicId: string) => {
    const base = selectedTopicIds;
    const next = base.includes(topicId)
      ? base.filter((id) => id !== topicId)
      : [...base, topicId];
    setTopicsOverride(next);
  };

  const toggleQuestionType = (qType: QuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(qType)) {
        if (prev.length === 1) {
          toast.error("Select at least one question type.");
          return prev;
        }
        return prev.filter((t) => t !== qType);
      }
      return [...prev, qType];
    });
  };

  const handleStartQuiz = async () => {
    if (effectiveTopicIds.length === 0) {
      toast.error("No topics available for the selected subject.");
      return;
    }

    setStarting(true);
    try {
      const { questions, offlineFallback } = await loadQuestionsForTopics(
        userId,
        effectiveTopicIds,
        catalog
      );

      if (offlineFallback) {
        toast.message("Using cached questions (offline mode)");
      }

      const matching = questions.filter((q) => selectedTypes.includes(q.type));
      if (matching.length === 0) {
        toast.error(
          "No questions match the selected topics and question types."
        );
        return;
      }

      const subjectLabel =
        subjectId === "all"
          ? "All Subjects"
          : subjectById.get(subjectId)?.name ?? "Selected Subject";

      const sourceLabel =
        selectedTopicIds.length === 1
          ? `${subjectLabel} · ${topicById.get(selectedTopicIds[0]!)?.name ?? ""}`
          : selectedTopicIds.length > 1
            ? `${subjectLabel} (${selectedTopicIds.length} topics)`
            : subjectLabel;

      const config: QuizConfig = {
        subjectId,
        topicIds: effectiveTopicIds,
        questionTypes: selectedTypes,
        questionCount: Math.min(questionCount, matching.length),
        randomizeOrder,
        shuffleChoices,
        timeLimitMinutes,
        mode,
      };

      const session = generateQuizSession(matching, config, { sourceLabel });
      saveActiveQuizSession(userId, session);
      setCompletedReport(null);
      setSessionDismissed(false);
      setLocalSession(session);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to start quiz.");
    } finally {
      setStarting(false);
    }
  };

  const handleUpdateSession = React.useCallback(
    (next: ActiveQuizSession) => {
      setLocalSession(next);
      saveActiveQuizSession(userId, next);
    },
    [userId, setLocalSession]
  );

  const handleSubmitQuiz = React.useCallback(
    (finalSession: ActiveQuizSession) => {
      const subjectLabel =
        finalSession.sourceLabel ||
        (finalSession.config.subjectId === "all"
          ? "All Subjects"
          : subjectById.get(finalSession.config.subjectId)?.name ?? "Quiz");

      const report = evaluateQuizSession(finalSession, subjectLabel);

      appendQuizHistory(userId, report.summary);
      if (report.summary.incorrectQuestionIds.length > 0) {
        const missedEntries = report.summary.incorrectQuestionIds.map((qid) => {
          const q = finalSession.questions.find((item) => item.id === qid);
          const topic = q ? topicById.get(q.topic_id) : undefined;
          return {
            questionId: qid,
            topicId: q?.topic_id ?? "",
            subjectId: topic?.subject_id ?? "",
          };
        });
        recordMistakes(userId, missedEntries);
      }

      saveActiveQuizSession(userId, null);
      setLocalSession(null);
      setCompletedReport(report);
    },
    [userId, subjectById, topicById, setLocalSession, setCompletedReport]
  );

  const handleDiscardQuiz = React.useCallback(() => {
    saveActiveQuizSession(userId, null);
    setSessionDismissed(true);
    setLocalSession(null);
  }, [userId, setSessionDismissed, setLocalSession]);

  const handleRetakeAll = () => {
    if (!completedReport) return;
    const session = generateQuizSession(
      completedReport.questions,
      {
        ...completedReport.config,
        questionCount: completedReport.questions.length,
      },
      { sourceLabel: completedReport.summary.subjectLabel }
    );
    saveActiveQuizSession(userId, session);
    setCompletedReport(null);
    setSessionDismissed(false);
    setLocalSession(session);
  };

  const handleRetakeIncorrect = () => {
    if (!completedReport) return;
    const missedSet = new Set(completedReport.summary.incorrectQuestionIds);
    const missedQuestions = completedReport.questions.filter((q) =>
      missedSet.has(q.id)
    );
    if (missedQuestions.length === 0) return;
    const session = generateQuizSession(
      missedQuestions,
      {
        ...completedReport.config,
        mode: "practice",
        questionCount: missedQuestions.length,
        timeLimitMinutes: null,
      },
      { sourceLabel: `${completedReport.summary.subjectLabel} · Missed` }
    );
    saveActiveQuizSession(userId, session);
    setCompletedReport(null);
    setSessionDismissed(false);
    setLocalSession(session);
  };

  if (activeSession) {
    return (
      <QuizPlayer
        session={activeSession}
        onUpdateSession={handleUpdateSession}
        onSubmitQuiz={handleSubmitQuiz}
        onDiscardQuiz={handleDiscardQuiz}
      />
    );
  }

  if (completedReport) {
    return (
      <QuizResults
        report={completedReport}
        onRetakeAll={handleRetakeAll}
        onRetakeIncorrect={handleRetakeIncorrect}
        onNewQuiz={() => setCompletedReport(null)}
      />
    );
  }

  if (loading && !catalog) {
    return (
      <div className="mx-auto max-w-[960px] space-y-6">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-[460px] rounded-[22px]" />
      </div>
    );
  }

  if (!catalog || catalog.totals.questions === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No questions in your question bank yet"
        description="Open any topic under Subjects to add individual questions or bulk import via JSON/CSV."
        action={
          <Button asChild>
            <Link href="/subjects" prefetch={false}>
              Go to Subjects
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
          Practice Quiz
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Generate custom practice or exam drills from your own question bank.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-lg font-semibold">
              <SlidersHorizontal
                className="h-4 w-4 text-brand"
                aria-hidden="true"
              />
              Quiz setup
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="space-y-2.5">
              <Label className="text-sm font-medium">Mode</Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      id: "practice",
                      title: "Practice Mode",
                      desc: "Immediate answer feedback, correct answers, and explanations.",
                    },
                    {
                      id: "exam",
                      title: "Exam Mode",
                      desc: "Answers hidden until submission. Navigate freely before submitting.",
                    },
                  ] as const
                ).map((item) => {
                  const selected = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setModeOverride(item.id)}
                      aria-pressed={selected}
                      className={cn(
                        "rounded-[18px] border p-4 text-left transition-colors duration-150 cursor-pointer",
                        selected
                          ? "border-brand bg-brand-soft/60"
                          : "border-border bg-surface-subtle/50 hover:border-border-strong"
                      )}
                    >
                      <p className="text-sm font-semibold text-foreground">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="quiz-subject-select">Subject</Label>
                <Select value={subjectId} onValueChange={handleSubjectChange}>
                  <SelectTrigger id="quiz-subject-select">
                    <SelectValue placeholder="Choose subject" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All subjects</SelectItem>
                    {catalog.subjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        {subject.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="quiz-count-select">Number of questions</Label>
                <Select
                  value={String(questionCount)}
                  onValueChange={(v) => setQuestionCountOverride(Number(v))}
                >
                  <SelectTrigger id="quiz-count-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUESTION_COUNT_OPTIONS.map((count) => (
                      <SelectItem key={count} value={String(count)}>
                        Up to {count} questions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {availableTopics.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>
                    Topics{" "}
                    <span className="font-normal text-muted-foreground">
                      (
                      {selectedTopicIds.length === 0
                        ? "all selected"
                        : `${selectedTopicIds.length} selected`}
                      )
                    </span>
                  </Label>
                  {selectedTopicIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setTopicsOverride([])}
                      className="text-xs font-medium text-brand-text hover:underline cursor-pointer"
                    >
                      Select all
                    </button>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableTopics.map((topic) => {
                    const active = selectedTopicIds.includes(topic.id);
                    const qCount = questionCountByTopic.get(topic.id) ?? 0;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => toggleTopic(topic.id)}
                        aria-pressed={active}
                        disabled={qCount === 0}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-h-[36px]",
                          active
                            ? "border-brand bg-brand-soft text-brand-text"
                            : "border-border bg-card text-foreground hover:border-border-strong hover:bg-surface-subtle"
                        )}
                      >
                        <span>{topic.name}</span>
                        <span className="text-[11px] opacity-75 tabular-nums">
                          ({qCount})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="space-y-2.5">
              <Label>Question types</Label>
              <div className="flex flex-wrap gap-2">
                {QUESTION_TYPES.map((qType) => {
                  const active = selectedTypes.includes(qType);
                  return (
                    <button
                      key={qType}
                      type="button"
                      onClick={() => toggleQuestionType(qType)}
                      aria-pressed={active}
                      className={cn(
                        "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px]",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                      )}
                    >
                      {QUESTION_TYPE_LABELS[qType]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-border pt-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="quiz-timer-select">Optional time limit</Label>
                <Select
                  value={timeLimitMinutes ? String(timeLimitMinutes) : "none"}
                  onValueChange={(v) =>
                    setTimeLimitOverride(v === "none" ? null : Number(v))
                  }
                >
                  <SelectTrigger id="quiz-timer-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_LIMIT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="toggle-randomize" className="cursor-pointer">
                    Randomize question order
                  </Label>
                  <Switch
                    id="toggle-randomize"
                    checked={randomizeOrder}
                    onCheckedChange={setRandomizeOverride}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="toggle-shuffle-choices"
                    className="cursor-pointer"
                  >
                    Shuffle choices &amp; matching options
                  </Label>
                  <Switch
                    id="toggle-shuffle-choices"
                    checked={shuffleChoices}
                    onCheckedChange={setShuffleOverride}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground tabular-nums">
                {estimatedAvailableQuestions}{" "}
                {estimatedAvailableQuestions === 1 ? "question" : "questions"} in
                selected scope
              </p>
              <Button
                size="lg"
                disabled={starting || estimatedAvailableQuestions === 0}
                onClick={handleStartQuiz}
                className="w-full sm:w-auto min-h-[44px]"
              >
                {starting ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Loading questions...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Start {mode === "exam" ? "Exam" : "Practice Quiz"}
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Recent sessions
            </CardTitle>
          </CardHeader>
          <CardContent>
            {study.quizHistory.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
                Completed quiz scores are saved locally here (last 30 sessions).
              </div>
            ) : (
              <ul className="space-y-2.5">
                {study.quizHistory.slice(0, 6).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-[16px] border border-border bg-surface-subtle/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-foreground">
                        {item.subjectLabel}
                      </p>
                      <Badge
                        variant={item.percentage >= 75 ? "success" : "default"}
                        className="tabular-nums shrink-0"
                      >
                        {item.percentage}%
                      </Badge>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        {item.correctCount}/{item.totalQuestions} ·{" "}
                        {item.mode === "exam" ? "Exam" : "Practice"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatDuration(item.durationSeconds)} ·{" "}
                        {formatRelativeDate(
                          new Date(item.completedAt).toISOString()
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function PracticeQuizPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[1040px] space-y-6">
          <Skeleton className="h-10 w-52" />
          <Skeleton className="h-[460px] rounded-[22px]" />
        </div>
      }
    >
      <PracticeQuizContent />
    </React.Suspense>
  );
}
